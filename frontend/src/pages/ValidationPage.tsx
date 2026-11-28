import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Play,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { apiFetch, ApiError } from "../lib/api";
import type { TaskRecord, ValidationLog, ValidationRun, ValidationStageResult } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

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
        action={<Badge tone={statusTone(status)}>{status}</Badge>}
      />
      <div className="space-y-3 p-4 text-xs">
        {!stage || Object.keys(stage).length === 0 ? (
          <p className="text-slate-400">This stage did not execute.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
              <div className="rounded border border-slate-800 bg-canvas p-2">
                <span className="block text-slate-500">Exit Code</span>
                <span className="text-slate-100">
                  {stage.exit_code !== undefined && stage.exit_code !== null ? stage.exit_code : "N/A"}
                </span>
              </div>
              <div className="rounded border border-slate-800 bg-canvas p-2">
                <span className="block text-slate-500">Duration</span>
                <span className="text-slate-100">
                  {typeof stage.duration_seconds === "number" ? `${stage.duration_seconds.toFixed(2)}s` : "N/A"}
                </span>
              </div>
              <div className="rounded border border-slate-800 bg-canvas p-2">
                <span className="block text-slate-500">Counts</span>
                <span className="text-slate-100">
                  {stage.counts
                    ? `${stage.counts.passed ?? 0}p / ${stage.counts.failed ?? 0}f / ${stage.counts.skipped ?? 0}s`
                    : "N/A"}
                </span>
              </div>
            </div>

            {typeof stage.fail_to_pass_verified === "boolean" ? (
              <div className="flex items-center gap-2 rounded border border-slate-800 bg-canvas px-3 py-2">
                {stage.fail_to_pass_verified ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span className="text-slate-200">
                  {stage.fail_to_pass_verified
                    ? `Fail-to-pass verified (pre-impl exit ${stage.pre_impl_exit_code})`
                    : `Pre-implementation check exit: ${stage.pre_impl_exit_code ?? "N/A"}`}
                </span>
              </div>
            ) : null}

            {stage.blocked_reason ? (
              <p className="text-amber-300">{stage.blocked_reason}</p>
            ) : null}

            {stage.output_excerpt ? (
              <pre className="max-h-40 overflow-auto rounded border border-slate-800 bg-canvas p-2.5 font-mono text-[11px] text-slate-300">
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
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [commandOverride, setCommandOverride] = useState("");
  const [selectedValidationId, setSelectedValidationId] = useState<string | null>(null);
  const [showRawLog, setShowRawLog] = useState(false);
  const [valError, setValError] = useState<string | null>(null);

  const { data: tasks, isLoading: tasksLoading } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const eligibleTasks = useMemo(
    () => (tasks || []).filter((t) => t.status !== "rejected"),
    [tasks]
  );

  const selectedTaskId = taskId || eligibleTasks[0]?.id || "";
  const selectedTask = eligibleTasks.find((t) => t.id === selectedTaskId) || null;

  const { data: validations, isLoading: valsLoading } = useQuery({
    queryKey: ["validations", selectedTaskId],
    queryFn: () => apiFetch<ValidationRun[]>(`/tasks/${selectedTaskId}/validations`),
    enabled: Boolean(selectedTaskId),
  });

  const activeRun = useMemo(
    () =>
      (validations || []).find((v) => v.id === selectedValidationId) ||
      (validations || [])[0] ||
      null,
    [validations, selectedValidationId]
  );

  const { data: rawLog, isLoading: logLoading } = useQuery({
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
    },
    onError: (err) => {
      setValError(err instanceof ApiError ? err.message : "Validation run failed to start");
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
    },
    onError: (err) => {
      setValError(err instanceof ApiError ? err.message : "Mutation testing failed");
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Testing and Validation Center
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Execute baseline, feature, and regression test suites inside an isolated Docker sandbox (non-root, network disabled).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select task"
            value={selectedTaskId}
            onChange={(e) => {
              setSelectedValidationId(null);
              setShowRawLog(false);
              navigate(`/app/validations/${e.target.value}`);
            }}
            disabled={tasksLoading || eligibleTasks.length === 0}
            className="max-w-xs rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {eligibleTasks.length === 0 ? (
              <option value="">No tasks available</option>
            ) : (
              eligibleTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title.slice(0, 44)} ({shortSha(t.starting_commit_sha)})
                </option>
              ))
            )}
          </select>

          {canMutate && selectedTask ? (
            <>
              <input
                type="text"
                value={commandOverride}
                onChange={(e) => setCommandOverride(e.target.value)}
                placeholder="Test cmd override (e.g. pytest)"
                className="w-48 rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
              />
              <Button
                onClick={() => runValidationMutation.mutate()}
                disabled={runValidationMutation.isPending}
              >
                <Play className="h-4 w-4" />
                <span>{runValidationMutation.isPending ? "Validating..." : "Run Sandbox Validation"}</span>
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {valError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{valError}</span>
        </div>
      ) : null}

      {tasksLoading || (selectedTaskId && valsLoading) ? (
        <Skeleton className="h-72 w-full" />
      ) : !selectedTask ? (
        <Card className="p-6">
          <EmptyState
            icon={<FlaskConical className="h-5 w-5" />}
            title="No tasks available yet"
            description="Create a task and reference implementation before running sandbox validation."
          />
        </Card>
      ) : !validations || validations.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Terminal className="h-5 w-5" />}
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
                className={`flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                  activeRun?.id === run.id
                    ? "border-accent bg-elevated text-slate-100"
                    : "border-border bg-surface text-slate-400 hover:text-slate-200"
                }`}
              >
                <span>{formatTimestamp(run.created_at)}</span>
                <Badge tone={statusTone(run.overall_state)}>{run.overall_state}</Badge>
              </button>
            ))}
          </div>

          {activeRun ? (
            <>
              <Card>
                <CardHeader
                  title="Validation Verdict & Evidence"
                  description={`Run ID ${activeRun.id} | Task status: ${selectedTask.status}`}
                  action={<Badge tone={statusTone(activeRun.overall_state)}>{activeRun.overall_state}</Badge>}
                />
                <div className="space-y-4 p-4">
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <div className="rounded border border-slate-800 bg-canvas p-3">
                      <span className="text-[11px] text-slate-400">Overall State</span>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                        {activeRun.overall_state}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-canvas p-3">
                      <span className="flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock className="h-3 w-3" /> Duration
                      </span>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                        {activeRun.duration_seconds !== null ? `${activeRun.duration_seconds.toFixed(2)}s` : "N/A"}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-canvas p-3">
                      <span className="text-[11px] text-slate-400">Final Exit Code</span>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                        {activeRun.exit_code !== null ? activeRun.exit_code : "N/A"}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-canvas p-3">
                      <span className="text-[11px] text-slate-400">Mutation Score</span>
                      <div className="mt-1 font-mono text-sm font-semibold text-slate-300">
                        {activeRun.mutation_results && typeof activeRun.mutation_results.score === "number"
                          ? `${activeRun.mutation_results.score.toFixed(1)}% (${activeRun.mutation_results.killed}/${activeRun.mutation_results.total})`
                          : "Not run"}
                      </div>
                      {canMutate && activeRun.overall_state === "PASSED" && !activeRun.mutation_results ? (
                        <button
                          type="button"
                          onClick={() => runMutationTesting.mutate(activeRun.id)}
                          disabled={runMutationTesting.isPending}
                          className="mt-1.5 text-[11px] text-accent hover:underline disabled:opacity-50"
                        >
                          {runMutationTesting.isPending ? "Running mutants..." : "Run mutation tests"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {activeRun.error_summary ? (
                    <div className="flex items-start gap-2 rounded-md border border-amber-800/70 bg-amber-950/40 p-3 text-xs text-amber-200">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <span>{activeRun.error_summary}</span>
                    </div>
                  ) : null}

                  {activeRun.has_raw_log ? (
                    <div className="flex items-center justify-between border-t border-border pt-3">
                      <span className="text-xs text-slate-400">
                        Execution transcript persisted for auditability.
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowRawLog((prev) => !prev)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{showRawLog ? "Hide Raw Log" : "View Raw Execution Log"}</span>
                      </Button>
                    </div>
                  ) : null}

                  {showRawLog ? (
                    logLoading ? (
                      <Skeleton className="h-48 w-full" />
                    ) : (
                      <pre className="max-h-96 overflow-auto rounded-md border border-slate-800 bg-canvas p-4 font-mono text-xs text-slate-200">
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
