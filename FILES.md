# Argus — File Structure & Component Summary

This document provides an overview of all files created for the Argus MVP.

---

## Project Root

### Configuration Files

- **`package.json`** — Monorepo root with npm workspaces for agent, db, and dashboard packages
- **`.env.local`** — Development environment variables (ANTHROPIC_API_KEY, MONGODB_URI, SCREENSHOTS_DIR, SIMULATOR_DEVICE) — gitignored
- **`.env.example`** — Template for environment variables — committed to repo
- **`.gitignore`** — Excludes node_modules, dist, screenshots, .env.local, and image files

### Documentation

- **`ARGUS_PROJECT.md`** — Project overview, MVP scope, tech stack, demo script
- **`ARGUS_ARCHITECTURE.md`** — Technical architecture, agent loop, interfaces, MongoDB schemas
- **`ARGUS_WINDSURF_RULES.md`** — Build order, code style rules, constraints
- **`FILES.md`** (this file) — File structure summary

### Flow Definitions

- **`flows/kourt-browse-courts.yaml`** — Primary test flow for Kourt app (4 steps: navigate to courts, scroll, tap listing, verify details)

---

## Agent Package (`packages/agent/`)

Core agent that executes test flows.

### Main Components

- **`index.ts`** — CLI entry point. Parses `run --flow <name>` command, loads flow, runs orchestrator
- **`Orchestrator.ts`** — Main run loop. Coordinates SimulatorBridge, AgentCore, ConfidenceGate. Creates TestRun, executes steps, saves screenshots and records
- **`SimulatorBridge.ts`** — iOS Simulator interface via `xcrun simctl` (screenshots) and `cliclick` (interactions). Methods: screenshot, tap, swipe, input, back, scroll. Uses AppleScript to get window position and cliclick for mouse/keyboard automation. Sleeps 1200ms after actions for RN apps
- **`AgentCore.ts`** — Claude API integration. Resizes screenshots to 540px WebP, sends to Claude Opus 4.5 with cached system prompt, parses JSON response
- **`ConfidenceGate.ts`** — Evaluates confidence scores. HIGH (≥0.85) → PASS, LOW (0.60-0.84) → FLAGGED, <0.60 → INCONCLUSIVE (no execution)
- **`FlowLoader.ts`** — Loads and validates YAML flow files from `./flows/` directory
- **`types.ts`** — All shared TypeScript interfaces (AgentAction, ConfidenceTier, StepOutcome, AgentStepResult, GateDecision, Flow, etc.)

### Configuration

- **`package.json`** — Dependencies: @anthropic-ai/sdk, sharp, js-yaml, dotenv. System requirement: cliclick (install via `brew install cliclick`)
- **`tsconfig.json`** — TypeScript strict mode, ES2022 target, CommonJS module

---

## Database Package (`packages/db/`)

MongoDB models and connection handling.

### Files

- **`connection.ts`** — Mongoose connection to MongoDB. Exports `connectDB()` and `disconnectDB()`
- **`models/TestRun.ts`** — TestRun schema (id, flowName, status, step counts, cost, tokens, timestamps, schemaVersion)
- **`models/StepRecord.ts`** — StepRecord schema (id, testRunId, stepIndex, instruction, action, coordinates, confidence, tier, outcome, reasoning, screenshot path, cost, duration, schemaVersion). Compound index on `{ testRunId: 1, stepIndex: 1 }`

### Configuration

- **`package.json`** — Dependencies: mongoose
- **`tsconfig.json`** — TypeScript strict mode, ES2022 target, CommonJS module

---

## Dashboard Package (`packages/dashboard/`)

NextJS 14 dashboard for viewing test runs.

### App Structure

- **`app/layout.tsx`** — Root layout with Tailwind CSS globals
- **`app/page.tsx`** — Main dashboard page. Displays latest TestRun with step grid, polls every 3s while status is "running"
- **`app/globals.css`** — Tailwind directives

### API Routes

- **`app/api/runs/latest/route.ts`** — GET endpoint. Returns most recent TestRun with all StepRecords sorted by stepIndex
- **`app/api/screenshots/[filename]/route.ts`** — GET endpoint. Serves screenshot images from `./screenshots/` directory

### Library

- **`lib/db.ts`** — MongoDB connection with caching for NextJS serverless functions
- **`lib/models.ts`** — Mongoose models (TestRun, StepRecord) for dashboard API routes

### Configuration

- **`package.json`** — Dependencies: next, react, react-dom, mongoose, tailwindcss
- **`tsconfig.json`** — NextJS TypeScript config with App Router support
- **`next.config.js`** — NextJS configuration
- **`tailwind.config.ts`** — Tailwind CSS configuration
- **`postcss.config.js`** — PostCSS with Tailwind and Autoprefixer
- **`.env.local`** — Dashboard-specific env vars (MONGODB_URI, SCREENSHOTS_DIR)

---

## Key Design Decisions

### Token Optimization

- Screenshots resized to **540px wide WebP** before Claude API calls (~420 tokens vs ~1,700 at full res)
- System prompt cached via `cache_control: { type: "ephemeral" }` (10% cost after first call)
- No conversation history — each step is stateless

### Error Handling Philosophy

- **API/parse failures** → INCONCLUSIVE (continue run)
- **Simulator failures** → FAIL (abort run)
- **MongoDB failures** → log and continue (never crash mid-run)

### Confidence Thresholds

- **HIGH (≥0.85)**: Execute, record PASS
- **LOW (0.60-0.84)**: Execute, record FLAGGED (human review needed)
- **INCONCLUSIVE (<0.60)**: Do NOT execute, record INCONCLUSIVE (human review needed)

### React Native Timing

- `POST_ACTION_SLEEP_MS = 1200` (not 800) for Kourt
- RN's JS bridge requires longer settle time than native UIKit
- If confidence scores are consistently low, increase to 1500ms before debugging

### Simulator Interaction

- **cliclick** required for tap/swipe/input actions (install: `brew install cliclick`)
- `simctl` doesn't support native tap/swipe commands, so we use cliclick for mouse/keyboard automation
- Window offset calculation accounts for title bar (~22px) and device bezel (~100px left, ~120px top for iPhone 15 Pro)
- Coordinates from Claude (iOS logical points) are converted to screen coordinates before clicking

---

## Usage

### Running a Test Flow

```bash
# Install cliclick (required for simulator interactions)
brew install cliclick

# Ensure MongoDB is running
brew services start mongodb-community

# Copy .env.example to .env.local and add your API key
cp .env.example .env.local
# Edit .env.local and set ANTHROPIC_API_KEY=sk-ant-...

# Run a flow
npx tsx packages/agent/index.ts run --flow kourt-browse-courts
```

### Starting the Dashboard

```bash
# From project root
npm run dev --workspace=@argus/dashboard

# Open http://localhost:3000
```

---

## File Count Summary

- **Agent**: 8 files (6 TypeScript + 2 config)
- **Database**: 5 files (3 TypeScript + 2 config)
- **Dashboard**: 12 files (7 TypeScript/TSX + 5 config)
- **Root**: 5 config + 3 docs + 1 flow = 9 files
- **Total**: 34 files

---

## Next Steps

1. Install cliclick: `brew install cliclick`
2. Copy `.env.example` to `.env.local` and add your `ANTHROPIC_API_KEY`
3. Ensure MongoDB is running locally
4. Run a test flow against Kourt in the simulator
5. View results in the dashboard at `http://localhost:3000`
6. If needed, adjust `POST_ACTION_SLEEP_MS` in SimulatorBridge.ts for timing issues
7. If tap coordinates are off, adjust window offset values in `getSimulatorOffset()` method
