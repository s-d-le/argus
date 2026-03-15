import mongoose, { Schema, Document } from "mongoose";

export interface ITestRun extends Document {
  id: string;
  flowName: string;
  flowFile?: string;
  status: "running" | "completed" | "failed";
  totalSteps?: number;
  passCount: number;
  flaggedCount: number;
  inconclusiveCount: number;
  failCount: number;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  startedAt: Date;
  completedAt?: Date;
  schemaVersion: number;
}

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

export const TestRun = mongoose.model<ITestRun>("TestRun", TestRunSchema);
