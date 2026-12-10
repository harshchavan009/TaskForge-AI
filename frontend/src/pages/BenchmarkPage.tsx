import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  FileText,
  Play,
  RefreshCw,
  ShieldAlert,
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
import { apiFetch, humanizeApiError } from "../lib/api";
import type {
  BenchmarkLeaderboardEntry,
  BenchmarkRun,
  TaskRecord,
} from "../types/api";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Textarea,
  Timestamp,
  useToast,
} from "../components/ui";
import { useVisibleRefetchInterval } from "../lib/live";
import { useLiveHealth } from "../lib/health";
import { useChartPalette } from "../lib/chartTheme";
import { shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function BenchmarkPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const palette = useChartPalette();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const selectedTaskId = searchParams.get("task") || "";
  const setSelectedTaskId = (taskId: string) => {
    const next = new URLSearchParams(searchParams);
    if (taskId) {
      next.set("task", taskId);
    } else {
      next.delete("task");
    }
    setSearchParams(next, { replace: true });
  };
  const [agentName, setAgentName] = useState("candidate-agent");
  const [provider, setProvider] = useState<"openai" | "anthropic" | "gemini">("openai");
  const [modelName, setModelName] = useState("gpt-4o-mini");
  const [showManual, setShowManual] = useState(false);
  const [manualPath, setManualPath] = useState("");
  const [manualContent, setManualContent] = useState("");
  const [selectedLogRunId, setSelectedLogRunId] = useState<string | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [sandboxFixOpen, setSandboxFixOpen] = useState(false);
  const { health, refresh: refreshHealth } = useLiveHealth(8000);
  const sandboxUnavailable = health !== null && health.sandbox_available === false;

  const {
    data: tasks,
    isError: tasksIsError,
    error: tasksError,
    refetch: refetchTasks,
    isFetching: tasksFetching,
  } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const validatedTasks = useMemo(
    () => (tasks || []).filter((t) => t.status === "validated" || t.status === "exported"),
    [tasks],
  );

  const activeTaskId = selectedTaskId || validatedTasks[0]?.id || "";

  const benchInterval = useVisibleRefetchInterval(7000);

  const {
    data: runs,
    isLoading: runsLoading,
    isError: runsIsError,
    error: runsError,
    refetch: refetchRuns,
    isFetching: runsFetching,
  } = useQuery({
    queryKey: ["benchmarks"],
    queryFn: () => apiFetch<BenchmarkRun[]>("/benchmarks"),
    refetchInterval: benchInterval,
  });

  const {
    data: leaderboard,
    isLoading: boardLoading,
    isError: boardIsError,
    error: boardError,
    refetch: refetchBoard,
    isFetching: boardFetching,
  } = useQuery({
    queryKey: ["benchmark-leaderboard"],
    queryFn: () => apiFetch<BenchmarkLeaderboardEntry[]>("/benchmarks/leaderboard"),
    refetchInterval: benchInterval,
  });

  const {
    data: runLog,
    isLoading: logLoading,
    isError: logIsError,
    error: logError,
    refetch: refetchLog,
    isFetching: logFetching,
  } = useQuery({
    queryKey: ["benchmark-log", selectedLogRunId],
    queryFn: () =>
      apiFetch<{ benchmark_id: string; content: string }>(`/benchmarks/${selectedLogRunId}/log`),
    enabled: Boolean(selectedLogRunId),
  });

  const runMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<BenchmarkRun>("/benchmarks/run", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      setBenchError(null);
      setShowManual(false);
      queryClient.invalidateQueries({ queryKey: ["benchmarks"] });
      queryClient.invalidateQueries({ queryKey: ["benchmark-leaderboard"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success(
        created.passed ? "Benchmark passed" : "Benchmark finished",
        `${created.agent_name} (${created.model_name}): ${created.passed ? "Passed" : "Failed"}`,
      );
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Benchmark run failed");
      setBenchError(msg);
      toast.error("Benchmark run failed", msg);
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
    [leaderboard],
  );

  const taskOptions = validatedTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 36),
    hint: shortSha(t.starting_commit_sha),
  }));

  const providerOptions = [
    { value: "openai", label: "OpenAI (server config)" },
    { value: "anthropic", label: "Anthropic (server config)" },
    { value: "gemini", label: "Gemini (server config)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Benchmarks"
        description="Evaluate external coding agents against validated tasks inside the isolated sandbox and compare real pass rates, latency, and failure categories."
      />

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
                <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{showManual ? "Use LLM Agent" : "Manual Candidate Edit"}</span>
              </Button>
            }
          />
          <form onSubmit={handleRun} className="space-y-4 p-5">
            {benchError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                <span>{benchError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                  Validated Task
                </span>
                <Select
                  aria-label="Validated Task"
                  value={activeTaskId}
                  onChange={setSelectedTaskId}
                  options={taskOptions}
                  disabled={validatedTasks.length === 0}
                  placeholder="No validated tasks yet"
                />
              </div>

              <div>
                <label
                  htmlFor="benchmark-agent-name"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Agent Name
                </label>
                <Input
                  id="benchmark-agent-name"
                  type="text"
                  required
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                  Provider
                </span>
                <Select
                  aria-label="Provider"
                  value={provider}
                  onChange={(v) => setProvider(v as "openai" | "anthropic" | "gemini")}
                  options={providerOptions}
                />
              </div>

              <div>
                <label
                  htmlFor="benchmark-model-id"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Model Identifier
                </label>
                <Input
                  id="benchmark-model-id"
                  type="text"
                  required
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>

            {showManual ? (
              <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 md:grid-cols-3">
                <div>
                  <label
                    htmlFor="benchmark-manual-path"
                    className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                  >
                    Candidate Target File
                  </label>
                  <Input
                    id="benchmark-manual-path"
                    type="text"
                    required
                    value={manualPath}
                    onChange={(e) => setManualPath(e.target.value)}
                    placeholder="src/module.py"
                    className="font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label
                    htmlFor="benchmark-manual-content"
                    className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                  >
                    Candidate File Content
                  </label>
                  <Textarea
                    id="benchmark-manual-content"
                    rows={4}
                    required
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    className="font-mono text-[13px]"
                  />
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {sandboxUnavailable ? (
                <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-warning">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>Disabled while container sandbox is offline.</span>
                  <button
                    type="button"
                    onClick={() => setSandboxFixOpen((p) => !p)}
                    aria-expanded={sandboxFixOpen}
                    className="inline-flex items-center gap-0.5 font-mono text-[11.5px] underline underline-offset-2"
                  >
                    {sandboxFixOpen ? (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.5} />
                    ) : (
                      <ChevronRight className="h-3 w-3" strokeWidth={1.5} />
                    )}
                    <span>How to fix</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => refreshHealth(true)}
                    className="inline-flex items-center gap-1 font-mono text-[11.5px] text-link underline-offset-2 hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                    <span>Recheck</span>
                  </button>
                </div>
              ) : (
                <span />
              )}
              <Button
                type="submit"
                disabled={!activeTaskId || runMutation.isPending || sandboxUnavailable}
                title={
                  sandboxUnavailable
                    ? "Container sandbox is unavailable on the server"
                    : undefined
                }
              >
                <Play className="h-4 w-4" strokeWidth={1.5} />
                <span>{runMutation.isPending ? "Evaluating..." : "Execute Benchmark Run"}</span>
              </Button>
            </div>
            {sandboxUnavailable && sandboxFixOpen ? (
              <ol className="list-decimal space-y-1 rounded-[8px] border border-border bg-surface-2 p-3 pl-6 text-[12.5px] text-ink-primary">
                <li>Start Docker Desktop or the Docker daemon on the server host.</li>
                <li>Verify socket access for the backend service process and click Recheck.</li>
              </ol>
            ) : null}
          </form>
        </Card>
      ) : null}

      {tasksIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load validated tasks"
            message={humanizeApiError(tasksError, "Failed to load tasks")}
            onRetry={() => refetchTasks()}
            retrying={tasksFetching}
          />
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Agent Leaderboard"
            description="Aggregated strictly from completed benchmark evaluations"
          />
          <div className="p-5">
            {boardLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : boardIsError ? (
              <ErrorState
                title="Unable to load leaderboard"
                message={humanizeApiError(boardError, "Failed to load leaderboard")}
                onRetry={() => refetchBoard()}
                retrying={boardFetching}
              />
            ) : !leaderboard || leaderboard.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" strokeWidth={1.5} />}
                title="No benchmark runs recorded yet"
                description="Execute an evaluation against a validated task above to compare agent pass rates."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[13px] tabular-nums">
                  <thead className="border-b border-border text-ink-tertiary">
                    <tr>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Agent</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Model</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Pass Rate</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Runs</th>
                      <th scope="col" className="py-2.5 font-medium">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-ink-primary">
                    {leaderboard.map((row) => (
                      <tr key={`${row.agent_name}-${row.model_name}`}>
                        <td className="py-2.5 pr-4 font-medium">{row.agent_name}</td>
                        <td className="py-2.5 pr-4 text-ink-secondary">{row.model_name}</td>
                        <td className="py-2.5 pr-4 text-verified">{row.pass_rate_percent}%</td>
                        <td className="py-2.5 pr-4">
                          {row.passed_runs}/{row.total_runs}
                        </td>
                        <td className="py-2.5 text-ink-secondary">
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
          <div className="h-72 p-4">
            {boardLoading ? (
              <Skeleton className="h-full w-full" />
            ) : boardIsError ? (
              <ErrorState
                title="Unable to load comparison chart"
                message={humanizeApiError(boardError, "Failed to load benchmark leaderboard")}
                onRetry={() => refetchBoard()}
                retrying={boardFetching}
              />
            ) : chartData.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" strokeWidth={1.5} />}
                title="No chart data available"
                description="Pass rate bars appear once real benchmark evaluations complete."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke={palette.axisStroke} fontSize={12} />
                  <YAxis stroke={palette.axisStroke} fontSize={12} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      borderRadius: "8px",
                      fontSize: "12.5px",
                    }}
                  />
                  <Bar dataKey="passRate" fill={palette.ember} radius={[4, 4, 0, 0]} isAnimationActive={false} />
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
        <div className="p-5">
          {runsLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : runsIsError ? (
            <ErrorState
              title="Unable to load benchmark runs"
              message={humanizeApiError(runsError, "Failed to load benchmark execution history")}
              onRetry={() => refetchRuns()}
              retrying={runsFetching}
            />
          ) : !runs || runs.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" strokeWidth={1.5} />}
              title="No benchmark runs executed yet"
              description="Execute an evaluation run above to populate execution history and logs."
            />
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[13px] tabular-nums">
                  <thead className="border-b border-border text-ink-tertiary">
                    <tr>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Agent / Model</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Task</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Outcome</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Failure Category</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Duration</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Created</th>
                      <th scope="col" className="py-2.5 font-medium">Log</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-ink-primary">
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td className="py-2.5 pr-4">
                          {run.agent_name} ({run.model_name})
                        </td>
                        <td className="py-2.5 pr-4 text-ink-secondary">
                          {run.task_id.slice(0, 8)}
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusChip status={run.passed ? "passed" : "failed"} />
                        </td>
                        <td className="py-2.5 pr-4 text-warning">
                          {run.failure_category || "none"}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-secondary">
                          {run.duration_seconds !== null ? `${run.duration_seconds.toFixed(2)}s` : "N/A"}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-secondary">
                          <Timestamp value={run.created_at} />
                        </td>
                        <td className="py-2.5">
                          {run.has_execution_log ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setSelectedLogRunId(selectedLogRunId === run.id ? null : run.id)
                              }
                            >
                              <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                ) : logIsError ? (
                  <ErrorState
                    title="Unable to load execution log"
                    message={humanizeApiError(logError, "Failed to load benchmark log")}
                    onRetry={() => refetchLog()}
                    retrying={logFetching}
                  />
                ) : (
                  <pre className="max-h-72 overflow-auto rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary">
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
