import { config } from "dotenv";
import { resolve } from "path";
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
