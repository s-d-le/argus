export type AgentAction =
  | "tap"
  | "swipe"
  | "input"
  | "scroll"
  | "assert"
  | "back";

export type ConfidenceTier = "HIGH" | "LOW" | "INCONCLUSIVE";
export type StepOutcome = "PASS" | "FAIL" | "FLAGGED" | "INCONCLUSIVE";

export interface SwipeVector {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface AgentStepResult {
  action: AgentAction;
  coordinates?: { x: number; y: number };
  swipeVector?: SwipeVector;
  inputText?: string;
  confidence: number;
  reasoning: string;
  uiAnomaly: boolean;
  anomalyDescription?: string;
  extractedData?: Record<string, string>;
}

export interface StepContext {
  previousStepData?: Record<string, string>;
  flowGoal: string;
}

export interface GateDecision {
  tier: ConfidenceTier;
  shouldExecute: boolean;
  shouldFlag: boolean;
}

export interface FlowStep {
  instruction: string;
  assert?: boolean;
}

export interface Flow {
  name: string;
  app: string;
  description: string;
  goal: string;
  steps: FlowStep[];
}
