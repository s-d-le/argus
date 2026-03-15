import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { TestRun, StepRecord } from "@/lib/models";

export async function GET() {
  try {
    await connectDB();

    const latestRun = await TestRun.findOne()
      .sort({ startedAt: -1 })
      .lean();

    if (!latestRun) {
      return NextResponse.json(
        { error: "No runs found" },
        { status: 404 }
      );
    }

    const steps = await StepRecord.find({ testRunId: latestRun.id })
      .sort({ stepIndex: 1 })
      .lean();

    return NextResponse.json({ ...latestRun, steps });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[API] /runs/latest error: ${message}`);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
