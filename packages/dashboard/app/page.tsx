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
  extractedData?: Record<string, string>;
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
  const [selectedStep, setSelectedStep] = useState<StepRecord | null>(null);
  const [showPreviousData, setShowPreviousData] = useState(true);
  const [showExtractedData, setShowExtractedData] = useState(true);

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
          <p className="text-gray-500">
            No test runs yet. Run{" "}
            <code className="bg-gray-800 px-2 py-1 rounded text-sm">
              argus run --flow &lt;name&gt;
            </code>{" "}
            to get started.
          </p>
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
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium border ${STATUS_STYLES[run.status]}`}
          >
            {run.status.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-gray-900 rounded-lg p-4 border border-gray-800">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">
              Flow
            </p>
            <p className="text-sm font-medium mt-1">{run.flowName}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">
              Duration
            </p>
            <p className="text-sm font-medium mt-1">
              {formatDuration(run.startedAt, run.completedAt)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">
              Cost
            </p>
            <p className="text-sm font-medium mt-1">
              ${run.totalCostUsd.toFixed(4)}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">
              Tokens
            </p>
            <p className="text-sm font-medium mt-1">
              {(run.inputTokens + run.outputTokens).toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="flex gap-3 mb-6">
        {[
          { label: "PASS", count: run.passCount, color: "text-green-400" },
          {
            label: "FLAGGED",
            count: run.flaggedCount,
            color: "text-yellow-400",
          },
          {
            label: "INCONCLUSIVE",
            count: run.inconclusiveCount,
            color: "text-cyan-400",
          },
          { label: "FAIL", count: run.failCount, color: "text-red-400" },
        ].map(({ label, count, color }) => (
          <div
            key={label}
            className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 text-center"
          >
            <p className={`text-2xl font-bold ${color}`}>{count}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      {/* Step Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {run.steps.map((step) => (
          <div
            key={step.id}
            className="bg-gray-900 border border-gray-800 rounded-lg overflow-hidden cursor-pointer hover:border-gray-700 transition-colors"
            onClick={() => setSelectedStep(step)}
          >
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
                  <span className="text-xs text-gray-500 font-mono">
                    Step {step.stepIndex + 1}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium border ${OUTCOME_STYLES[step.outcome]}`}
                  >
                    {step.outcome}
                  </span>
                  <span className="text-xs text-gray-500 ml-auto">
                    {step.confidence.toFixed(2)}
                  </span>
                </div>
                <p className="text-sm text-gray-300 mb-1 truncate">
                  {step.instruction}
                </p>
                <p className="text-xs text-gray-500 truncate">
                  {step.reasoning}
                </p>
                {step.action !== "assert" && step.action !== "none" && (
                  <p className="text-xs text-gray-600 mt-1 font-mono">
                    {step.action}
                    {step.coordinates &&
                      ` @ (${step.coordinates.x}, ${step.coordinates.y})`}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Step Detail Modal */}
      {selectedStep && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedStep(null)}
        >
          <div
            className="bg-gray-900 border border-gray-700 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="sticky top-0 bg-gray-900 border-b border-gray-800 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold">
                  Step {selectedStep.stepIndex + 1}
                </h2>
                <span
                  className={`px-2 py-1 rounded text-xs font-medium border ${OUTCOME_STYLES[selectedStep.outcome]}`}
                >
                  {selectedStep.outcome}
                </span>
                <span className="text-sm text-gray-500">
                  Confidence: {selectedStep.confidence.toFixed(2)} [
                  {selectedStep.tier}]
                </span>
              </div>
              <button
                onClick={() => setSelectedStep(null)}
                className="text-gray-400 hover:text-gray-200 text-2xl leading-none"
              >
                ×
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6">
              {/* Screenshot */}
              {selectedStep.screenshotPath && (
                <div className="bg-gray-800 rounded-lg p-4">
                  <h3 className="text-sm font-semibold text-gray-400 mb-3 uppercase tracking-wide">
                    Screenshot
                  </h3>
                  <img
                    src={`/api/screenshots/${selectedStep.screenshotPath}`}
                    alt={`Step ${selectedStep.stepIndex + 1}`}
                    className="w-full rounded border border-gray-700"
                  />
                </div>
              )}

              {/* Instruction */}
              <div>
                <h3 className="text-sm font-semibold text-gray-400 mb-2 uppercase tracking-wide">
                  Instruction
                </h3>
                <p className="text-base text-gray-200">
                  {selectedStep.instruction}
                </p>
              </div>

              {/* Action */}
              <div>
                <h3 className="text-sm font-semibold text-gray-400 mb-2 uppercase tracking-wide">
                  Action
                </h3>
                <div className="bg-gray-800 rounded p-3 font-mono text-sm">
                  <span className="text-cyan-400">{selectedStep.action}</span>
                  {selectedStep.coordinates && (
                    <span className="text-gray-400">
                      {" "}
                      @ ({selectedStep.coordinates.x},{" "}
                      {selectedStep.coordinates.y})
                    </span>
                  )}
                </div>
              </div>

              {/* Reasoning */}
              <div>
                <h3 className="text-sm font-semibold text-gray-400 mb-2 uppercase tracking-wide">
                  AI Reasoning
                </h3>
                <p className="text-sm text-gray-300 leading-relaxed">
                  {selectedStep.reasoning}
                </p>
              </div>

              {/* Previous Step Data (Received) */}
              {run &&
                selectedStep.stepIndex > 0 &&
                (() => {
                  const prevStep = run.steps.find(
                    (s) => s.stepIndex === selectedStep.stepIndex - 1,
                  );
                  return (
                    prevStep?.extractedData &&
                    Object.keys(prevStep.extractedData).length > 0 && (
                      <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg overflow-hidden">
                        <button
                          onClick={() => setShowPreviousData(!showPreviousData)}
                          className="w-full p-4 flex items-center justify-between hover:bg-purple-500/5 transition-colors"
                        >
                          <h3 className="text-sm font-semibold text-purple-400 uppercase tracking-wide">
                            ⬅️ Previous Step Data (received from step{" "}
                            {selectedStep.stepIndex})
                          </h3>
                          <span className="text-purple-400 text-xl">
                            {showPreviousData ? "−" : "+"}
                          </span>
                        </button>
                        {showPreviousData && (
                          <div className="px-4 pb-4">
                            <div className="bg-gray-800 rounded p-3 font-mono text-sm space-y-1">
                              {Object.entries(prevStep.extractedData).map(
                                ([key, value]) => (
                                  <div key={key} className="flex">
                                    <span className="text-cyan-400">
                                      {key}:
                                    </span>
                                    <span className="text-gray-300 ml-2">
                                      "{value}"
                                    </span>
                                  </div>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  );
                })()}

              {/* Extracted Data (Sent to Next Step) */}
              {selectedStep.extractedData &&
                Object.keys(selectedStep.extractedData).length > 0 && (
                  <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg overflow-hidden">
                    <button
                      onClick={() => setShowExtractedData(!showExtractedData)}
                      className="w-full p-4 flex items-center justify-between hover:bg-blue-500/5 transition-colors"
                    >
                      <h3 className="text-sm font-semibold text-blue-400 uppercase tracking-wide">
                        📦 Extracted Data (sent to step{" "}
                        {selectedStep.stepIndex + 2})
                      </h3>
                      <span className="text-blue-400 text-xl">
                        {showExtractedData ? "−" : "+"}
                      </span>
                    </button>
                    {showExtractedData && (
                      <div className="px-4 pb-4">
                        <div className="bg-gray-800 rounded p-3 font-mono text-sm space-y-1">
                          {Object.entries(selectedStep.extractedData).map(
                            ([key, value]) => (
                              <div key={key} className="flex">
                                <span className="text-cyan-400">{key}:</span>
                                <span className="text-gray-300 ml-2">
                                  "{value}"
                                </span>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {/* UI Anomaly */}
              {selectedStep.uiAnomaly && selectedStep.anomalyDescription && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
                  <h3 className="text-sm font-semibold text-red-400 mb-2 uppercase tracking-wide">
                    ⚠️ UI Anomaly Detected
                  </h3>
                  <p className="text-sm text-red-300">
                    {selectedStep.anomalyDescription}
                  </p>
                </div>
              )}

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-gray-800 rounded-lg p-3">
                  <h3 className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wide">
                    Cost
                  </h3>
                  <p className="text-lg font-bold text-gray-200">
                    ${selectedStep.costUsd.toFixed(4)}
                  </p>
                </div>
                <div className="bg-gray-800 rounded-lg p-3">
                  <h3 className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wide">
                    Duration
                  </h3>
                  <p className="text-lg font-bold text-gray-200">
                    {selectedStep.durationMs}ms
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
