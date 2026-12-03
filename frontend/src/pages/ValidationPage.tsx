import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  FlaskConical,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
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
import type { TaskRecord, ValidationLog, ValidationRun, ValidationStageResult } from "../types/api";
import {
  Button,
  Card,
  CardHeader,
  CopyButton,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { useVisibleRefetchInterval } from "../lib/live";
import { useLiveHealth } from "../lib/health";
import { useChartPalette } from "../lib/chartTheme";
import { shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

function StageResultCard({
  title,
  stage,
}: {
  title: string;
  stage: ValidationStageResult;
}) {
  const status = stage?.status || "NOT_RUN";
  return (
    <Card>
      <CardHeader
        title={title}
        description={stage?.command ? `Command: ${stage.command}` : "Stage output"}
        action={<StatusChip status={status} />}
      />
      <div className="space-y-3 p-4 text-[14px]">
        {!stage || Object.keys(stage).length === 0 ? (
          <p className="text-[13px] text-ink-secondary">This stage did not execute.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2.5 font-mono text-[12px] tabular-nums">
              <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                <span className="block text-[11px] uppercase text-ink-tertiary">Exit Code</span>
                <span className="mt-0.5 block font-semibold text-ink-primary">
                  {stage.exit_code !== undefined && stage.exit_code !== null
                    ? stage.exit_code
                    : "N/A"}
                </span>
              </div>
              <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                <span className="block text-[11px] uppercase text-ink-tertiary">Duration</span>
                <span className="mt-0.5 block font-semibold text-ink-primary">
                  {typeof stage.duration_seconds === "number"
                    ? `${stage.duration_seconds.toFixed(2)}s`
                    : "N/A"}
                </span>
              </div>
              <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                <span className="block text-[11px] uppercase text-ink-tertiary">Counts</span>
                <span className="mt-0.5 block font-semibold text-ink-primary">
                  {stage.counts
                    ? `${stage.counts.passed ?? 0}p / ${stage.counts.failed ?? 0}f / ${stage.counts.skipped ?? 0}s`
                    : "N/A"}
                </span>
              </div>
            </div>

            {typeof stage.fail_to_pass_verified === "boolean" ? (
              <div className="flex items-center gap-2 rounded-[6px] border border-border bg-canvas px-3 py-2 text-[13px]">
                {stage.fail_to_pass_verified ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-warning" strokeWidth={1.5} />
                )}
                <span className="text-ink-primary">
                  {stage.fail_to_pass_verified
                    ? `Fail-to-pass verified (pre-impl exit ${stage.pre_impl_exit_code})`
                    : `Pre-implementation check exit: ${stage.pre_impl_exit_code ?? "N/A"}`}
                </span>
              </div>
            ) : null}

            {stage.blocked_reason ? (
              <p className="text-[13px] text-warning">{stage.blocked_reason}</p>
            ) : null}

            {stage.output_excerpt ? (
              <pre className="max-h-44 overflow-auto rounded-[6px] border border-border bg-canvas p-3 font-mono text-[12px] leading-[19px] text-ink-secondary">
                {stage.output_excerpt}
              </pre>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

export function ValidationPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const palette = useChartPalette();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [commandOverride, setCommandOverride] = useState("");
  const [selectedValidationId, setSelectedValidationId] = useState<string | null>(null);
  const [showRawLog, setShowRawLog] = useState(false);
  const [valError, setValError] = useState<string | null>(null);
  const [sandboxFixOpen, setSandboxFixOpen] = useState(false);
  const { health, refresh: refreshHealth } = useLiveHealth(8000);
  const sandboxUnavailable = health !== null && health.sandbox_available === false;

  const {
    data: tasks,
    isLoading: tasksLoading,
    isError: tasksIsError,
    error: tasksError,
    refetch: refetchTasks,
    isFetching: tasksFetching,
  } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const eligibleTasks = useMemo(
    () => (tasks || []).filter((t) => t.status !== "rejected"),
    [tasks],
  );

  const selectedTaskId = taskId || eligibleTasks[0]?.id || "";
  const selectedTask = eligibleTasks.find((t) => t.id === selectedTaskId) || null;

  const valsInterval = useVisibleRefetchInterval(6000, Boolean(selectedTaskId));

  const {
    data: validations,
    isLoading: valsLoading,
    isError: valsIsError,
    error: valsError,
    refetch: refetchVals,
    isFetching: valsFetching,
  } = useQuery({
    queryKey: ["validations", selectedTaskId],
    queryFn: () => apiFetch<ValidationRun[]>(`/tasks/${selectedTaskId}/validations`),
    enabled: Boolean(selectedTaskId),
    refetchInterval: valsInterval,
  });

  const activeRun = useMemo(
    () =>
      (validations || []).find((v) => v.id === selectedValidationId) ||
      (validations || [])[0] ||
      null,
    [validations, selectedValidationId],
  );

  const {
    data: rawLog,
    isLoading: logLoading,
    isError: logIsError,
    error: logError,
    refetch: refetchLog,
    isFetching: logFetching,
  } = useQuery({
    queryKey: ["validation-log", activeRun?.id],
    queryFn: () => apiFetch<ValidationLog>(`/validations/${activeRun!.id}/log`),
    enabled: Boolean(showRawLog && activeRun?.has_raw_log),
  });

  const runValidationMutation = useMutation({
    mutationFn: () =>
      apiFetch<ValidationRun>(`/tasks/${selectedTaskId}/validate`, {
        method: "POST",
        body: JSON.stringify({
          test_command_override: commandOverride.trim() ? commandOverride.trim() : null,
        }),
      }),
    onSuccess: (created) => {
      setValError(null);
      setSelectedValidationId(created.id);
      queryClient.invalidateQueries({ queryKey: ["validations", selectedTaskId] });
      queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success("Validation completed", `Overall verdict: ${created.overall_state}`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Validation run failed to start");
      setValError(msg);
      toast.error("Validation run failed", msg);
    },
  });

  const runMutationTesting = useMutation({
    mutationFn: (validationId: string) =>
      apiFetch<ValidationRun>(`/validations/${validationId}/mutate`, {
        method: "POST",
      }),
    onSuccess: (updated) => {
      setValError(null);
      queryClient.invalidateQueries({ queryKey: ["validations", selectedTaskId] });
      toast.success("Mutation testing finished", `Status: ${updated.overall_state}`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Mutation testing failed");
      setValError(msg);
      toast.error("Mutation testing failed", msg);
    },
  });

  const stageDurationData = useMemo(() => {
    if (!activeRun) return [];
    const entries = [
      { stage: "Baseline", result: activeRun.baseline_results },
      { stage: "Feature", result: activeRun.feature_results },
      { stage: "Regression", result: activeRun.regression_results },
    ];
    return entries
      .filter((e) => typeof e.result?.duration_seconds === "number")
      .map((e) => ({
        stage: e.stage,
        duration: Number((e.result.duration_seconds ?? 0).toFixed(2)),
        exitCode: e.result.exit_code ?? "N/A",
      }));
  }, [activeRun]);

  const hasMutationScore =
    Boolean(activeRun?.mutation_results) &&
    typeof activeRun?.mutation_results?.score === "number";

  const taskOptions = eligibleTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 44),
    hint: shortSha(t.starting_commit_sha),
  }));

  const [searchParams] = useSearchParams();
  const { activeRepoId } = usePreferences();
  const repoQuery = searchParams.get("repo") || activeRepoId;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Validation"
        description="Execute baseline, feature, and regression test suites inside an isolated Docker sandbox (non-root, network disabled)."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-72">
              <Select
                aria-label="Select task"
                value={selectedTaskId}
                onChange={(val) => {
                  setSelectedValidationId(null);
                  setShowRawLog(false);
                  navigate(
                    repoQuery
                      ? `/app/validations/${val}?repo=${encodeURIComponent(repoQuery)}`
                      : `/app/validations/${val}`,
                  );
                }}
                options={taskOptions}
                disabled={tasksLoading || eligibleTasks.length === 0}
                placeholder="No tasks available"
              />
            </div>

            {canMutate && selectedTask ? (
              <>
                <div className="w-52">
                  <Input
                    aria-label="Test command override"
                    type="text"
                    value={commandOverride}
                    onChange={(e) => setCommandOverride(e.target.value)}
                    placeholder="Test cmd override (e.g. pytest)"
                    className="font-mono"
                  />
                </div>
                <Button
                  onClick={() => runValidationMutation.mutate()}
                  disabled={runValidationMutation.isPending || sandboxUnavailable}
                  title={
                    sandboxUnavailable
                      ? "Container sandbox is unavailable on the server"
                      : undefined
                  }
                >
                  <Play className="h-4 w-4" strokeWidth={1.5} />
                  <span>
                    {runValidationMutation.isPending ? "Validating..." : "Run Sandbox Validation"}
                  </span>
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {sandboxUnavailable ? (
        <div
          role="status"
          className="rounded-[10px] border border-warning/45 bg-warning-soft/50 p-4 text-[13.5px] leading-5 text-ink-primary"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.75} />
              <div className="space-y-1">
                <div className="font-semibold">
                  Sandbox validation unavailable (container runtime offline)
                </div>
                <p className="text-[13px] text-ink-secondary">
                  TaskForge refuses to execute untrusted patches directly on the host machine, so
                  sandbox validation is disabled until the container daemon is running.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSandboxFixOpen((p) => !p)}
                aria-expanded={sandboxFixOpen}
              >
                {sandboxFixOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                <span>How to fix</span>
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={refreshHealth}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Recheck</span>
              </Button>
            </div>
          </div>
          {sandboxFixOpen ? (
            <ol className="mt-3 list-decimal space-y-1 border-t border-border pt-3 pl-5 text-[13px] text-ink-primary">
              <li>Start Docker Desktop or the Docker daemon on the machine running the backend.</li>
              <li>Ensure the backend service user has access to the container socket.</li>
              <li>Click Recheck above — validation unlocks automatically once online.</li>
            </ol>
          ) : null}
        </div>
      ) : null}

      {valError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
          <span>{valError}</span>
        </div>
      ) : null}

      {tasksLoading || (selectedTaskId && valsLoading) ? (
        <Skeleton className="h-72 w-full" />
      ) : tasksIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load tasks"
            message={humanizeApiError(tasksError, "Failed to load tasks")}
            onRetry={() => refetchTasks()}
            retrying={tasksFetching}
          />
        </Card>
      ) : !selectedTask ? (
        <Card className="p-6">
          <EmptyState
            icon={<FlaskConical className="h-5 w-5" strokeWidth={1.5} />}
            title="No tasks available yet"
            description="Create a task and reference implementation before running sandbox validation."
          />
        </Card>
      ) : valsIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load validation runs"
            message={humanizeApiError(valsError, "Failed to load validation runs")}
            onRetry={() => refetchVals()}
            retrying={valsFetching}
          />
        </Card>
      ) : !validations || validations.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Terminal className="h-5 w-5" strokeWidth={1.5} />}
            title="No validation runs recorded yet"
            description={`Trigger Sandbox Validation for "${selectedTask.title}" to collect baseline, feature, and regression evidence.`}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {validations.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => {
                  setSelectedValidationId(run.id);
                  setShowRawLog(false);
                }}
                className={`flex items-center gap-2 rounded-[8px] border px-3 py-2 font-mono text-[12px] transition-colors duration-150 ${
                  activeRun?.id === run.id
                    ? "border-ember bg-surface-3 text-ink-primary"
                    : "border-border bg-surface-1 text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <Timestamp value={run.created_at} />
                <StatusChip status={run.overall_state} />
              </button>
            ))}
          </div>

          {activeRun ? (
            <>
              <Card>
                <CardHeader
                  title="Validation Verdict & Evidence"
                  description={`Run ID ${activeRun.id} | Task status: ${selectedTask.status}`}
                  action={<StatusChip status={activeRun.overall_state} />}
                />
                <div className="space-y-4 p-5">
                  <div
                    className={`grid grid-cols-1 gap-4 sm:grid-cols-3 ${
                      hasMutationScore ? "lg:grid-cols-4" : ""
                    }`}
                  >
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="text-[12px] text-ink-secondary">Overall State</span>
                      <div className="mt-1 font-mono text-[16px] font-semibold text-ink-primary">
                        {activeRun.overall_state}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
                        <Clock className="h-3.5 w-3.5" strokeWidth={1.5} /> Duration
                      </span>
                      <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                        {activeRun.duration_seconds !== null
                          ? `${activeRun.duration_seconds.toFixed(2)}s`
                          : "N/A"}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="text-[12px] text-ink-secondary">Final Exit Code</span>
                      <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                        {activeRun.exit_code !== null ? activeRun.exit_code : "N/A"}
                      </div>
                    </div>

                    {hasMutationScore ? (
                      <div className="rounded-[8px] border border-verified/35 bg-verified-soft p-3.5">
                        <span className="text-[12px] text-ink-secondary">Mutation Score</span>
                        <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-verified">
                          {activeRun.mutation_results!.score!.toFixed(1)}% (
                          {activeRun.mutation_results!.killed}/{activeRun.mutation_results!.total})
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {canMutate && activeRun.overall_state === "PASSED" && !hasMutationScore ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-border bg-surface-2 px-4 py-3">
                      <span className="text-[13px] text-ink-secondary">
                        Optional verification: evaluate feature test effectiveness via mutation
                        testing.
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => runMutationTesting.mutate(activeRun.id)}
                        disabled={runMutationTesting.isPending}
                      >
                        {runMutationTesting.isPending
                          ? "Running mutants..."
                          : "Run mutation tests"}
                      </Button>
                    </div>
                  ) : null}

                  {stageDurationData.length > 0 ? (
                    <div className="rounded-[8px] border border-border bg-canvas p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <span className="font-mono text-[12px] uppercase tracking-wider text-ink-tertiary">
                          Stage Execution Duration (seconds)
                        </span>
                      </div>
                      <div className="h-44">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={stageDurationData}>
                            <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                            <XAxis dataKey="stage" stroke={palette.axisStroke} fontSize={12} />
                            <YAxis stroke={palette.axisStroke} fontSize={12} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: palette.tooltipBg,
                                borderColor: palette.tooltipBorder,
                                color: palette.tooltipText,
                                borderRadius: "8px",
                                fontSize: "12.5px",
                              }}
                            />
                            <Bar dataKey="duration" fill={palette.verified} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  ) : null}

                  {activeRun.error_summary ? (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-warning/40 bg-warning-soft p-3 text-[13px] text-ink-primary">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.5} />
                      <span>{activeRun.error_summary}</span>
                    </div>
                  ) : null}

                  {activeRun.has_raw_log ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="text-[13px] text-ink-secondary">
                        Execution transcript persisted for auditability.
                      </span>
                      <div className="flex items-center gap-2">
                        {showRawLog && rawLog?.content ? (
                          <CopyButton value={rawLog.content} label="Copy Log" />
                        ) : null}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setShowRawLog((prev) => !prev)}
                        >
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>{showRawLog ? "Hide Raw Log" : "View Raw Execution Log"}</span>
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {showRawLog ? (
                    logLoading ? (
                      <Skeleton className="h-48 w-full" />
                    ) : logIsError ? (
                      <ErrorState
                        title="Unable to load execution log"
                        message={humanizeApiError(logError, "Failed to load raw log")}
                        onRetry={() => refetchLog()}
                        retrying={logFetching}
                      />
                    ) : (
                      <pre className="max-h-96 overflow-auto rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary">
                        {rawLog?.content || "Empty log"}
                      </pre>
                    )
                  ) : null}
                </div>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <StageResultCard title="Baseline Suite" stage={activeRun.baseline_results} />
                <StageResultCard title="Feature Tests" stage={activeRun.feature_results} />
                <StageResultCard title="Regression Suite" stage={activeRun.regression_results} />
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
