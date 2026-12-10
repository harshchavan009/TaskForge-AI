import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileArchive,
  FolderGit2,
  GitBranch,
  Plus,
  RefreshCw,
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
import { useChartPalette } from "../lib/chartTheme";
import { useTickingClock, useVisibleRefetchInterval } from "../lib/live";
import { usePreferences } from "../lib/preferences";
import { shortSha, toEpochMs } from "../lib/utils";
import type {
  DashboardSummary,
  Repository,
  TaskExportRecord,
  TaskRecord,
  TaskSetDeclarations,
  TaskSetRecord,
  ValidationRun,
  WorkflowRun,
} from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusChip,
  Timestamp,
} from "../components/ui";
import {
  type ActivityEvent,
  type ChecklistStep,
  KpiMetricCell,
  LiveActivityFeed,
  PipelineStepper,
} from "../components/overview/OverviewWidgets";
import { StructuredErrorCard } from "../components/workflow/StructuredErrorCard";
import { SystemReadinessPanel } from "../components/system/SystemReadinessPanel";

function isRepoAnalyzed(repo: Repository): boolean {
  const meta = repo.detected_metadata || {};
  return (
    Object.keys(repo.languages || {}).length > 0 ||
    meta.dependencies_count !== undefined ||
    meta.endpoints_count !== undefined ||
    meta.tests_count !== undefined
  );
}

export function OverviewPage() {
  const palette = useChartPalette();
  const queryClient = useQueryClient();
  const { activeRepoId } = usePreferences();
  const nowMs = useTickingClock(5000);
  const refetchInterval = useVisibleRefetchInterval(6000);
  const secondaryInterval = useVisibleRefetchInterval(8000);

  const withRepo = (base: string) =>
    activeRepoId ? `${base}?repo=${encodeURIComponent(activeRepoId)}` : base;

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiFetch<DashboardSummary>("/dashboard/summary"),
    refetchInterval,
  });

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
    refetchInterval: secondaryInterval,
  });

  const { data: tasks } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
    refetchInterval: secondaryInterval,
  });

  const { data: workflows } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => apiFetch<WorkflowRun[]>("/workflows"),
    refetchInterval: secondaryInterval,
  });

  const { data: exportsList } = useQuery({
    queryKey: ["exports-history"],
    queryFn: () => apiFetch<TaskExportRecord[]>("/exports"),
    refetchInterval: secondaryInterval,
  });

  const activeRepo = useMemo(() => {
    const eligibleReady = (repositories || []).filter(
      (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
    );
    return eligibleReady.find((r) => r.id === activeRepoId) || eligibleReady[0] || null;
  }, [repositories, activeRepoId]);

  const { data: taskSets } = useQuery({
    queryKey: ["task-sets", activeRepo?.id],
    queryFn: () =>
      apiFetch<TaskSetRecord[]>(
        activeRepo?.id ? `/task-sets?repository_id=${encodeURIComponent(activeRepo.id)}` : "/task-sets",
      ),
    enabled: Boolean(activeRepo?.id),
    refetchInterval: secondaryInterval,
  });

  const latestTaskSet = taskSets?.[0] || null;

  const { data: declarations } = useQuery({
    queryKey: ["task-set-declarations", latestTaskSet?.id],
    queryFn: () => apiFetch<TaskSetDeclarations>(`/task-sets/${latestTaskSet!.id}/declarations`),
    enabled: Boolean(latestTaskSet?.id),
    refetchInterval: secondaryInterval,
  });

  const { data: evidenceStatus } = useQuery({
    queryKey: ["verified-evidence-status"],
    queryFn: () => apiFetch<{ available: boolean; bundle_name: string | null }>("/track1/evidence-status"),
    enabled: (repositories?.length ?? 0) === 0,
  });

  const loadEvidenceMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ loaded: boolean; repository_id: string | null; tasks_loaded: number; message: string }>(
        "/track1/load-verified-evidence",
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });

  // Fetch validation details for recent validation IDs so nop/oracle/mutation metrics come strictly from API
  const recentValidationIds = useMemo(
    () => (data?.validation_history || []).slice(0, 12).map((v) => v.id),
    [data?.validation_history],
  );

  const { data: detailedValidations } = useQuery({
    queryKey: ["overview-validations", recentValidationIds],
    queryFn: async () =>
      Promise.all(recentValidationIds.map((id) => apiFetch<ValidationRun>(`/validations/${id}`))),
    enabled: recentValidationIds.length > 0,
    refetchInterval: secondaryInterval,
  });

  const validationChartData = useMemo(() => {
    if (!data?.validation_history?.length) return [];
    return [...data.validation_history]
      .reverse()
      .map((item) => ({
        run: item.task_id.slice(0, 6),
        duration: Number((item.duration_seconds ?? 0).toFixed(2)),
        state: item.overall_state,
      }));
  }, [data]);

  const sparklines = useMemo(() => {
    const repoPoints = [...(repositories || [])]
      .sort((a, b) => toEpochMs(a.created_at) - toEpochMs(b.created_at))
      .map((_, idx) => idx + 1);

    const taskPoints = [...(tasks || [])]
      .sort((a, b) => toEpochMs(a.created_at) - toEpochMs(b.created_at))
      .map((_, idx) => idx + 1);

    const validationPoints = [...(data?.validation_history || [])]
      .reverse()
      .map((v) => Math.max(0.1, Number((v.duration_seconds ?? 0).toFixed(2))));

    const workflowPoints = [...(workflows || [])]
      .sort((a, b) => toEpochMs(a.created_at) - toEpochMs(b.created_at))
      .map((wf) => {
        if (!wf.stages?.length) return 0;
        const done = wf.stages.filter((s) => s.status === "completed").length;
        return Math.round((done / wf.stages.length) * 100);
      });

    return { repoPoints, taskPoints, validationPoints, workflowPoints };
  }, [repositories, tasks, data, workflows]);

  const checklistSteps: ChecklistStep[] = useMemo(() => {
    const repoList = repositories || [];
    const taskList = tasks || [];
    const wfList = workflows || [];
    const exportRows = exportsList || [];

    const hasReadyRepo =
      (data?.ready_repositories ?? 0) > 0 || repoList.some((r) => r.status === "ready");
    const hasAnalyzed =
      repoList.some(isRepoAnalyzed) ||
      wfList.some((wf) =>
        wf.stages.some((s) => s.name === "analysis" && s.status === "completed"),
      );
    const hasTask = (data?.generated_tasks ?? 0) > 0 || taskList.length > 0;
    const hasImpl =
      taskList.some((t) =>
        ["implemented", "validating", "validated", "exported"].includes(t.status),
      ) ||
      wfList.some((wf) =>
        wf.stages.some((s) => s.name === "reference_implementation" && s.status === "completed"),
      );
    const hasValidated =
      (data?.validated_tasks ?? 0) > 0 ||
      Boolean(data?.validation_history?.some((v) => v.overall_state === "PASSED"));
    const hasExport = exportRows.length > 0 || taskList.some((t) => t.status === "exported");

    const explorerRoute = activeRepo
      ? `/app/explorer/${activeRepo.id}?repo=${encodeURIComponent(activeRepo.id)}`
      : "/app/explorer";

    const raw = [
      {
        id: "baseline",
        shortTitle: "01 Baseline",
        title: "Snapshot & baseline verification",
        description: "Clone an eligible starter repo, pick a 40-char commit SHA, and verify Docker tests.",
        route: withRepo("/app/repositories"),
        cta: "Select starter & verify",
        done: Boolean(activeRepo?.baseline_verified) || hasReadyRepo,
      },
      {
        id: "analyze",
        shortTitle: "02 Analysis",
        title: "Analysis",
        description: "Inspect AST module graphs, manifests, dependencies, and native test inventory.",
        route: explorerRoute,
        cta: "Open Code Explorer",
        done: hasAnalyzed,
      },
      {
        id: "taskset",
        shortTitle: "03-04 Tasks",
        title: "Variation planning & instruction.md",
        description: "Plan 5 substantively distinct tasks and verify complete instruction.md specs.",
        route: withRepo("/app/task-sets"),
        cta: "Open Task Sets",
        done: (taskSets?.length ?? 0) > 0 || hasTask,
      },
      {
        id: "implement",
        shortTitle: "05 Solution",
        title: "Solution and tests",
        description: "Author isolated reference patches and hermetic feature tests.",
        route: withRepo("/app/implementations"),
        cta: "Open Solution & Tests",
        done: hasImpl,
      },
      {
        id: "validate",
        shortTitle: "06-08 Harbor",
        title: "Package, Harbor (nop/oracle) & quality gates",
        description: "Build Harbor 0.25.x folders and verify nop=0.0, oracle=1.0, and mutation gates.",
        route: withRepo("/app/validations"),
        cta: "Open Validation Center",
        done: hasValidated,
      },
      {
        id: "export",
        shortTitle: "09 Export",
        title: "Export & Submission Kit",
        description: "Download validated Harbor ZIP archives and prepare Track 1 deliverables.",
        route: withRepo("/app/submission-kit"),
        cta: "Open Submission Kit",
        done: hasExport,
      },
    ];

    let foundCurrent = false;
    return raw.map((item) => {
      if (item.done) {
        return { ...item, state: "done" as const };
      }
      if (!foundCurrent) {
        foundCurrent = true;
        return { ...item, state: "current" as const };
      }
      return { ...item, state: "locked" as const };
    });
  }, [data, repositories, tasks, workflows, exportsList, activeRepo, activeRepoId]);

  const activityEvents: ActivityEvent[] = useMemo(() => {
    const items: ActivityEvent[] = [];

    (repositories || data?.recent_repositories || []).forEach((repo) => {
      items.push({
        id: `repo-${repo.id}`,
        category: "Repository",
        label:
          repo.status === "ready"
            ? `Cloned ${repo.owner_name}/${repo.repo_name}`
            : `Repository ${repo.owner_name}/${repo.repo_name} (${repo.status})`,
        detail: `SHA ${shortSha(repo.resolved_commit_sha)}`,
        timestamp: repo.created_at,
        tone: repo.status === "ready" ? "success" : repo.status === "failed" ? "danger" : "info",
        route: `/app/explorer/${repo.id}?repo=${encodeURIComponent(repo.id)}`,
      });
    });

    (repositories || []).forEach((repo) => {
      if (isRepoAnalyzed(repo)) {
        const langCount = Object.keys(repo.languages || {}).length;
        items.push({
          id: `analysis-${repo.id}`,
          category: "Analysis",
          label: `Analyzed ${repo.owner_name}/${repo.repo_name}`,
          detail: `${langCount} languages | ${repo.detected_metadata?.endpoints_count ?? 0} API symbols`,
          timestamp: repo.updated_at,
          tone: "info",
          route: `/app/explorer/${repo.id}?repo=${encodeURIComponent(repo.id)}`,
        });
      }
    });

    (tasks || []).forEach((task) => {
      items.push({
        id: `task-${task.id}`,
        category: "Task",
        label: task.title,
        detail: `Status ${task.status} | Commit ${shortSha(task.starting_commit_sha)}`,
        timestamp: task.created_at,
        tone: task.status === "failed" ? "danger" : "ember",
        route: `/app/tasks?repo=${encodeURIComponent(task.repository_id)}&task=${encodeURIComponent(task.id)}`,
      });
    });

    (data?.validation_history || []).forEach((val) => {
      const passed = val.overall_state === "PASSED";
      items.push({
        id: `val-${val.id}`,
        category: "Validation",
        label: passed ? "Validation PASSED" : `Validation ${val.overall_state}`,
        detail: `Task ${val.task_id.slice(0, 8)}${val.duration_seconds !== null ? ` | ${val.duration_seconds.toFixed(1)}s` : ""}`,
        timestamp: val.created_at,
        tone: passed ? "success" : val.overall_state === "FAILED" ? "danger" : "warning",
        route: `/app/validations/${val.task_id}`,
      });
    });

    (exportsList || []).forEach((exp) => {
      items.push({
        id: `exp-${exp.id}`,
        category: "Export",
        label: `Exported ${exp.adapter_name} bundle`,
        detail: `SHA-256 ${exp.checksum_sha256 ? exp.checksum_sha256.slice(0, 14) : "pending"}`,
        timestamp: exp.created_at,
        tone: exp.package_valid ? "success" : "warning",
        route: `/app/exports/${exp.task_id}`,
      });
    });

    return items
      .sort((a, b) => toEpochMs(b.timestamp) - toEpochMs(a.timestamp))
      .slice(0, 8);
  }, [repositories, data, tasks, exportsList]);

  const langBreakdown = useMemo(() => {
    if (!activeRepo?.languages) return [];
    const entries = Object.entries(activeRepo.languages).filter(([, v]) => v > 0);
    const total = entries.reduce((acc, [, v]) => acc + v, 0);
    if (total === 0) return [];
    const barColors = [
      palette.ember,
      palette.brass,
      palette.verified,
      palette.tungsten,
      palette.rust,
      palette.sand,
    ];
    return entries
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6)
      .map(([name, count], idx) => ({
        name,
        count,
        pct: Math.max(1, Math.round((count / total) * 100)),
        color: barColors[idx % barColors.length],
      }));
  }, [activeRepo, palette]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-72" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-44 w-full" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card className="p-6">
        <ErrorState
          title="Unable to load Overview metrics"
          message={humanizeApiError(error, "Failed to load dashboard metrics")}
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      </Card>
    );
  }

  const approvedTaskCount = (tasks || []).filter((t) => t.status === "approved").length;
  const draftTaskCount = (tasks || []).filter((t) => t.status === "draft").length;
  const taskSecondaryLine =
    tasks && tasks.length > 0
      ? `${approvedTaskCount} approved, ${draftTaskCount} pending review`
      : "No generated tasks yet";

  const latestWorkflows = workflows?.slice(0, 3) || [];
  const latestRun = latestWorkflows[0] || null;
  const latestFailedStage = latestRun?.stages?.find((s) => s.status === "failed");
  const latestRunError = latestRun?.error_message || latestFailedStage?.error || null;

  return (
    <div className="space-y-7">
      <PageHeader
        title="Overview"
        description="Live workspace metrics across connected repositories, generated tasks, pipeline runs, and validation evidence."
        actions={
          <>
            {dataUpdatedAt > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-ink-tertiary">
                <RefreshCw
                  className={`h-3 w-3 ${isFetching ? "animate-spin text-ember-text" : ""}`}
                  strokeWidth={1.5}
                />
                <Timestamp value={dataUpdatedAt} mode="relative" prefix="Updated " nowMs={nowMs} />
              </span>
            ) : null}
            {(repositories?.length ?? 0) === 0 && evidenceStatus?.available ? (
              <Button
                size="md"
                variant="secondary"
                disabled={loadEvidenceMutation.isPending}
                onClick={() => loadEvidenceMutation.mutate()}
              >
                <FileArchive className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {loadEvidenceMutation.isPending ? "Loading Click 8.5.1 Run..." : "Load Verified Click 8.5.1 Run"}
                </span>
              </Button>
            ) : null}
            <Link to={withRepo("/app/repositories")}>
              <Button
                size="md"
                variant={checklistSteps[0]?.state === "current" ? "primary" : "secondary"}
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                <span>Connect Repository</span>
              </Button>
            </Link>
          </>
        }
      />

      {/* Row 1: Track 1 Operational KPIs */}
      {(() => {
        const activeSetTaskIds = new Set(
          (latestTaskSet?.variation_matrix || []).map((m) => m.task_id),
        );
        const scopedTasks =
          activeSetTaskIds.size > 0
            ? (tasks || []).filter((t) => activeSetTaskIds.has(t.id))
            : activeRepo
              ? (tasks || []).filter((t) => t.repository_id === activeRepo.id)
              : tasks || [];
        const validatedInSet = scopedTasks.filter(
          (t) => t.status === "validated" || t.status === "exported",
        ).length;

        const valList = detailedValidations || [];
        const nopPasses = valList.filter((v) => v.harbor_nop_reward === 0).length;
        const oraclePasses = valList.filter((v) => v.harbor_oracle_reward === 1).length;
        const mutationTestedCount = valList.filter(
          (v) => Boolean(v.mutation_results && v.mutation_results.ran),
        ).length;

        const manualFixCount = declarations?.manual_fix_count ?? 0;
        const automationRateStr =
          declarations && declarations.task_count > 0
            ? `${(declarations.automation_rate * 100).toFixed(0)}%`
            : "Unknown";

        const baseCommit =
          activeRepo?.baseline_commit_sha || activeRepo?.resolved_commit_sha || "None";

        return (
          <Card className="overflow-hidden">
            <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
              <KpiMetricCell
                label="Starter & Base Commit"
                value={activeRepo ? `${activeRepo.owner_name}/${activeRepo.repo_name}` : "None"}
                secondaryLine={
                  baseCommit !== "None"
                    ? `SHA ${shortSha(baseCommit)}${activeRepo?.baseline_verified ? " (verified)" : " (unverified)"}`
                    : "Select a starter repo"
                }
                icon={FolderGit2}
                history={sparklines.repoPoints}
                sparkColor={palette.ember}
              />
              <KpiMetricCell
                label="Tasks Validated (of 5)"
                value={`${validatedInSet} / 5`}
                secondaryLine={`${scopedTasks.length} in active set (${taskSecondaryLine})`}
                icon={CheckCircle2}
                history={sparklines.taskPoints}
                sparkColor={palette.verified}
              />
              <KpiMetricCell
                label="Harbor nop / oracle Passes"
                value={`${nopPasses} / ${oraclePasses}`}
                secondaryLine={`nop=0.0 passes: ${nopPasses}, oracle=1.0 passes: ${oraclePasses}`}
                icon={Activity}
                history={sparklines.validationPoints}
                sparkColor={palette.tungsten}
              />
              <KpiMetricCell
                label="Mutation Tested"
                value={mutationTestedCount}
                secondaryLine={
                  mutationTestedCount > 0
                    ? `${mutationTestedCount} run(s) completed in Docker`
                    : "Pending Docker mutation runs"
                }
                icon={GitBranch}
                history={sparklines.workflowPoints}
                sparkColor={palette.brass}
              />
              <KpiMetricCell
                label="Automation Rate / Fixes"
                value={automationRateStr}
                secondaryLine={`${manualFixCount} manual fix${manualFixCount === 1 ? "" : "es"} recorded`}
                icon={FileArchive}
                history={sparklines.workflowPoints}
                sparkColor={palette.ember}
              />
            </div>
          </Card>
        );
      })()}

      {/* Row 2: Horizontal Collapsible Pipeline Stepper */}
      <PipelineStepper
        steps={checklistSteps}
        ctaVariant={checklistSteps[0]?.state === "current" ? "secondary" : "primary"}
      />

      {/* Row 2.5: Live System Readiness (Harbor, Git, Docker, LLM, Repo Toolchain) */}
      <SystemReadinessPanel
        hasMissingLlmEvidence={Boolean(latestRunError && /no llm api key/i.test(latestRunError))}
        activeTaskId={latestRun?.task_id ?? null}
        activeRepo={activeRepo}
      />

      {/* Row 3: Live Activity Vertical Timeline + Active Workflow Rail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Live Activity"
            description="Recent repository cloning, analysis, task, validation, and export events"
          />
          <div className="p-5">
            <LiveActivityFeed events={activityEvents} nowMs={nowMs} />
          </div>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Active & Recent Runs"
            description="Recent automated and manual runs recorded in this workspace"
            action={
              <Link to={withRepo("/app/workflows")}>
                <Button size="sm" variant="secondary">
                  Open Workflow Studio
                </Button>
              </Link>
            }
          />
          <div className="space-y-4 p-5">
            {latestWorkflows.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" strokeWidth={1.5} />}
                title="No workflows executed yet"
                description="Launch a workflow in Workflow Studio to monitor stage progress and SSE logs."
                action={
                  <Link to={withRepo("/app/workflows")}>
                    <Button size="sm" variant="secondary">Open Workflow Studio</Button>
                  </Link>
                }
              />
            ) : (
              <>
                {latestRunError && latestRun ? (
                  <StructuredErrorCard
                    compact
                    error={latestRunError}
                    taskId={latestRun.task_id}
                    repoId={latestRun.repository_id}
                    workflowRoute={`/app/workflows?repo=${encodeURIComponent(latestRun.repository_id)}&wf=${encodeURIComponent(latestRun.id)}`}
                  />
                ) : null}

                <div className="space-y-3">
                  {latestWorkflows.map((wf) => {
                    const totalStages = wf.stages.length || 1;
                    const completedStages = wf.stages.filter(
                      (s) => s.status === "completed",
                    ).length;
                    return (
                      <Link
                        key={wf.id}
                        to={`/app/workflows?repo=${encodeURIComponent(wf.repository_id)}&wf=${encodeURIComponent(wf.id)}`}
                        className="block rounded-[8px] border border-border bg-surface-2/65 p-3.5 transition-colors hover:border-border-strong hover:bg-surface-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[13px] font-medium text-ink-primary">
                              Run {wf.id.slice(0, 8)}
                            </span>
                            <span className="font-mono text-[12px] tabular-nums text-ink-tertiary">
                              {completedStages}/{totalStages} stages
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11.5px] text-ink-tertiary">
                              <Timestamp value={wf.created_at} />
                            </span>
                            <StatusChip status={wf.status} />
                          </div>
                        </div>

                        <div className="mt-2.5 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                          {wf.stages.map((stage, sIdx) => {
                            const stageName = stage.name || `stage_${sIdx + 1}`;
                            const barTone =
                              stage.status === "completed"
                                ? "bg-verified"
                                : stage.status === "running"
                                  ? "bg-ember animate-pulse"
                                  : stage.status === "failed"
                                    ? "bg-danger"
                                    : "bg-surface-3";
                            return (
                              <div
                                key={`${stageName}-${sIdx}`}
                                title={`${stageName}: ${stage.status}`}
                                className="space-y-1"
                              >
                                <div className={`h-1.5 w-full rounded-[2px] ${barTone}`} />
                                <div className="truncate font-mono text-[10px] text-ink-tertiary">
                                  {stageName.split("_")[0]}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Row 4: Validation Durations + Repository Health + Recent Exports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Validation Durations"
            description="Sandbox execution time in seconds across validation runs"
          />
          <div className="h-64 p-4">
            {validationChartData.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" strokeWidth={1.5} />}
                title="No validation runs recorded yet"
                description="Execute sandbox validation to inspect pass verdicts and suite timing."
              />
            ) : (
              <div
                className="h-full w-full"
                role="img"
                aria-label={`Validation duration bar chart for ${validationChartData.length} runs: ${validationChartData.map((d) => `${d.run} ${d.duration}s`).join(", ")}`}
              >
                <p className="sr-only">
                  {`Validation runs duration summary: ${validationChartData.map((d) => `${d.run} took ${d.duration} seconds (${d.state})`).join("; ")}.`}
                </p>
                <ResponsiveContainer width="100%" height="100%">
                <BarChart data={validationChartData}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="run" stroke={palette.axisStroke} fontSize={12} />
                  <YAxis stroke={palette.axisStroke} fontSize={12} unit="s" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      borderRadius: "8px",
                      fontSize: "12.5px",
                    }}
                  />
                  <Bar dataKey="duration" fill={palette.ember} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader
            title="Repository Health"
            description={
              activeRepo ? `${activeRepo.owner_name}/${activeRepo.repo_name}` : "No repository selected"
            }
            action={
              activeRepo ? (
                <Link to={`/app/explorer/${activeRepo.id}?repo=${encodeURIComponent(activeRepo.id)}`}>
                  <Button size="sm" variant="ghost">
                    Explore
                  </Button>
                </Link>
              ) : null
            }
          />
          <div className="space-y-4 p-5">
            {!activeRepo ? (
              <EmptyState
                icon={<FolderGit2 className="h-5 w-5" strokeWidth={1.5} />}
                title="No connected repository"
                description="Connect a public GitHub repository to view language mix, tests, and dependencies."
              />
            ) : (
              <>
                {langBreakdown.length > 0 ? (
                  <div className="space-y-2.5">
                    <div
                      className="flex h-2.5 w-full overflow-hidden rounded-[4px] bg-surface-3"
                      aria-label="Language distribution"
                    >
                      {langBreakdown.map((lang) => (
                        <div
                          key={lang.name}
                          style={{ width: `${lang.pct}%`, backgroundColor: lang.color }}
                          title={`${lang.name}: ${lang.pct}%`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1.5 font-mono text-[11.5px] text-ink-secondary">
                      {langBreakdown.map((lang) => (
                        <span key={lang.name} className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-[2px]"
                            style={{ backgroundColor: lang.color }}
                            aria-hidden="true"
                          />
                          <span>
                            {lang.name} {lang.pct}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-ink-secondary">
                    Run AST analysis in Code Explorer to populate language metrics.
                  </p>
                )}

                <dl className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-2.5">
                    <dt className="font-mono text-[11px] uppercase text-ink-tertiary">Tests</dt>
                    <dd className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                      {activeRepo.detected_metadata?.tests_count ?? 0}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-2.5">
                    <dt className="font-mono text-[11px] uppercase text-ink-tertiary">Deps</dt>
                    <dd className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                      {activeRepo.detected_metadata?.dependencies_count ?? 0}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-2.5">
                    <dt className="font-mono text-[11px] uppercase text-ink-tertiary">Routes</dt>
                    <dd className="mt-1 font-mono text-[16px] font-semibold tabular-nums text-ink-primary">
                      {activeRepo.detected_metadata?.endpoints_count ?? 0}
                    </dd>
                  </div>
                </dl>

                <div className="flex items-center justify-between font-mono text-[11.5px] text-ink-tertiary">
                  <span>SHA {shortSha(activeRepo.resolved_commit_sha)}</span>
                  <Timestamp value={activeRepo.updated_at} prefix="Updated " />
                </div>
              </>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            title="Recent Exports"
            description="Verified benchmark archives"
          />
          <div className="p-5">
            {!exportsList || exportsList.length === 0 ? (
              <EmptyState
                icon={<FileArchive className="h-5 w-5" strokeWidth={1.5} />}
                title="No exports yet"
                description="Validated tasks exported as SHA-256 bundles appear here."
              />
            ) : (
              <div className="divide-y divide-border">
                {exportsList.slice(0, 5).map((exp) => (
                  <Link
                    key={exp.id}
                    to={`/app/exports/${exp.task_id}`}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 hover:text-ember-text"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[12.5px] font-medium text-ink-primary">
                        {exp.adapter_name}
                      </div>
                      <div className="font-mono text-[11px] text-ink-tertiary">
                        {shortSha(exp.checksum_sha256)} | <Timestamp value={exp.created_at} />
                      </div>
                    </div>
                    <Badge tone={exp.package_valid ? "success" : "warning"}>
                      {exp.package_valid ? "Valid" : "Draft"}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
