import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FolderGit2,
  GitBranch,
  Plus,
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
  DashboardSummary,
  Repository,
  TaskExportRecord,
  TaskRecord,
  WorkflowRun,
} from "../types/api";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusChip,
} from "../components/ui";
import {
  AnimatedMetricCard,
  type ActivityEvent,
  type ChecklistStep,
  GuidedChecklist,
  LiveActivityFeed,
} from "../components/overview/OverviewWidgets";
import { Timestamp } from "../components/ui";
import { useChartPalette } from "../lib/chartTheme";
import { useTickingClock, useVisibleRefetchInterval } from "../lib/live";
import { shortSha, toEpochMs } from "../lib/utils";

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
  const nowMs = useTickingClock(5000);
  const refetchInterval = useVisibleRefetchInterval(6000);
  const secondaryInterval = useVisibleRefetchInterval(8000);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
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

    const hasReadyRepo = (data?.ready_repositories ?? 0) > 0 || repoList.some((r) => r.status === "ready");
    const hasAnalyzed =
      repoList.some(isRepoAnalyzed) ||
      wfList.some((wf) => wf.stages.some((s) => s.name === "analysis" && s.status === "completed"));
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
    const hasExport =
      exportRows.length > 0 || taskList.some((t) => t.status === "exported");

    const raw = [
      {
        id: "connect",
        title: "Connect repository",
        description: "Clone a public HTTPS GitHub repository and pin a read-only commit SHA.",
        route: "/app/repositories",
        cta: "Connect repository",
        done: hasReadyRepo,
      },
      {
        id: "analyze",
        title: "Analyze codebase",
        description: "Run AST and Tree-sitter indexing to extract module graphs and endpoints.",
        route: "/app/explorer",
        cta: "Run static analysis",
        done: hasAnalyzed,
      },
      {
        id: "task",
        title: "Generate task",
        description: "Synthesize task requirements and acceptance criteria from grounded code.",
        route: "/app/tasks",
        cta: "Generate task spec",
        done: hasTask,
      },
      {
        id: "implement",
        title: "Implement reference patch",
        description: "Generate or author the reference implementation diff and feature tests.",
        route: "/app/implementations",
        cta: "Author patch",
        done: hasImpl,
      },
      {
        id: "validate",
        title: "Validate in sandbox",
        description: "Execute baseline, pre-patch fail, feature pass, and regression suites.",
        route: "/app/validations",
        cta: "Run validation",
        done: hasValidated,
      },
      {
        id: "export",
        title: "Export verified bundle",
        description: "Validate adapter schema completeness and download a SHA-256 ZIP package.",
        route: "/app/exports",
        cta: "Create export",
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
  }, [data, repositories, tasks, workflows, exportsList]);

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
        route: `/app/explorer/${repo.id}`,
      });
    });

    (repositories || []).forEach((repo) => {
      if (isRepoAnalyzed(repo)) {
        const langCount = Object.keys(repo.languages || {}).length;
        items.push({
          id: `analysis-${repo.id}`,
          category: "Analysis",
          label: `Analyzed ${repo.owner_name}/${repo.repo_name}`,
          detail: `${langCount} languages | ${repo.detected_metadata?.endpoints_count ?? 0} endpoints`,
          timestamp: repo.updated_at,
          tone: "info",
          route: `/app/explorer/${repo.id}`,
        });
      }
    });

    (tasks || []).forEach((task) => {
      items.push({
        id: `task-${task.id}`,
        category: "Task",
        label: `Generated task: ${task.title}`,
        detail: `Status ${task.status} | Commit ${shortSha(task.starting_commit_sha)}`,
        timestamp: task.created_at,
        tone: task.status === "failed" ? "danger" : "ember",
        route: "/app/tasks",
      });
    });

    (data?.validation_history || []).forEach((val) => {
      const passed = val.overall_state === "PASSED";
      items.push({
        id: `val-${val.id}`,
        category: "Validation",
        label: passed ? `Validation PASSED` : `Validation ${val.overall_state}`,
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
      .slice(0, 10);
  }, [repositories, data, tasks, exportsList]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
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

  const displayedWorkflows = workflows?.slice(0, 5) || [];
  const allStepsComplete = checklistSteps.every((s) => s.state === "done");

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
            Overview Dashboard
          </h1>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-secondary">
            Live database metrics across ingested repositories, generated tasks, workflow runs, and
            validation evidence.
          </p>
        </div>
        <Link to="/app/repositories">
          <Button size="md">
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            <span>Connect Repository</span>
          </Button>
        </Link>
      </Card>

      {/* Real-time animated KPI cards with poll delta and real trend sparklines */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnimatedMetricCard
          label="Connected Repositories"
          value={data.connected_repositories}
          sub={`${data.ready_repositories} ready / ${data.failed_repositories} failed`}
          icon={FolderGit2}
          history={sparklines.repoPoints}
          sparkColor="#E8863A"
        />
        <AnimatedMetricCard
          label="Generated Tasks"
          value={data.generated_tasks}
          sub="Persisted database records"
          icon={GitBranch}
          history={sparklines.taskPoints}
          sparkColor="#8FA3B8"
        />
        <AnimatedMetricCard
          label="Validated Tasks"
          value={data.validated_tasks}
          sub={`${data.failed_tasks} failed validation`}
          icon={CheckCircle2}
          history={sparklines.validationPoints}
          sparkColor="#4FB89A"
        />
        <AnimatedMetricCard
          label="Running Workflows"
          value={data.running_workflows}
          sub="Active queue jobs"
          icon={Activity}
          history={sparklines.workflowPoints}
          sparkColor="#E8863A"
        />
      </div>

      {/* Guided 6-step pipeline onboarding computed strictly from actual records */}
      {!allStepsComplete ? <GuidedChecklist steps={checklistSteps} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Real Live Activity Feed */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Live Activity Feed"
            description="Persisted clone, analysis, task, validation, and export events"
          />
          <div className="p-5">
            <LiveActivityFeed events={activityEvents} nowMs={nowMs} />
          </div>
        </Card>

        {/* Workflows with real stage progress */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Workflow Stage Progress"
            description="LangGraph pipeline executions stored in database"
            action={
              <Link to="/app/workflows">
                <Button size="sm" variant="secondary">
                  Open Studio
                </Button>
              </Link>
            }
          />
          <div className="p-5">
            {displayedWorkflows.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" strokeWidth={1.5} />}
                title="No workflows executed yet"
                description="Start a pipeline in Workflow Studio to track stage execution and token usage."
              />
            ) : (
              <div className="space-y-3">
                {displayedWorkflows.map((wf) => {
                  const totalStages = wf.stages.length || 1;
                  const completedStages = wf.stages.filter((s) => s.status === "completed").length;
                  return (
                    <div
                      key={wf.id}
                      className="rounded-[8px] border border-border bg-canvas/75 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[13px] font-medium text-ink-primary">
                            Workflow {wf.id.slice(0, 8)}
                          </span>
                          <span className="ml-2 font-mono text-[12px] tabular-nums text-ink-tertiary">
                            {completedStages}/{totalStages} stages
                          </span>
                        </div>
                        <StatusChip status={wf.status} />
                      </div>

                      <div className="mt-2.5 grid grid-cols-6 gap-1.5">
                        {wf.stages.map((stage) => {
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
                              key={stage.name}
                              title={`${stage.name}: ${stage.status}`}
                              className="space-y-1"
                            >
                              <div className={`h-1.5 w-full rounded-[2px] ${barTone}`} />
                              <div className="truncate font-mono text-[10px] text-ink-tertiary">
                                {stage.name.split("_")[0]}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Validation Duration History"
            description="Execution durations (seconds) from persisted validation runs"
          />
          <div className="h-72 p-4">
            {validationChartData.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" strokeWidth={1.5} />}
                title="No validation runs recorded yet"
                description="Run sandbox validation on a task implementation to view real duration trends."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={validationChartData}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="run" stroke={palette.axisStroke} fontSize={12} />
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
                  <Bar dataKey="duration" fill={palette.ember} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Recent Validation Runs"
            description="Sandbox execution verdicts from persisted records"
          />
          <div className="p-5">
            {data.validation_history.length === 0 ? (
              <EmptyState
                icon={<XCircle className="h-5 w-5" strokeWidth={1.5} />}
                title="No validation runs recorded yet"
                description="Validation records appear once task pipelines execute tests in the isolated sandbox."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.validation_history.slice(0, 6).map((run) => (
                  <div key={run.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-[13px] font-medium text-ink-primary">
                        Task {run.task_id.slice(0, 8)}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink-secondary">
                        {run.duration_seconds !== null
                          ? `${run.duration_seconds.toFixed(1)}s`
                          : "Pending"}{" "}
                        | <Timestamp value={run.created_at} />
                      </p>
                    </div>
                    <StatusChip status={run.overall_state} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
