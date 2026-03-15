"use client";

import { useEffect, useState, useCallback } from "react";

interface StepRecord {
  id: string;
  stepIndex: number;
  instruction: string;
  action: string;
  coordinates?: { x: number; y: number };
  confidence: number;
  tier: "HIGH" | "LOW" | "INCONCLUSIVE";
  outcome: "PASS" | "FAIL" | "FLAGGED" | "INCONCLUSIVE";
  reasoning: string;
  uiAnomaly: boolean;
  anomalyDescription?: string;
  screenshotPath?: string;
  costUsd: number;
  durationMs: number;
}

interface TestRun {
  id: string;
  flowName: string;
  status: "running" | "completed" | "failed";
  totalSteps: number;
  passCount: number;
  flaggedCount: number;
  inconclusiveCount: number;
  failCount: number;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  startedAt: string;
  completedAt?: string;
  steps: StepRecord[];
}

const POLL_INTERVAL_MS = 3000;

const OUTCOME_STYLES: Record<string, string> = {
  PASS: "bg-green-500/20 text-green-400 border-green-500/30",
  FLAGGED: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  INCONCLUSIVE: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
  FAIL: "bg-red-500/20 text-red-400 border-red-500/30",
};

const STATUS_STYLES: Record<string, string> = {
  running: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  completed: "bg-green-500/20 text-green-400 border-green-500/30",
  failed: "bg-red-500/20 text-red-400 border-red-500/30",
};

function formatDuration(startedAt: string, completedAt?: string): string {
  const start = new Date(startedAt).getTime();
  const end = completedAt ? new Date(completedAt).getTime() : Date.now();
  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export default function DashboardPage() {
  const [run, setRun] = useState<TestRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await fetch("/api/runs/latest");
      if (!res.ok) {
        if (res.status === 404) {
          setRun(null);
          setLoading(false);
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setRun(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLatest();
  }, [fetchLatest]);

  useEffect(() => {
    if (!run || run.status !== "running") return;
    const interval = setInterval(fetchLatest, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [run, fetchLatest]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400 text-lg">Loading...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-red-400 text-lg">Error: {error}</p>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-300 mb-2">Argus</h1>
          <p className="text-gray-500">No test runs yet. Run <code className="bg-gray-800 px-2 py-1 rounded text-sm">argus run --flow &lt;name&gt;</code> to get started.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-4 mb-3">
          <h1 className="text-3xl font-bold tracking-tight">Argus</h1>
          <span className={`px-3 py-1 rounded-full text-xs font-medium border ${STATUS_STYLES[run.status]}`}>
            {run.status.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-gray-900 rounded-lg p-4 border border-gray-800">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Flow</p>
            <p className="text-sm font-medium mt-1">{run.flowName}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Duration</p>
            <p className="text-sm font-medium mt-1">{formatDuration(run.startedAt, run.completedAt)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Cost</p>
            <p className="text-sm font-medium mt-1">${run.totalCostUsd.toFixed(4)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Tokens</p>
            <p className="text-sm font-medium mt-1">{(run.inputTokens + run.outputTokens).toLocaleString()}</p>
          </div>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="flex gap-3 mb-6">
        {[
          { label: "PASS", count: run.passCount, color: "text-green-400" },
          { label: "FLAGGED", count: run.flaggedCount, color: "text-yellow-400" },
          { label: "INCONCLUSIVE", count: run.inconclusiveCount, color: "text-cyan-400" },
          { label: "FAIL", count: run.failCount, color: "text-red-400" },
        ].map(({ label, count, color }) => (
          <div key={label} className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 text-center">
            <p className={`text-2xl font-bold ${color}`}>{count}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      {/* Step Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {run.steps.map((step) => (
          <div key={step.id} className="bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
            <div className="flex">
              {step.screenshotPath && (
                <div className="w-32 h-32 flex-shrink-0 bg-gray-800">
                  <img
                    src={`/api/screenshots/${step.screenshotPath}`}
                    alt={`Step ${step.stepIndex + 1}`}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-3 flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs text-gray-500 font-mono">Step {step.stepIndex + 1}</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium border ${OUTCOME_STYLES[step.outcome]}`}>
                    {step.outcome}
                  </span>
                  <span className="text-xs text-gray-500 ml-auto">{step.confidence.toFixed(2)}</span>
                </div>
                <p className="text-sm text-gray-300 mb-1 truncate">{step.instruction}</p>
                <p className="text-xs text-gray-500 truncate">{step.reasoning}</p>
                {step.action !== "assert" && step.action !== "none" && (
                  <p className="text-xs text-gray-600 mt-1 font-mono">
                    {step.action}
                    {step.coordinates && ` @ (${step.coordinates.x}, ${step.coordinates.y})`}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
