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
  XCircle,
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
  HarborTrialOutcome,
  TaskRecord,
  ValidationLog,
  ValidationRun,
  ValidationStageResult,
} from "../types/api";
import {
  Badge,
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
import {
  REWARD_FORMULA_SUMMARY,
  buildHarborCliCommand,
  formatHarborReward,
} from "../lib/track1";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

function HarborPassCard({
  label,
  agent,
  expectedReward,
  actualReward,
  retryReward,
  commandString,
  outcome,
  fallbackResult,
}: {
  label: string;
  agent: "nop" | "oracle";
  expectedReward: number;
  actualReward: number | null | undefined;
  retryReward?: number | null | undefined;
  commandString: string;
  outcome: HarborTrialOutcome | null | undefined;
  fallbackResult?: ValidationStageResult;
}) {
  const isCrash =
    outcome?.environment_crash === true || actualReward === null || actualReward === undefined;
  const matched =
    !isCrash && Math.abs((actualReward as number) - expectedReward) < 1e-6;

  return (
    <Card>
      <CardHeader
        title={label}
        description={`Agent: ${agent} | Expected reward: ${expectedReward.toFixed(1)}`}
        action={
          isCrash ? (
            <Badge tone="danger">Environment crash</Badge>
          ) : matched ? (
            <Badge tone="success">Matched ({formatHarborReward(actualReward)})</Badge>
          ) : (
            <Badge tone="danger">Mismatch ({formatHarborReward(actualReward)})</Badge>
          )
        }
      />
      <div className="space-y-3.5 p-4 text-[13.5px]">
        {/* Exact Harbor Command Copy Box */}
        <div className="rounded-[6px] border border-border bg-canvas p-2.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink-tertiary">
              Exact Harbor Command
            </span>
            <CopyButton value={commandString} label="Copy Command" />
          </div>
          <code className="block break-all font-mono text-[11.5px] text-ink-primary">
            {commandString}
          </code>
        </div>

        {/* Reward, Duration, Exit Code Metrics */}
        <div className="grid grid-cols-2 gap-2.5 font-mono text-[12px] sm:grid-cols-4">
          <div className="rounded-[6px] border border-border bg-surface-2/60 p-2.5">
            <span className="block text-[10.5px] uppercase text-ink-tertiary">Expected</span>
            <span className="mt-0.5 block font-semibold text-ink-primary">
              {expectedReward.toFixed(1)}
            </span>
          </div>
          <div className="rounded-[6px] border border-border bg-surface-2/60 p-2.5">
            <span className="block text-[10.5px] uppercase text-ink-tertiary">Actual</span>
            <span
              className={`mt-0.5 block font-semibold ${
                isCrash ? "text-danger" : matched ? "text-verified" : "text-danger"
              }`}
            >
              {isCrash ? "null (crash)" : formatHarborReward(actualReward)}
            </span>
          </div>
          <div className="rounded-[6px] border border-border bg-surface-2/60 p-2.5">
            <span className="block text-[10.5px] uppercase text-ink-tertiary">Exit Code</span>
            <span className="mt-0.5 block font-semibold text-ink-primary">
              {outcome?.exit_code ?? fallbackResult?.exit_code ?? "N/A"}
            </span>
          </div>
          <div className="rounded-[6px] border border-border bg-surface-2/60 p-2.5">
            <span className="block text-[10.5px] uppercase text-ink-tertiary">Duration</span>
            <span className="mt-0.5 block font-semibold text-ink-primary">
              {typeof outcome?.duration_seconds === "number"
                ? `${outcome.duration_seconds.toFixed(2)}s`
                : typeof fallbackResult?.duration_seconds === "number"
                  ? `${fallbackResult.duration_seconds.toFixed(2)}s`
                  : "N/A"}
            </span>
          </div>
        </div>

        {agent === "oracle" && retryReward !== undefined ? (
          <div className="flex items-center justify-between rounded-[6px] border border-border bg-surface-2/40 px-3 py-2 font-mono text-[12px]">
            <span className="text-ink-secondary">Oracle second pass (flakiness verification)</span>
            <span className="font-semibold text-ink-primary">
              {retryReward === null ? "null" : formatHarborReward(retryReward)}
            </span>
          </div>
        ) : null}

        {outcome?.exception_type || outcome?.exception_message ? (
          <div className="rounded-[6px] border border-danger/40 bg-danger-soft p-2.5 text-[12.5px] text-ink-primary">
            <span className="font-mono font-semibold">{outcome.exception_type || "Crash"}: </span>
            <span>{outcome.exception_message || "Harbor trial terminated without verifier reward."}</span>
          </div>
        ) : null}

        {/* Per-Test Results (honest notice if not returned by Harbor summary) */}
        <div className="rounded-[6px] border border-border bg-surface-2/35 p-2.5">
          <div className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-ink-tertiary">
            Per-Test Results
          </div>
          {outcome?.per_test_results && outcome.per_test_results.length > 0 ? (
            <ul className="max-h-36 space-y-1 overflow-y-auto font-mono text-[11.5px]">
              {outcome.per_test_results.map((t) => (
                <li key={t.name} className="flex items-center justify-between gap-2">
                  <span className="truncate text-ink-primary">{t.name}</span>
                  <Badge tone={t.status === "passed" ? "success" : "danger"}>{t.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-ink-tertiary">
              Not available per individual test in current Harbor run summary; check Raw Execution Log below for pytest/vitest/ctest lines.
            </p>
          )}
        </div>

        {outcome?.log_excerpt || fallbackResult?.output_excerpt ? (
          <pre className="max-h-40 overflow-auto rounded-[6px] border border-border bg-canvas p-2.5 font-mono text-[11.5px] leading-[18px] text-ink-secondary">
            {outcome?.log_excerpt || fallbackResult?.output_excerpt}
          </pre>
        ) : null}
      </div>
    </Card>
  );
}

export function ValidationPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const palette = useChartPalette();
  const { user } = useAuth();
  const { activeRepoId } = usePreferences();
  const repoQuery = searchParams.get("repo") || activeRepoId;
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

  const selectedTaskId = taskId || searchParams.get("task") || eligibleTasks[0]?.id || "";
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

  const runHarborMutation = useMutation({
    mutationFn: () =>
      apiFetch<ValidationRun>(`/tasks/${selectedTaskId}/validate-harbor`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (created) => {
      setValError(null);
      setSelectedValidationId(created.id);
      queryClient.invalidateQueries({ queryKey: ["validations", selectedTaskId] });
      queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
      queryClient.invalidateQueries({ queryKey: ["task-sets"] });
      toast.success("Harbor validation finished", `State: ${created.overall_state}`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Harbor validation failed to start");
      setValError(msg);
      toast.error("Harbor validation failed", msg);
    },
  });

  const runSandboxMutation = useMutation({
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
      toast.success("Sandbox check finished", `Verdict: ${created.overall_state}`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Sandbox validation failed");
      setValError(msg);
      toast.error("Sandbox validation failed", msg);
    },
  });

  const runMutationTesting = useMutation({
    mutationFn: (validationId: string) =>
      apiFetch<ValidationRun>(`/validations/${validationId}/mutate`, {
        method: "POST",
      }),
    onSuccess: () => {
      setValError(null);
      queryClient.invalidateQueries({ queryKey: ["validations", selectedTaskId] });
      toast.success("Mutation testing finished");
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Mutation testing failed");
      setValError(msg);
      toast.error("Mutation testing failed", msg);
    },
  });

  const stageDurationData = useMemo(() => {
    if (!activeRun) return [];
    const entries: Array<{ stage: string; duration: number | undefined }> = [
      { stage: "Harbor nop", duration: activeRun.nop_job_result?.duration_seconds },
      { stage: "Harbor oracle #1", duration: activeRun.oracle_job_result?.attempt_1?.duration_seconds },
      { stage: "Harbor oracle #2", duration: activeRun.oracle_job_result?.attempt_2?.duration_seconds },
      { stage: "Baseline", duration: activeRun.baseline_results?.duration_seconds },
      { stage: "Feature", duration: activeRun.feature_results?.duration_seconds },
      { stage: "Regression", duration: activeRun.regression_results?.duration_seconds },
    ];
    return entries
      .filter((e) => typeof e.duration === "number")
      .map((e) => ({
        stage: e.stage,
        duration: Number((e.duration ?? 0).toFixed(2)),
      }));
  }, [activeRun]);

  const mutationRan = Boolean(activeRun?.mutation_results && activeRun.mutation_results.ran);

  // Strict Track 1 validation rule: VALIDATED only when nop === 0.0 and oracle === 1.0 without crash or flakiness
  const strictHarborValidated = Boolean(
    activeRun &&
      !activeRun.environment_crash &&
      activeRun.overall_state !== "ENVIRONMENT_CRASH" &&
      activeRun.harbor_nop_reward === 0.0 &&
      activeRun.harbor_oracle_reward === 1.0 &&
      activeRun.is_flaky !== true,
  );

  const isEnvironmentCrash = Boolean(
    activeRun &&
      (activeRun.environment_crash ||
        activeRun.overall_state === "ENVIRONMENT_CRASH" ||
        ((activeRun.nop_job_result || activeRun.oracle_job_result) &&
          (activeRun.harbor_nop_reward === null || activeRun.harbor_oracle_reward === null))),
  );

  const taskSlug = selectedTask
    ? `${selectedTask.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42)}-${selectedTask.id.slice(0, 8)}`
    : "<task_dir>";

  const nopCommand = activeRun?.nop_job_result?.command?.length
    ? activeRun.nop_job_result.command.join(" ")
    : buildHarborCliCommand(taskSlug, "nop");

  const oracleCommand = activeRun?.oracle_job_result?.attempt_1?.command?.length
    ? activeRun.oracle_job_result.attempt_1.command.join(" ")
    : buildHarborCliCommand(taskSlug, "oracle");

  const taskOptions = eligibleTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 44),
    hint: shortSha(t.starting_commit_sha),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Harbor Validation Center"
        description="Execute dual Harbor 0.25.x validation runs (nop baseline expected 0.0, oracle reference expected 1.0) plus Docker mutation checks."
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
                      ? `/app/validations/${val}?repo=${encodeURIComponent(repoQuery)}&task=${encodeURIComponent(val)}`
                      : `/app/validations/${val}?task=${encodeURIComponent(val)}`,
                  );
                }}
                options={taskOptions}
                disabled={tasksLoading || eligibleTasks.length === 0}
                placeholder="No tasks available"
              />
            </div>

            {canMutate && selectedTask ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  loading={runHarborMutation.isPending}
                  disabled={runHarborMutation.isPending || sandboxUnavailable}
                  title={sandboxUnavailable ? "Docker is not available" : undefined}
                  onClick={() => runHarborMutation.mutate()}
                >
                  <Play className="h-4 w-4" strokeWidth={1.5} />
                  <span>Run Harbor Validation</span>
                </Button>

                <div className="w-40">
                  <Input
                    value={commandOverride}
                    onChange={(e) => setCommandOverride(e.target.value)}
                    placeholder="Command override"
                    className="font-mono text-[12px]"
                    disabled={sandboxUnavailable}
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={runSandboxMutation.isPending}
                  disabled={runSandboxMutation.isPending || sandboxUnavailable}
                  title={sandboxUnavailable ? "Docker is not available" : undefined}
                  onClick={() => runSandboxMutation.mutate()}
                >
                  <span>Sandbox Check</span>
                </Button>
              </div>
            ) : null}
          </div>
        }
      />

      {/* Reward Formula Explainer */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ember-text">
              Track 1 Reward Rule:
            </span>{" "}
            <span className="text-ink-secondary">{REWARD_FORMULA_SUMMARY}</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11.5px]">
            <Badge tone="neutral">nop = 0.0</Badge>
            <Badge tone="success">oracle = 1.0</Badge>
            <Badge tone="danger">null = Environment crash</Badge>
          </div>
        </div>
      </Card>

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
                  Docker is not available - Harbor and sandbox runs are disabled
                </div>
                <p className="text-[13px] text-ink-secondary">
                  TaskForge refuses to execute untrusted patches directly on the host machine. Start Docker on the backend host to enable Harbor nop, oracle, and mutation runs.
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
                {sandboxFixOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <span>How to fix</span>
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => refreshHealth(true)}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Recheck</span>
              </Button>
            </div>
          </div>
          {sandboxFixOpen ? (
            <ol className="mt-3 list-decimal space-y-1 border-t border-border pt-3 pl-5 text-[13px] text-ink-primary">
              <li>Start Docker Desktop or the Docker daemon on the machine running the backend.</li>
              <li>Ensure the backend process can access the container socket.</li>
              <li>Click Recheck above to unlock Harbor validation automatically.</li>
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
            description="Generate a task set and reference solution before running Harbor validation."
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
            title="No Harbor or sandbox validation runs yet"
            description={`Trigger Harbor Validation for "${selectedTask.title}" to execute baseline (nop) and reference (oracle) trials.`}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Validation Run Selector Pills replaced with rectangular tabs */}
          <div className="flex flex-wrap gap-2">
            {validations.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => {
                  setSelectedValidationId(run.id);
                  setShowRawLog(false);
                }}
                className={`flex items-center gap-2 rounded-[8px] border px-3 py-2 font-mono text-[12px] transition-colors ${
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
              {/* Summary Header Card */}
              <Card>
                <CardHeader
                  title="Validation Verdict & Flakiness"
                  description={`Run ID ${activeRun.id} | Commit ${shortSha(selectedTask.starting_commit_sha)}`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      {strictHarborValidated ? (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>VALIDATED</span>
                        </Badge>
                      ) : isEnvironmentCrash ? (
                        <Badge tone="danger">
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Environment crash</span>
                        </Badge>
                      ) : (
                        <StatusChip status={activeRun.overall_state} />
                      )}
                      {activeRun.is_flaky !== null && activeRun.is_flaky !== undefined ? (
                        <Badge tone={activeRun.is_flaky ? "danger" : "success"}>
                          {activeRun.is_flaky ? "Flaky across oracle runs" : "Deterministic oracle"}
                        </Badge>
                      ) : null}
                    </div>
                  }
                />
                <div className="space-y-4 p-5">
                  {isEnvironmentCrash ? (
                    <div
                      role="alert"
                      className="rounded-[8px] border border-danger/45 bg-danger-soft p-3.5 text-[13px] text-ink-primary"
                    >
                      <div className="font-semibold">Environment crash (null Harbor reward)</div>
                      <p className="mt-1 text-ink-secondary">
                        Harbor did not receive a finite reward file from the verifier container (for example, container build failure, timeout, or missing reward output). Inspect trial exceptions and raw logs below.
                      </p>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="text-[12px] text-ink-secondary">Harbor nop Reward</span>
                      <div className="mt-1 font-mono text-[16px] font-semibold text-ink-primary">
                        {activeRun.harbor_nop_reward !== undefined
                          ? formatHarborReward(activeRun.harbor_nop_reward)
                          : "Not run"}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="text-[12px] text-ink-secondary">Harbor oracle Reward</span>
                      <div className="mt-1 font-mono text-[16px] font-semibold text-ink-primary">
                        {activeRun.harbor_oracle_reward !== undefined
                          ? formatHarborReward(activeRun.harbor_oracle_reward)
                          : "Not run"}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
                        <Clock className="h-3.5 w-3.5" /> Duration
                      </span>
                      <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                        {activeRun.duration_seconds !== null
                          ? `${activeRun.duration_seconds.toFixed(2)}s`
                          : "N/A"}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-border bg-canvas p-3.5">
                      <span className="text-[12px] text-ink-secondary">Exit Code</span>
                      <div className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                        {activeRun.exit_code !== null ? activeRun.exit_code : "N/A"}
                      </div>
                    </div>
                  </div>

                  {/* Side-by-Side Harbor Passes */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <HarborPassCard
                      label="Pass 1: Baseline (nop)"
                      agent="nop"
                      expectedReward={0.0}
                      actualReward={activeRun.harbor_nop_reward}
                      commandString={nopCommand}
                      outcome={activeRun.nop_job_result}
                      fallbackResult={activeRun.baseline_results}
                    />
                    <HarborPassCard
                      label="Pass 2: Reference (oracle)"
                      agent="oracle"
                      expectedReward={1.0}
                      actualReward={activeRun.harbor_oracle_reward}
                      retryReward={activeRun.harbor_oracle_retry_reward}
                      commandString={oracleCommand}
                      outcome={activeRun.oracle_job_result?.attempt_1}
                      fallbackResult={activeRun.feature_results}
                    />
                  </div>

                  {/* Mutation Testing Panel (shown with metrics ONLY if mutation_results.ran) */}
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-[14px] font-semibold text-ink-primary">
                          Docker Mutation Testing
                        </h4>
                        <p className="text-[12.5px] text-ink-secondary">
                          {mutationRan
                            ? "Real AST/operator mutants executed against feature tests inside Docker."
                            : "Mutation metrics appear here only after Docker mutation testing runs on a validated task."}
                        </p>
                      </div>
                      {canMutate && activeRun.overall_state === "PASSED" && !mutationRan ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={sandboxUnavailable || runMutationTesting.isPending}
                          title={sandboxUnavailable ? "Docker is not available" : undefined}
                          onClick={() => runMutationTesting.mutate(activeRun.id)}
                        >
                          {runMutationTesting.isPending ? "Running mutants..." : "Run mutation tests"}
                        </Button>
                      ) : null}
                    </div>

                    {mutationRan && activeRun.mutation_results ? (
                      <div className="mt-3 grid grid-cols-2 gap-3 font-mono text-[12.5px] sm:grid-cols-4">
                        <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                          <span className="block text-[10.5px] uppercase text-ink-tertiary">Mutants</span>
                          <span className="mt-0.5 block font-semibold text-ink-primary">
                            {activeRun.mutation_results.mutants_tested ?? activeRun.mutation_results.total ?? 0}
                          </span>
                        </div>
                        <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                          <span className="block text-[10.5px] uppercase text-ink-tertiary">Killed</span>
                          <span className="mt-0.5 block font-semibold text-verified">
                            {activeRun.mutation_results.killed ?? 0}
                          </span>
                        </div>
                        <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                          <span className="block text-[10.5px] uppercase text-ink-tertiary">Survived</span>
                          <span className="mt-0.5 block font-semibold text-warning">
                            {activeRun.mutation_results.survived ?? 0}
                          </span>
                        </div>
                        <div className="rounded-[6px] border border-border bg-canvas p-2.5">
                          <span className="block text-[10.5px] uppercase text-ink-tertiary">Kill Rate</span>
                          <span className="mt-0.5 block font-semibold text-ink-primary">
                            {typeof activeRun.mutation_results.kill_rate === "number"
                              ? `${(activeRun.mutation_results.kill_rate * 100).toFixed(1)}%`
                              : typeof activeRun.mutation_results.score === "number"
                                ? `${activeRun.mutation_results.score.toFixed(1)}%`
                                : "N/A"}
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {stageDurationData.length > 0 ? (
                    <div className="rounded-[8px] border border-border bg-canvas p-4">
                      <div className="mb-3 font-mono text-[12px] uppercase tracking-wider text-ink-tertiary">
                        Trial Execution Duration (seconds)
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
                        Raw Harbor & container log persisted for inspection.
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
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
