import mongoose, { Schema } from "mongoose";

const TestRunSchema = new Schema({
  id: { type: String, required: true, unique: true },
  flowName: { type: String, required: true },
  flowFile: { type: String },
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
  totalCostUsd: { type: Number, default: 0 },
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  schemaVersion: { type: Number, default: 1 },
});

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
  extractedData: { type: Object },
  screenshotPath: { type: String },
  inputTokens: { type: Number },
  outputTokens: { type: Number },
  costUsd: { type: Number },
  durationMs: { type: Number },
  createdAt: { type: Date, default: Date.now },
  schemaVersion: { type: Number, default: 1 },
});

StepRecordSchema.index({ testRunId: 1, stepIndex: 1 });

export const TestRun =
  mongoose.models.TestRun || mongoose.model("TestRun", TestRunSchema);
export const StepRecord =
  mongoose.models.StepRecord || mongoose.model("StepRecord", StepRecordSchema);
