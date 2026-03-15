# Argus — Technical Architecture

## Agent loop (single step)

```
1. xcrun simctl io booted screenshot → PNG buffer
2. sharp: resize to 540px wide, convert to WebP
3. base64 encode
4. Anthropic API call:
   - system: cached prompt (flow definition + JSON schema + rules)
   - user: [image, "Step N: <instruction>"]
5. Parse JSON response → AgentStepResult
6. ConfidenceGate.evaluate(result) → tier decision
7. Execute action via SimulatorBridge (or mark INCONCLUSIVE)
8. Sleep 800ms (wait for UI transition)
9. Write StepRecord to MongoDB
10. Repeat for next step
```

---

## Core interfaces

```typescript
// All shared types live in packages/db/models or packages/agent/types.ts

export type AgentAction =
  | "tap"
  | "swipe"
  | "input"
  | "scroll"
  | "assert"
  | "back";
export type ConfidenceTier = "HIGH" | "LOW" | "INCONCLUSIVE";
export type StepOutcome = "PASS" | "FAIL" | "FLAGGED" | "INCONCLUSIVE";

export interface AgentStepResult {
  action: AgentAction;
  coordinates?: { x: number; y: number };
  swipeVector?: { startX: number; startY: number; endX: number; endY: number };
  inputText?: string;
  confidence: number; // 0.0 – 1.0
  reasoning: string; // max 120 chars, one sentence
  uiAnomaly: boolean;
  anomalyDescription?: string;
}

export interface GateDecision {
  tier: ConfidenceTier;
  shouldExecute: boolean;
  shouldFlag: boolean;
}
```

---

## Confidence gate thresholds

| Score       | Tier         | Action                              |
| ----------- | ------------ | ----------------------------------- |
| ≥ 0.85      | HIGH         | Execute, record PASS                |
| 0.60 – 0.84 | LOW          | Execute, record FLAGGED             |
| < 0.60      | INCONCLUSIVE | Do not execute, record INCONCLUSIVE |

IMPORTANT: INCONCLUSIVE is not a test failure. It means the AI could not form a confident opinion and a human must review. Never auto-fail on INCONCLUSIVE in CI.

MVP simplification: no retry logic. A LOW confidence step that fails execution becomes FAIL. INCONCLUSIVE is immediate (no retry).

---

## Claude API prompt design

### System prompt (cached — send once per session)

```
You are a mobile UI test automation agent for iOS simulators.

RULES:
- Respond ONLY with valid JSON matching the schema below. No prose, no markdown.
- confidence must reflect genuine certainty. Use 0.85+ only when the target element
  is clearly visible and unambiguous. Use below 0.60 if the screen is loading,
  transitioning, or you cannot clearly identify where to act.
- Never guess coordinates. If uncertain, set confidence to 0.40.
- uiAnomaly is true if: layout broken, elements overlap, unexpected error state,
  missing required elements, blank screen.
- Coordinates are in iOS logical points (not pixels). The simulator is iPhone 15 Pro:
  393pt wide × 852pt tall.

RESPONSE SCHEMA (respond with ONLY this JSON, nothing else):
{
  "action": "tap" | "swipe" | "input" | "scroll" | "assert" | "back",
  "coordinates": { "x": number, "y": number } | null,
  "swipeVector": { "startX": number, "startY": number, "endX": number, "endY": number } | null,
  "inputText": string | null,
  "confidence": number,
  "reasoning": string,
  "uiAnomaly": boolean,
  "anomalyDescription": string | null
}
```

### User message (per step — NOT cached)

```
Step 3 of 4: "Type 'Nikola Tesla' into the search field"

Flow goal: Navigate to the article page for "Nikola Tesla"
```

Plus the image block containing the base64 WebP screenshot.

### Token-saving implementation

```typescript
// In AgentCore.ts — how to structure the API call with caching

const response = await anthropic.messages.create({
  model: "claude-opus-4-5",
  max_tokens: 300, // JSON response is never large
  system: [
    {
      type: "text",
      text: SYSTEM_PROMPT,
      cache_control: { type: "ephemeral" }, // cache this block
    },
  ],
  messages: [
    {
      role: "user",
      content: [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: "image/webp",
            data: screenshotBase64,
          },
        },
        {
          type: "text",
          text: `Step ${stepIndex + 1} of ${totalSteps}: "${instruction}"\n\nFlow goal: ${flowGoal}`,
        },
      ],
    },
  ],
});
```

No message history array. Each call is self-contained. The screenshot IS the context.

---

## Token cost breakdown per step (MVP estimates)

| Component                   | Tokens   | Notes                        |
| --------------------------- | -------- | ---------------------------- |
| Screenshot (540px WebP)     | ~420     | Down from ~1,700 at full res |
| System prompt (first call)  | ~280     | Billed once, cached after    |
| System prompt (subsequent)  | ~28      | 10% of cached tokens billed  |
| Step instruction            | ~40      | Small, varies by flow        |
| Response (JSON)             | ~120     | max_tokens: 300              |
| **Total per step (first)**  | **~860** |                              |
| **Total per step (cached)** | **~610** | After first call             |

At Claude claude-opus-4-5 pricing ($15/M input, $75/M output):

- First step: ~$0.022
- Subsequent steps: ~$0.018
- 20-step run: ~$0.37 (vs ~$1.10 without optimisations)

---

## SimulatorBridge — xcrun commands

```typescript
// All commands assume a single booted simulator

// Screenshot
await execAsync("xcrun simctl io booted screenshot /tmp/argus-frame.png");

// Tap (coordinates in logical points)
await execAsync(`xcrun simctl io booted tap ${x} ${y}`);

// Swipe
await execAsync(
  `xcrun simctl io booted swipe ${startX} ${startY} ${endX} ${endY}`,
);

// Type text (requires keyboard to be focused)
await execAsync(`xcrun simctl io booted input text '${text}'`);

// Hardware button
await execAsync("xcrun simctl io booted button home");
```

Fixed sleep after every action: `await sleep(POST_ACTION_SLEEP_MS)` — accounts for UI transitions.
Do NOT try to detect when the UI has settled for MVP. The sleep is sufficient.

**For React Native apps (Kourt):** Set `POST_ACTION_SLEEP_MS = 1200`. RN's JS bridge and
navigation animations need more time than native UIKit. If confidence scores are consistently
low, increase to 1500 before investigating anything else — it is almost always a timing issue.

---

## MongoDB schemas (MVP — minimal)

### TestRun

```typescript
const TestRunSchema = new Schema({
  id: { type: String, required: true, unique: true },
  flowName: { type: String, required: true },
  flowFile: { type: String }, // path to YAML
  status: {
    type: String,
    enum: ["running", "completed", "failed"],
    default: "running",
  },
  totalSteps: { type: Number },
  passCount: { type: Number, default: 0 },
  flaggedCount: { type: Number, default: 0 },
  inconclusiveCount: { type: Number, default: 0 },
  failCount: { type: Number, default: 0 },
  totalCostUsd: { type: Number, default: 0 }, // running total
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  schemaVersion: { type: Number, default: 1 }, // always include this
});
```

### StepRecord

```typescript
const StepRecordSchema = new Schema({
  id: { type: String, required: true, unique: true },
  testRunId: { type: String, required: true, index: true },
  stepIndex: { type: Number, required: true },
  instruction: { type: String },
  action: {
    type: String,
    enum: ["tap", "swipe", "input", "scroll", "assert", "back", "none"],
  },
  coordinates: { x: Number, y: Number },
  inputText: { type: String },
  confidence: { type: Number },
  tier: { type: String, enum: ["HIGH", "LOW", "INCONCLUSIVE"] },
  outcome: { type: String, enum: ["PASS", "FAIL", "FLAGGED", "INCONCLUSIVE"] },
  reasoning: { type: String },
  uiAnomaly: { type: Boolean, default: false },
  anomalyDescription: { type: String },
  screenshotPath: { type: String }, // local filesystem path for MVP
  inputTokens: { type: Number },
  outputTokens: { type: Number },
  costUsd: { type: Number },
  durationMs: { type: Number },
  createdAt: { type: Date, default: Date.now },
  schemaVersion: { type: Number, default: 1 },
});

// Compound index for dashboard queries
StepRecordSchema.index({ testRunId: 1, stepIndex: 1 });
```

---

## Dashboard (single page — MVP)

Single NextJS page at `/` showing the most recent TestRun.

**Data it displays:**

- Run status badge (running / completed / failed)
- Flow name, started at, duration
- Cost: estimated vs. real (token counts × price)
- Step grid: each step as a card showing thumbnail, instruction, outcome badge, confidence score, reasoning
- Summary bar: PASS / FLAGGED / INCONCLUSIVE / FAIL counts

**Polling:** `setInterval` every 3 seconds while status is `running`, stops when `completed`.
No WebSocket for MVP — polling is sufficient.

**Screenshot serving:** NextJS API route at `/api/screenshots/[filename]` reads from local `./screenshots/` directory and returns the image. No S3, no GridFS for MVP.

---

## Error handling philosophy (MVP)

- API call fails → log to console, mark step INCONCLUSIVE, continue run
- JSON parse fails → log raw response, mark step INCONCLUSIVE, continue run
- Simulator command fails → log error, mark step FAIL, abort run
- MongoDB write fails → log error, continue run (do not abort for DB failures)
- Never throw unhandled exceptions that kill the process mid-run

The run must always complete and always write a final status to MongoDB, even if every step was INCONCLUSIVE.
