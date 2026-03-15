# How to use

## To run Argus

1. Set your API key in .env
2. Install MongoDB with `brew`
3. Ensure MongoDB is running: `brew services start mongodb/brew/mongodb-community@7.0`
4. Run: `npx tsx packages/agent/index.ts run --flow kourt-browse-courts`
5. Dashboard: `npm run dev --workspace=@argus/dashboard` → http://localhost:3000

## Next steps when ready

1. Add your ANTHROPIC_API_KEY to .env
2. Do a live test run against Kourt in the simulator
3. If confidence scores are consistently low, bump POST_ACTION_SLEEP_MS to 1500 before debugging anything else

# Thesis

## For developers:

The biggest one is the maintenance tax on traditional E2E tests. Playwright and Detox tests break constantly — not because the feature broke, but because a button's testID changed, a screen was renamed, or a navigation stack was restructured. A developer spends Friday afternoon fixing 40 test selectors because a designer renamed a component. Argus has no selectors. It sees the screen the way a user does, so a renamed element is invisible to it as a problem.
The second one is the gap between "it works on my machine" and "it works in the simulator in CI." Setting up Detox in a CI pipeline is notoriously painful — environment variables, simulator boot sequences, app signing, flaky timeouts. Argus runs against whatever simulator is booted. The CI setup is just "boot simulator, run argus."

## For QA:

The deepest pain is coverage anxiety — the feeling that you can't manually check every screen on every build. With 10 screens and two platforms and a weekly release cadence, manual regression is already at the edge of what's feasible. With 40 screens it's impossible. Argus closes that gap without requiring QA to write or maintain code.
The second is context switching between tools. QA currently has to cross-reference a Figma design, a written user story, and a running simulator to verify a screen. Argus lets them attach the Figma frame directly to the test definition — the agent compares what it sees against the design as part of the test. The reference and the verification are in the same place.
The third, which is subtle but significant: QA currently can't prove what they tested. After a manual regression session, there's no artifact — just a comment in Jira saying "tested, looks good." Argus produces a timestamped run with screenshots of every step, confidence scores, and a dashboard link. That's a shareable, auditable record of what was verified and when.

# Argus vs Playwright / Detox / AI-with-Playwright-MCP

This is the most important distinction to get right, because the answer is not "Argus replaces them." The honest answer is they solve different problems at different layers.

## Traditional E2E frameworks (Playwright, Detox, XCUITest):

These are selector-based and script-based. You write code that says "find the element with testID login-button and tap it." The test is deterministic because the instruction is exact. That's also the weakness — the test is coupled to the implementation. Change the testID, the test breaks. Move the button, the test breaks. Add an animation, the test flakes.
They're excellent at: verifying that a specific interaction produces a specific outcome, testing API contracts through the UI, and regression-testing exact user flows that are stable. They require engineering time to write and maintain, and they assume the developer knows exactly what to test and how to express it in code.

## AI agent with Playwright MCP:

This is Playwright with an LLM on top as the selector generator. Instead of writing page.click('#login-button'), you say "click the login button" and the LLM figures out which element to target. It reduces the authoring friction but the underlying mechanism is still DOM/accessibility tree traversal — not vision. It works well for web where the DOM is accessible and structured. On a React Native mobile app running in a simulator, there is no accessible DOM to query. You're interacting with a rendered pixel surface via xcrun simctl.
More importantly, AI-with-Playwright is still a scripted executor — it runs the steps you defined. It doesn't decide for itself whether the result looks correct. The "AI" is in the input (finding elements) not the output (evaluating outcomes).

## Argus:

Argus is vision-based and outcome-oriented. It doesn't know or care what the element is called in code. It sees a screen, decides what action to take toward a stated goal, executes it, and then evaluates whether what it sees looks correct. The comparison point is the expected outcome (a Figma frame, a written description) not a hardcoded selector.

## Argus is not:

Argus is not a replacement for Playwright or Detox on web. And for critical, stable user flows — login, checkout, form submission — a deterministic Detox test will always be more reliable than a vision agent because it's not probabilistic. You want both: Detox covering the flows where exact correctness matters and breakage is catastrophic, Argus covering the visual surface that Detox is blind to and that QA can't manually keep up with.
The way to frame it internally: Detox tests that a button exists and is tappable. Argus tests that the button looks right, is in the right place, and the screen it leads to matches the design. They're watching different things.
