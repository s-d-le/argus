import { randomUUID } from "crypto";
import { writeFile, mkdir } from "fs/promises";
import { resolve } from "path";
import sharp from "sharp";
import { SimulatorBridge } from "./SimulatorBridge";
import { AgentCore } from "./AgentCore";
import { ConfidenceGate } from "./ConfidenceGate";
import { Flow, StepOutcome, AgentStepResult, GateDecision } from "./types";
import { connectDB } from "../db/connection";
import { TestRun } from "../db/models/TestRun";
import { StepRecord } from "../db/models/StepRecord";

const SCREENSHOTS_DIR = resolve(
  process.cwd(),
  process.env.SCREENSHOTS_DIR || "./screenshots",
);

// Opus 4.5
// const INPUT_PRICE_PER_M = 15;
// const OUTPUT_PRICE_PER_M = 75;

// Haiku 4.5
const INPUT_PRICE_PER_M = 1;
const OUTPUT_PRICE_PER_M = 5;

function estimateCost(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * INPUT_PRICE_PER_M +
    (outputTokens / 1_000_000) * OUTPUT_PRICE_PER_M
  );
}

const OUTCOME_COLORS: Record<StepOutcome, string> = {
  PASS: "\x1b[32m",
  FLAGGED: "\x1b[33m",
  INCONCLUSIVE: "\x1b[36m",
  FAIL: "\x1b[31m",
};
const RESET = "\x1b[0m";

/**
 * Main test run orchestrator. Coordinates all components to execute a flow.
 *
 * Responsibilities:
 * - Create TestRun record in MongoDB
 * - Loop through flow steps
 * - Capture screenshots, analyze with AI, execute actions
 * - Save step records and screenshots
 * - Update run totals (cost, tokens, outcome counts)
 * - Handle errors gracefully (INCONCLUSIVE for API failures, FAIL for simulator failures)
 *
 * Error handling:
 * - API/parse failures → INCONCLUSIVE (continue)
 * - Simulator failures → FAIL (abort run)
 * - MongoDB failures → log and continue
 */
export class Orchestrator {
  private readonly bridge: SimulatorBridge;
  private readonly agent: AgentCore;
  private readonly gate: ConfidenceGate;

  constructor() {
    this.bridge = new SimulatorBridge();
    this.agent = new AgentCore();
    this.gate = new ConfidenceGate();
  }

  /**
   * Executes a complete test flow.
   *
   * For each step:
   * 1. Screenshot current state
   * 2. Send to AI for analysis
   * 3. Evaluate confidence
   * 4. Execute action (if confidence allows)
   * 5. Save screenshot and step record
   * 6. Update run totals
   * 7. Log to console
   *
   * @param flow - Flow definition with steps to execute
   * @returns Run ID (UUID)
   */
  async run(flow: Flow): Promise<string> {
    await connectDB();
    await mkdir(SCREENSHOTS_DIR, { recursive: true });

    const runId = randomUUID();
    const testRun = await TestRun.create({
      id: runId,
      flowName: flow.name,
      flowFile: `flows/${flow.name}.yaml`,
      status: "running",
      totalSteps: flow.steps.length,
      schemaVersion: 1,
    });

    console.log(`\n🔍 Argus run: ${flow.name} (${flow.steps.length} steps)`);
    console.log(`   Run ID: ${runId}\n`);

    let aborted = false;
    let previousStepData: Record<string, string> | undefined;

    for (let i = 0; i < flow.steps.length; i++) {
      if (aborted) break;

      const step = flow.steps[i];
      const stepStart = Date.now();
      let outcome: StepOutcome;
      let decision: GateDecision | null = null;
      let result: AgentStepResult | null = null;
      let inputTokens = 0;
      let outputTokens = 0;

      try {
        const screenshot = await this.bridge.screenshot();

        const screenshotPath = resolve(
          SCREENSHOTS_DIR,
          `${runId}-step${i}.webp`,
        );
        const webpBuffer = await sharp(screenshot)
          .resize(540)
          .webp()
          .toBuffer();
        await writeFile(screenshotPath, webpBuffer);

        const analysis = await this.agent.analyzeStep(
          screenshot,
          step.instruction,
          i,
          flow.steps.length,
          flow.goal,
          previousStepData,
        );

        result = analysis.result;
        inputTokens = analysis.inputTokens;
        outputTokens = analysis.outputTokens;
        decision = this.gate.evaluate(result);

        // Store extracted data for next step's context
        if (
          result.extractedData &&
          Object.keys(result.extractedData).length > 0
        ) {
          previousStepData = result.extractedData;
        }

        if (decision.tier === "INCONCLUSIVE") {
          outcome = "INCONCLUSIVE";
        } else {
          try {
            if (decision.shouldExecute && result.action !== "assert") {
              await this.executeAction(result);
            }
            outcome = decision.shouldFlag ? "FLAGGED" : "PASS";
          } catch (execError) {
            const msg =
              execError instanceof Error
                ? execError.message
                : String(execError);
            console.error(`[Step ${i + 1}] Execution error: ${msg}`);
            outcome = "FAIL";
            aborted = true;
          }
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes("Simulator")) {
          console.error(`[Step ${i + 1}] Simulator error: ${msg}`);
          outcome = "FAIL";
          aborted = true;
        } else {
          console.error(`[Step ${i + 1}] Error: ${msg}`);
          outcome = "INCONCLUSIVE";
        }
      }

      const durationMs = Date.now() - stepStart;
      const costUsd = estimateCost(inputTokens, outputTokens);

      const color = OUTCOME_COLORS[outcome];
      const actionStr = result
        ? `${result.action}${result.coordinates ? ` @ (${result.coordinates.x}, ${result.coordinates.y})` : ""}`
        : "none";
      const confStr = result ? result.confidence.toFixed(2) : "N/A";
      const tierStr = decision ? decision.tier : "N/A";

      console.log(
        `[Step ${i + 1}/${flow.steps.length}] ${actionStr}  confidence: ${confStr} [${tierStr}]  → ${color}${outcome}${RESET}  ($${costUsd.toFixed(3)})`,
      );

      try {
        await StepRecord.create({
          id: randomUUID(),
          testRunId: runId,
          stepIndex: i,
          instruction: step.instruction,
          action: result?.action ?? "none",
          coordinates: result?.coordinates,
          inputText: result?.inputText,
          confidence: result?.confidence,
          tier: decision?.tier,
          outcome,
          reasoning: result?.reasoning,
          uiAnomaly: result?.uiAnomaly ?? false,
          anomalyDescription: result?.anomalyDescription,
          extractedData: result?.extractedData,
          screenshotPath: `${runId}-step${i}.webp`,
          inputTokens,
          outputTokens,
          costUsd,
          durationMs,
          schemaVersion: 1,
        });

        await TestRun.updateOne(
          { id: runId },
          {
            $inc: {
              [`${outcome.toLowerCase()}Count`]: 1,
              totalCostUsd: costUsd,
              inputTokens,
              outputTokens,
            },
          },
        );
      } catch (dbError) {
        const msg =
          dbError instanceof Error ? dbError.message : String(dbError);
        console.error(`[DB] Write failed: ${msg}`);
      }
    }

    const finalStatus = aborted ? "failed" : "completed";
    try {
      await TestRun.updateOne(
        { id: runId },
        { status: finalStatus, completedAt: new Date() },
      );
    } catch (dbError) {
      const msg = dbError instanceof Error ? dbError.message : String(dbError);
      console.error(`[DB] Final status update failed: ${msg}`);
    }

    console.log(`\n✅ Run ${finalStatus}: ${runId}\n`);
    return runId;
  }

  /**
   * Executes an action via SimulatorBridge based on agent result.
   * @param result - Agent's decision with action type and parameters
   * @throws Error if action is missing required parameters
   */
  private async executeAction(result: AgentStepResult): Promise<void> {
    switch (result.action) {
      case "tap":
        if (!result.coordinates)
          throw new Error("Tap action missing coordinates");
        await this.bridge.tap(result.coordinates);
        break;
      case "swipe":
        if (!result.swipeVector)
          throw new Error("Swipe action missing swipeVector");
        await this.bridge.swipe(result.swipeVector);
        break;
      case "scroll":
        if (!result.swipeVector)
          throw new Error("Scroll action missing swipeVector");
        await this.bridge.scroll(result.swipeVector);
        break;
      case "input":
        if (!result.inputText)
          throw new Error("Input action missing inputText");
        await this.bridge.input(result.inputText);
        break;
      case "back":
        await this.bridge.back();
        break;
      case "assert":
        break;
      default:
        throw new Error(`Unknown action: ${result.action}`);
    }
  }
}
