import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  FileText,
  Play,
  Trophy,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, ApiError } from "../lib/api";
import type {
  BenchmarkLeaderboardEntry,
  BenchmarkRun,
  TaskRecord,
} from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function BenchmarkPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [agentName, setAgentName] = useState("candidate-agent");
  const [provider, setProvider] = useState<"openai" | "anthropic" | "gemini">("openai");
  const [modelName, setModelName] = useState("gpt-4o-mini");
  const [showManual, setShowManual] = useState(false);
  const [manualPath, setManualPath] = useState("");
  const [manualContent, setManualContent] = useState("");
  const [selectedLogRunId, setSelectedLogRunId] = useState<string | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  const { data: tasks } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const validatedTasks = useMemo(
    () => (tasks || []).filter((t) => t.status === "validated" || t.status === "exported"),
    [tasks]
  );

  const activeTaskId = selectedTaskId || validatedTasks[0]?.id || "";

  const { data: runs, isLoading: runsLoading } = useQuery({
    queryKey: ["benchmarks"],
    queryFn: () => apiFetch<BenchmarkRun[]>("/benchmarks"),
  });

  const { data: leaderboard, isLoading: boardLoading } = useQuery({
    queryKey: ["benchmark-leaderboard"],
    queryFn: () => apiFetch<BenchmarkLeaderboardEntry[]>("/benchmarks/leaderboard"),
  });

  const { data: runLog, isLoading: logLoading } = useQuery({
    queryKey: ["benchmark-log", selectedLogRunId],
    queryFn: () => apiFetch<{ benchmark_id: string; content: string }>(`/benchmarks/${selectedLogRunId}/log`),
    enabled: Boolean(selectedLogRunId),
  });

  const runMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<BenchmarkRun>("/benchmarks/run", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setBenchError(null);
      setShowManual(false);
      queryClient.invalidateQueries({ queryKey: ["benchmarks"] });
      queryClient.invalidateQueries({ queryKey: ["benchmark-leaderboard"] });
    },
    onError: (err) => {
      setBenchError(err instanceof ApiError ? err.message : "Benchmark run failed");
    },
  });

  const handleRun = (event: React.FormEvent) => {
    event.preventDefault();
    setBenchError(null);
    runMutation.mutate({
      task_id: activeTaskId,
      agent_name: agentName.trim(),
      provider,
      model_name: modelName.trim(),
      manual_candidate_edits:
        showManual && manualPath.trim()
          ? [{ file_path: manualPath.trim(), content: manualContent }]
          : null,
    });
  };

  const chartData = useMemo(
    () =>
      (leaderboard || []).map((entry) => ({
        label: `${entry.agent_name} (${entry.model_name})`,
        passRate: entry.pass_rate_percent,
      })),
    [leaderboard]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          Benchmarking Workspace
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Evaluate external coding agents against validated tasks inside the isolated sandbox and compare real pass rates, latency, and failure categories.
        </p>
      </div>

      {canMutate ? (
        <Card>
          <CardHeader
            title="Run Agent Evaluation"
            description="Evaluates candidate patches against held-out task feature tests on the unmodified starting commit SHA"
            action={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setShowManual((p) => !p)}
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>{showManual ? "Use LLM Agent" : "Manual Candidate Edit"}</span>
              </Button>
            }
          />
          <form onSubmit={handleRun} className="space-y-4 p-4">
            {benchError ? (
              <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{benchError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Validated Task
                </label>
                <select
                  value={activeTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  disabled={validatedTasks.length === 0}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                >
                  {validatedTasks.length === 0 ? (
                    <option value="">No validated tasks yet</option>
                  ) : (
                    validatedTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title.slice(0, 36)} ({shortSha(t.starting_commit_sha)})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Agent Name
                </label>
                <input
                  type="text"
                  required
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Provider
                </label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as "openai" | "anthropic" | "gemini")}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                >
                  <option value="openai">openai</option>
                  <option value="anthropic">anthropic</option>
                  <option value="gemini">gemini</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Model Identifier
                </label>
                <input
                  type="text"
                  required
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            {showManual ? (
              <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Candidate Target File
                  </label>
                  <input
                    type="text"
                    required
                    value={manualPath}
                    onChange={(e) => setManualPath(e.target.value)}
                    placeholder="src/module.py"
                    className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Candidate File Content
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={!activeTaskId || runMutation.isPending}>
                <Play className="h-4 w-4" />
                <span>{runMutation.isPending ? "Evaluating..." : "Execute Benchmark Run"}</span>
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Agent Leaderboard"
            description="Aggregated strictly from executed benchmark runs in PostgreSQL"
          />
          <div className="p-4">
            {boardLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : !leaderboard || leaderboard.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" />}
                title="No benchmark runs recorded yet"
                description="Execute an evaluation against a validated task above to compare agent pass rates."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-border text-slate-400">
                    <tr>
                      <th className="py-2 pr-4">Agent</th>
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Pass Rate</th>
                      <th className="py-2 pr-4">Runs</th>
                      <th className="py-2">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {leaderboard.map((row) => (
                      <tr key={`${row.agent_name}-${row.model_name}`}>
                        <td className="py-2 pr-4 font-medium">{row.agent_name}</td>
                        <td className="py-2 pr-4 text-slate-400">{row.model_name}</td>
                        <td className="py-2 pr-4 text-sky-300">{row.pass_rate_percent}%</td>
                        <td className="py-2 pr-4">
                          {row.passed_runs}/{row.total_runs}
                        </td>
                        <td className="py-2 text-slate-400">
                          {row.avg_duration_seconds !== null ? `${row.avg_duration_seconds}s` : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Pass Rate Comparison"
            description="Verified sandbox pass percentage by agent and model"
          />
          <div className="h-64 p-4">
            {chartData.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No chart data available"
                description="Pass rate bars appear once real benchmark evaluations complete."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="#1F2937" strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#334155",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="passRate" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Benchmark Execution History"
          description="Every individual evaluation record and failure category"
        />
        <div className="p-4">
          {runsLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !runs || runs.length === 0 ? (
            <p className="text-xs text-slate-400">No benchmark runs executed yet.</p>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-border text-slate-400">
                    <tr>
                      <th className="py-2 pr-4">Agent / Model</th>
                      <th className="py-2 pr-4">Task</th>
                      <th className="py-2 pr-4">Outcome</th>
                      <th className="py-2 pr-4">Failure Category</th>
                      <th className="py-2 pr-4">Duration</th>
                      <th className="py-2 pr-4">Created</th>
                      <th className="py-2">Log</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td className="py-2 pr-4">
                          {run.agent_name} ({run.model_name})
                        </td>
                        <td className="py-2 pr-4 text-slate-400">{run.task_id.slice(0, 8)}</td>
                        <td className="py-2 pr-4">
                          <Badge tone={statusTone(run.passed ? "passed" : "failed")}>
                            {run.passed ? "PASSED" : "FAILED"}
                          </Badge>
                        </td>
                        <td className="py-2 pr-4 text-amber-300">
                          {run.failure_category || "none"}
                        </td>
                        <td className="py-2 pr-4 text-slate-400">
                          {run.duration_seconds !== null ? `${run.duration_seconds.toFixed(2)}s` : "N/A"}
                        </td>
                        <td className="py-2 pr-4 text-slate-400">
                          {formatTimestamp(run.created_at)}
                        </td>
                        <td className="py-2">
                          {run.has_execution_log ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setSelectedLogRunId(selectedLogRunId === run.id ? null : run.id)
                              }
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>Inspect</span>
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedLogRunId ? (
                logLoading ? (
                  <Skeleton className="h-40 w-full" />
                ) : (
                  <pre className="max-h-72 overflow-auto rounded-md border border-slate-800 bg-canvas p-4 font-mono text-xs text-slate-200">
                    {runLog?.content || "Empty log"}
                  </pre>
                )
              ) : null}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
