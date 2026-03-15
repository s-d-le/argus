import { AgentStepResult, GateDecision, ConfidenceTier } from "./types";

const THRESHOLDS = { HIGH: 0.85, LOW: 0.6 } as const;

/**
 * Evaluates AI confidence scores and determines execution strategy.
 *
 * Thresholds:
 * - HIGH (≥0.85): Execute action, record as PASS
 * - LOW (0.60-0.84): Execute action, record as FLAGGED (needs human review)
 * - INCONCLUSIVE (<0.60): Do NOT execute, record as INCONCLUSIVE
 *
 * IMPORTANT: INCONCLUSIVE is not a test failure. It means the AI was uncertain
 * and a human must review. Never auto-fail on INCONCLUSIVE in CI.
 */
export class ConfidenceGate {
  /**
   * Evaluates an agent result and returns execution decision.
   * @param result - Agent's analysis result with confidence score
   * @returns Decision on whether to execute, flag, and confidence tier
   */
  evaluate(result: AgentStepResult): GateDecision {
    const { confidence } = result;

    if (confidence >= THRESHOLDS.HIGH) {
      return { tier: "HIGH", shouldExecute: true, shouldFlag: false };
    }

    if (confidence >= THRESHOLDS.LOW) {
      return { tier: "LOW", shouldExecute: true, shouldFlag: true };
    }

    return { tier: "INCONCLUSIVE", shouldExecute: false, shouldFlag: false };
  }
}
