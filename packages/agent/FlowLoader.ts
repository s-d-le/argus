import { readFileSync } from "fs";
import { resolve } from "path";
import yaml from "js-yaml";
import { Flow } from "./types";

const FLOWS_DIR = resolve(process.cwd(), "flows");

/**
 * Loads and validates YAML flow definition files.
 * Flows define test sequences with step-by-step instructions.
 *
 * Flow files are stored in ./flows/ directory and must include:
 * - name: Flow identifier
 * - app: iOS bundle ID (e.g., com.ledevelopment.kourt)
 * - goal: Overall objective of the flow
 * - steps: Array of instructions (plain language)
 */
export class FlowLoader {
  /**
   * Loads a flow definition from ./flows/<flowName>.yaml
   * @param flowName - Name of flow file (without .yaml extension)
   * @returns Parsed and validated Flow object
   * @throws Error if file not found or validation fails
   */
  load(flowName: string): Flow {
    const filePath = resolve(FLOWS_DIR, `${flowName}.yaml`);

    try {
      const raw = readFileSync(filePath, "utf-8");
      const parsed = yaml.load(raw) as Flow;

      if (
        !parsed.name ||
        !parsed.app ||
        !parsed.goal ||
        !parsed.steps?.length
      ) {
        throw new Error(
          `Invalid flow file: missing required fields (name, app, goal, steps)`,
        );
      }

      return parsed;
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        (error as NodeJS.ErrnoException).code === "ENOENT"
      ) {
        throw new Error(`Flow file not found: ${filePath}`);
      }
      throw error;
    }
  }
}
