# Argus — Windsurf IDE Context & Rules

## Project context

You are helping build **Argus** — an AI-powered iOS visual regression testing agent.
The full architecture and spec live in `ARGUS_PROJECT.md` and `ARGUS_ARCHITECTURE.md`.
Read those first before writing any code.

Key facts to keep in mind at all times:

- **Stack:** Node.js + TypeScript, `tsx` runner (no build step), Anthropic SDK, `sharp`, MongoDB + Mongoose, NextJS 14 App Router, Tailwind CSS
- **No Docker.** MongoDB runs via `brew services start mongodb-community`. The repo has zero containerisation in MVP.
- **No conversation history in Claude API calls.** Each step is stateless. System prompt is cached via `cache_control: { type: "ephemeral" }`. Never accumulate a messages array across steps.
- **Screenshots resize to 540px wide** using `sharp` before base64 encoding. This is non-negotiable — it's the primary token-saving measure.
- **Sleep 1200ms after every simulator action.** `xcrun simctl` commands are fire-and-forget; the UI needs time to settle. Kourt is React Native — RN's JS bridge means transitions take longer than native UIKit. Use `const POST_ACTION_SLEEP_MS = 1200`.
- **Confidence gate thresholds: HIGH ≥ 0.85, LOW 0.60–0.84, INCONCLUSIVE < 0.60.** INCONCLUSIVE is never a test failure.
- **Always include `schemaVersion: 1`** on every MongoDB document. This is required for future migrations.
- **Error handling:** API failures and JSON parse failures → INCONCLUSIVE. Simulator failures → FAIL + abort. MongoDB failures → log and continue. Never crash the run.

---

## Build order

Build in this exact sequence. Do not skip ahead.

### Phase 1 — SimulatorBridge (start here)

File: `packages/agent/SimulatorBridge.ts`

```typescript
// Interface to implement:
class SimulatorBridge {
  async screenshot(): Promise<Buffer>; // PNG buffer from xcrun
  async tap(coords: { x: number; y: number }): Promise<void>;
  async swipe(vec: SwipeVector): Promise<void>;
  async input(text: string): Promise<void>;
  async back(): Promise<void>;
  async scroll(vec: SwipeVector): Promise<void>;
}
```

Use `child_process.exec` wrapped in a promisified helper. Screenshot saves to `/tmp/argus-frame.png`, reads back as Buffer. All commands target `booted` simulator — never hardcode a device ID.

Test it in isolation: boot a simulator, call `bridge.screenshot()`, verify you get a non-empty Buffer.

### Phase 2 — AgentCore

File: `packages/agent/AgentCore.ts`

```typescript
class AgentCore {
  async analyzeStep(
    screenshot: Buffer,
    instruction: string,
    stepIndex: number,
    totalSteps: number,
    flowGoal: string,
  ): Promise<{
    result: AgentStepResult;
    inputTokens: number;
    outputTokens: number;
  }>;
}
```

Steps:

1. `sharp(screenshot).resize(540).webp().toBuffer()` — resize first, always
2. Base64 encode the resized buffer
3. Anthropic API call with `cache_control` on system prompt (see ARGUS_ARCHITECTURE.md for exact structure)
4. Parse JSON from `response.content[0].text` — wrap in try/catch, return a fallback INCONCLUSIVE result on parse failure
5. Return result + token usage from `response.usage`

The system prompt text lives in a constant `SYSTEM_PROMPT` in the same file.

### Phase 3 — ConfidenceGate

File: `packages/agent/ConfidenceGate.ts`

Pure function, no side effects, easy to unit test.

```typescript
const THRESHOLDS = { HIGH: 0.85, LOW: 0.6 };

class ConfidenceGate {
  evaluate(result: AgentStepResult): GateDecision;
}
```

### Phase 4 — Flow loader

File: `packages/agent/FlowLoader.ts`

Reads a YAML file from `./flows/` directory. Use `js-yaml` package.

```typescript
interface FlowStep {
  instruction: string;
  assert?: boolean;
}
interface Flow {
  name: string;
  app: string; // bundle ID e.g. org.wikimedia.wikipedia
  description: string;
  goal: string;
  steps: FlowStep[];
}
```

### Phase 5 — MongoDB models

Files: `packages/db/connection.ts`, `packages/db/models/TestRun.ts`, `packages/db/models/StepRecord.ts`

Use schemas exactly as defined in ARGUS_ARCHITECTURE.md. Add compound index on StepRecord for `{ testRunId: 1, stepIndex: 1 }`.

### Phase 6 — Orchestrator

File: `packages/agent/Orchestrator.ts`

The main run loop. Pseudocode:

```
create TestRun document (status: 'running')
for each step in flow.steps:
  screenshot ← SimulatorBridge.screenshot()
  result ← AgentCore.analyzeStep(screenshot, step.instruction, ...)
  decision ← ConfidenceGate.evaluate(result)
  save screenshot to ./screenshots/<runId>-step<N>.webp
  if decision.tier !== 'INCONCLUSIVE':
    execute action via SimulatorBridge
    sleep(POST_ACTION_SLEEP_MS)   // 1200ms for RN apps
  outcome ← derive from decision + execution success
  write StepRecord to MongoDB
  update TestRun running totals (cost, tokens, outcome counts)
  log step summary to console (colour-coded by outcome)
update TestRun status to 'completed'
```

Console output format per step:

```
[Step 2/4] tap @ (196, 124)  confidence: 0.91 [HIGH]  → PASS  ($0.018)
```

### Phase 7 — CLI entry point

File: `packages/agent/index.ts`

```bash
argus run --flow <filename-without-extension>
```

Parse args with `process.argv`. Load flow from `./flows/<name>.yaml`. Instantiate and run Orchestrator. Handle SIGINT gracefully — update run status to 'failed' before exit.

### Phase 8 — Dashboard (last, and skippable if time runs out)

File: `packages/dashboard/app/page.tsx`

Single page. Fetches most recent TestRun + its StepRecords via API route. Polls every 3s while status is `running`.

API routes needed:

- `GET /api/runs/latest` → most recent TestRun with StepRecords
- `GET /api/screenshots/[filename]` → serve image from local `./screenshots/` dir

Display: run header (status, flow name, cost, duration), step grid (one card per step: thumbnail, instruction, outcome badge, confidence, reasoning).

---

## Code style rules

- TypeScript strict mode on everywhere
- No `any` types — if you don't know the type, define an interface
- All async functions must have try/catch or explicit error propagation
- Prefer `const` over `let`. Never `var`.
- No inline magic numbers — extract as named constants (e.g. `const POST_ACTION_SLEEP_MS = 1200`)
- File names: PascalCase for classes, camelCase for utilities
- Keep files small — if a file exceeds 150 lines, consider splitting
- No commented-out code in commits

---

## What NOT to build (post-MVP)

Do not implement these unless explicitly asked:

- Android support
- Model switching / ModelAdapter interface
- Sitemap / NavMemory / graph-based navigation
- Pixel diff / DualTrackVerifier
- HITL review queue
- Debug mode UI
- Retry logic in Orchestrator
- Path selection (Quick/Affected/Full)
- Visual flow builder in dashboard
- Figma upload
- Git branch integration
- Agent monitoring panel (cost estimation pre-run, context size display)
- Docker / containerisation
- BullMQ / Redis job queue

---

## Dependencies to install

```bash
# Root
npm init -w packages/agent -w packages/db -w packages/dashboard

# Agent
cd packages/agent
npm install @anthropic-ai/sdk sharp js-yaml
npm install -D typescript tsx @types/node @types/js-yaml

# DB
cd packages/db
npm install mongoose
npm install -D typescript @types/node

# Dashboard
cd packages/dashboard
npx create-next-app@latest . --typescript --tailwind --app --no-src-dir
npm install mongoose
```

## Required: `tsconfig.json` settings

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "outDir": "./dist"
  }
}
```

---

## First thing to verify before writing any agent code

Run this in terminal to confirm the simulator bridge will work:

```bash
# Boot a simulator
xcrun simctl boot "iPhone 15 Pro"
open /Applications/Simulator.app

# Test screenshot
xcrun simctl io booted screenshot /tmp/test.png && echo "SUCCESS" && ls -lh /tmp/test.png

# Test tap (taps roughly center of screen)
xcrun simctl io booted tap 196 424
```

If screenshot fails, Xcode command line tools are not installed: `xcode-select --install`
