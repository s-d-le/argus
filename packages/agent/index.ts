import { config } from "dotenv";
import { resolve } from "path";
import * as readline from "readline";
import { FlowLoader } from "./FlowLoader";
import { Orchestrator } from "./Orchestrator";
import { disconnectDB } from "../db/connection";

config({ path: resolve(process.cwd(), ".env.local") });

/**
 * Parses command line arguments for the Argus CLI.
 * Expected format: argus run --flow <flow-name>
 * @returns Parsed flow name
 */
function parseArgs(): { flowName: string } {
  const args = process.argv.slice(2);
  const runIndex = args.indexOf("run");
  const flowIndex = args.indexOf("--flow");

  if (runIndex === -1 || flowIndex === -1 || flowIndex + 1 >= args.length) {
    console.error("Usage: argus run --flow <flow-name>");
    process.exit(1);
  }

  return { flowName: args[flowIndex + 1] };
}

/**
 * Estimates the total cost for a flow run.
 * Based on Claude Haiku 4.5 pricing: $1/M input, $5/M output.
 * Assumes ~420 input tokens per screenshot + ~150 output tokens per step.
 */
function estimateFlowCost(stepCount: number): number {
  const INPUT_TOKENS_PER_STEP = 420;
  const OUTPUT_TOKENS_PER_STEP = 150;
  const INPUT_PRICE_PER_M = 1;
  const OUTPUT_PRICE_PER_M = 5;

  const totalInputTokens = stepCount * INPUT_TOKENS_PER_STEP;
  const totalOutputTokens = stepCount * OUTPUT_TOKENS_PER_STEP;

  return (
    (totalInputTokens / 1_000_000) * INPUT_PRICE_PER_M +
    (totalOutputTokens / 1_000_000) * OUTPUT_PRICE_PER_M
  );
}

/**
 * Prompts user for confirmation before running the flow.
 * @returns true if user confirms, false otherwise
 */
function promptConfirmation(
  flowName: string,
  stepCount: number,
): Promise<boolean> {
  const estimatedCost = estimateFlowCost(stepCount);

  console.log(`\n🔍 Flow: ${flowName}`);
  console.log(`   Steps: ${stepCount}`);
  console.log(
    `   Estimated cost: $${estimatedCost.toFixed(4)} (Claude Haiku 4.5)`,
  );
  console.log(
    `\n⚠️  This will execute ${stepCount} AI-powered steps on your iOS simulator.\n`,
  );

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question("Are you sure you want to run this flow? (y/N): ", (answer) => {
      rl.close();
      const confirmed =
        answer.toLowerCase() === "y" || answer.toLowerCase() === "yes";
      resolve(confirmed);
    });
  });
}

/**
 * Main CLI entry point.
 *
 * Workflow:
 * 1. Parse CLI args
 * 2. Load flow definition
 * 3. Run orchestrator
 * 4. Handle graceful shutdown on SIGINT/SIGTERM
 * 5. Disconnect from MongoDB
 *
 * Usage: npx tsx packages/agent/index.ts run --flow <flow-name>
 */
async function main(): Promise<void> {
  const { flowName } = parseArgs();
  const loader = new FlowLoader();
  const flow = loader.load(flowName);

  const confirmed = await promptConfirmation(flowName, flow.steps.length);

  if (!confirmed) {
    console.log("\n❌ Flow execution cancelled.\n");
    process.exit(0);
  }

  const orchestrator = new Orchestrator();

  const handleShutdown = async (signal: string): Promise<void> => {
    console.log(`\n[Argus] Received ${signal}, shutting down...`);
    await disconnectDB();
    process.exit(1);
  };

  process.on("SIGINT", () => handleShutdown("SIGINT"));
  process.on("SIGTERM", () => handleShutdown("SIGTERM"));

  try {
    await orchestrator.run(flow);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[Argus] Fatal error: ${msg}`);
  } finally {
    await disconnectDB();
  }
}

main();
