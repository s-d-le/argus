# Argus — AI Visual Regression Agent

> "Eyes on every screen."

## What it is

Argus is an internal tool that uses AI vision (Claude API) to autonomously navigate iOS/Android simulators, detect UI changes, and report regressions. It replaces manual visual QA for mobile apps.

The agent takes a screenshot, sends it to Claude with a task instruction, receives a structured action (tap/swipe/input/assert), executes it on the simulator, and repeats. Results are stored in MongoDB and surfaced in a NextJS dashboard.

---

## Core design principles

- **Probabilistic input → deterministic consequence.** Claude gives a confidence score (0–1). Above 0.85 = execute. 0.60–0.84 = execute + flag for human review. Below 0.60 = retry up to 2×, then mark INCONCLUSIVE (not FAIL). INCONCLUSIVE is never treated as a test failure — it means a human must review.
- **Token-lean by design.** Screenshots resized to 540px wide before encoding. System prompt cached via Anthropic prompt caching. Each step is stateless — no conversation history accumulates.
- **Single responsibility.** Argus does one thing: visual regression testing. No general-purpose automation, no performance testing, no unit test runner.

---

## Project name & identity

**Argus** (Greek mythology — the all-seeing giant with a hundred eyes, tasked with watching and never sleeping).

CLI: `argus run --flow <flow-name>`
Internal URL: `http://localhost:3000`

---

## MVP scope (weekend build)

### What the MVP does

- Loads a flow definition from a YAML file
- Boots an iOS simulator via `xcrun simctl`
- Navigates autonomously using Claude claude-opus-4-5 vision
- Saves each step (screenshot, action, confidence, outcome) to MongoDB
- Displays the last run on a single-page NextJS dashboard

### What the MVP does NOT do

- No Android support
- No visual flow builder (YAML files only)
- No model switching (Claude hardcoded)
- No sitemap / nav memory
- No pixel diff / dual-track verification
- No HITL review queue UI
- No debug mode UI
- No retry logic (mark INCONCLUSIVE immediately)
- No Figma upload
- No git branch integration

---

## Tech stack

| Layer            | Choice                              | Reason                                      |
| ---------------- | ----------------------------------- | ------------------------------------------- |
| Agent runtime    | Node.js + TypeScript                | Matches dashboard stack, I/O-bound workload |
| TS runner        | `tsx`                               | No build step during dev                    |
| AI provider      | Anthropic SDK (`@anthropic-ai/sdk`) | Claude claude-opus-4-5 vision               |
| Image processing | `sharp`                             | Screenshot resize before API call           |
| iOS control      | `xcrun simctl` (CLI)                | Built into Xcode, no extra deps             |
| Database         | MongoDB local (`mongod`)            | Started via `brew services`                 |
| ODM              | Mongoose                            | Schema validation                           |
| Dashboard        | NextJS 14 App Router                | One page, SSR + client polling              |
| Styling          | Tailwind CSS                        | Fast to build                               |

No Docker. No Redis. No queue system. Two terminal tabs: one for `mongod`, one for `argus run`.

---

## Repository structure

```
argus/
├── packages/
│   ├── agent/                  # Core agent (TypeScript)
│   │   ├── SimulatorBridge.ts  # xcrun simctl wrapper
│   │   ├── AgentCore.ts        # Claude API + image prep
│   │   ├── ConfidenceGate.ts   # Confidence tier logic
│   │   ├── Orchestrator.ts     # Main run loop
│   │   └── index.ts            # CLI entry point
│   ├── db/
│   │   ├── connection.ts       # Mongoose connect
│   │   └── models/
│   │       ├── TestRun.ts
│   │       └── StepRecord.ts
│   └── dashboard/              # NextJS app
│       └── app/
│           └── page.tsx        # Single page: last run view
├── flows/                      # YAML flow definitions
│   └── example-wikipedia.yaml
├── screenshots/                # Local screenshot storage (gitignored)
├── .env                        # ANTHROPIC_API_KEY, MONGODB_URI
├── package.json                # Monorepo root (npm workspaces)
└── README.md
```

---

## Environment variables

```env
ANTHROPIC_API_KEY=sk-ant-...
MONGODB_URI=mongodb://localhost:27017/argus
SCREENSHOTS_DIR=./screenshots
SIMULATOR_DEVICE=iPhone 15 Pro
```

---

## Flow definition format (YAML)

```yaml
# flows/example-wikipedia.yaml
name: wikipedia-search-article
app: org.wikimedia.wikipedia
description: Search for an article and verify the article screen loads
goal: Navigate to the article page for "Nikola Tesla"
steps:
  - instruction: "Tap the search icon or search bar"
  - instruction: "Type 'Nikola Tesla' into the search field"
  - instruction: "Tap the first search result"
  - instruction: "Verify the article page has loaded with a title and content"
    assert: true
```

Steps are intentionally written in plain language — Claude interprets them against the current screenshot. `assert: true` means the step takes no action, only evaluates and reports.

---

## Test target app — Kourt

**Kourt** is the primary test target for local Argus development and demo.

- Platform: React Native (iOS)
- Size: fewer than 10 screens
- Status: released on App Store, simulator build available locally
- Domain: basketball social app (likely screens: splash/onboarding, auth, home/feed, court finder, player profile, game/session detail, notifications)

### React Native considerations

RN renders through a JS bridge — UI settles slower than native UIKit apps.

**Critical:** Set `POST_ACTION_SLEEP_MS = 1200` (not 800) for Kourt. RN navigation animations and list renders need the extra time. If the agent is consistently producing low-confidence results, increase to 1500ms first before debugging anything else.

RN `TouchableOpacity` components flash briefly on tap — the agent may screenshot during this. This is expected behaviour, not a bug. The confidence gate handles it correctly (low confidence → FLAGGED, not FAIL).

### Finding Kourt's bundle ID

```bash
# With Kourt running in simulator:
xcrun simctl listapps booted | grep -i kourt
```

Or check `ios/Kourt/Info.plist` → `CFBundleIdentifier` in the repo.

### Kourt cost estimates (< 10 screens)

| Run type                       | AI calls | Est. cost (Opus) | Est. cost (cached) |
| ------------------------------ | -------- | ---------------- | ------------------ |
| Quick (1 flow, ~4 screens)     | ~12      | ~$0.11           | ~$0.05             |
| Full (all screens, ~9 screens) | ~30      | ~$0.28           | ~$0.13             |

Comfortable for a full weekend of development iteration.

---

## Demo script (90 seconds)

1. Open iOS simulator with Kourt installed and running
2. Run `argus run --flow kourt-browse-courts` in terminal
3. Watch simulator navigate autonomously — each step prints to console with confidence score and cost
4. Open `http://localhost:3000` — dashboard shows the completed run with step screenshots
5. Point out the confidence scores and PASS/FLAGGED/INCONCLUSIVE badges

**Key talking points:**

- "It's not recording and replaying — it's seeing the screen fresh every step"
- "The confidence score tells us when to trust the result automatically vs. flag for human review"
- "This runs in CI on every PR — the dashboard shows which screen changed and why"
- "This is our own app — Argus just navigated Kourt without being told where anything is"
