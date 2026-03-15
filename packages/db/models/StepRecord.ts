import mongoose, { Schema, Document } from "mongoose";

export interface IStepRecord extends Document {
  id: string;
  testRunId: string;
  stepIndex: number;
  instruction?: string;
  action?: "tap" | "swipe" | "input" | "scroll" | "assert" | "back" | "none";
  coordinates?: { x: number; y: number };
  inputText?: string;
  confidence?: number;
  tier?: "HIGH" | "LOW" | "INCONCLUSIVE";
  outcome?: "PASS" | "FAIL" | "FLAGGED" | "INCONCLUSIVE";
  reasoning?: string;
  uiAnomaly: boolean;
  anomalyDescription?: string;
  extractedData?: Record<string, string>;
  screenshotPath?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  durationMs?: number;
  createdAt: Date;
  schemaVersion: number;
}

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
  uiAnomaly: { type: Boolean, required: true, default: false },
  anomalyDescription: { type: String },
  extractedData: { type: Map, of: String },
  screenshotPath: { type: String },
  inputTokens: { type: Number },
  outputTokens: { type: Number },
  costUsd: { type: Number },
  durationMs: { type: Number },
  createdAt: { type: Date, default: Date.now },
  schemaVersion: { type: Number, default: 1 },
});

StepRecordSchema.index({ testRunId: 1, stepIndex: 1 });

export const StepRecord = mongoose.model<IStepRecord>(
  "StepRecord",
  StepRecordSchema,
);
