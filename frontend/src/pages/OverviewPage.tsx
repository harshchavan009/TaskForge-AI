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
import { useVisibleRefetchInterval } from "../lib/live";
import type { DashboardSummary } from "../types/api";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusChip,
} from "../components/ui";
import { useChartPalette } from "../lib/chartTheme";
import { formatTimestamp, shortSha } from "../lib/utils";

export function OverviewPage() {
  const palette = useChartPalette();
  const refetchInterval = useVisibleRefetchInterval(6000);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiFetch<DashboardSummary>("/dashboard/summary"),
    refetchInterval,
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

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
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

  const metrics = [
    {
      label: "Connected Repositories",
      value: data.connected_repositories,
      sub: `${data.ready_repositories} ready / ${data.failed_repositories} failed`,
      icon: FolderGit2,
    },
    {
      label: "Generated Tasks",
      value: data.generated_tasks,
      sub: "Persisted in PostgreSQL",
      icon: GitBranch,
    },
    {
      label: "Validated Tasks",
      value: data.validated_tasks,
      sub: `${data.failed_tasks} failed validation`,
      icon: CheckCircle2,
    },
    {
      label: "Running Workflows",
      value: data.running_workflows,
      sub: "Active queue jobs",
      icon: Activity,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
            Overview Dashboard
          </h1>
          <p className="mt-1 text-[14px] leading-[22px] text-ink-secondary">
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
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <Card key={metric.label} className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-ink-secondary">{metric.label}</span>
                <Icon className="h-4 w-4 text-ink-tertiary" strokeWidth={1.5} />
              </div>
              <div className="mt-2.5 font-mono text-[28px] font-semibold leading-[34px] tabular-nums text-ink-primary">
                {metric.value}
              </div>
              <div className="mt-1.5 font-mono text-[12px] tabular-nums text-ink-tertiary">
                {metric.sub}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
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

        <Card>
          <CardHeader
            title="Recent Workflow Runs"
            description="LangGraph pipeline executions stored in database"
          />
          <div className="p-4">
            {data.recent_workflows.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" strokeWidth={1.5} />}
                title="No workflows executed yet"
                description="Start a pipeline in Workflow Studio to track stage execution and token usage."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.recent_workflows.map((wf) => (
                  <div key={wf.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[13px] font-medium text-ink-primary">
                        Workflow {wf.id.slice(0, 8)}
                      </p>
                      <p className="mt-0.5 text-[13px] text-ink-secondary">
                        Stage: {wf.current_stage || "finished"} | {formatTimestamp(wf.created_at)}
                      </p>
                    </div>
                    <StatusChip status={wf.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent Repositories"
            description="Latest cloned snapshots and resolved commit SHAs"
          />
          <div className="p-4">
            {data.recent_repositories.length === 0 ? (
              <EmptyState
                icon={<FolderGit2 className="h-5 w-5" strokeWidth={1.5} />}
                title="No repositories connected yet"
                description="Connect a public GitHub HTTPS repository to capture an immutable snapshot and commit SHA."
                action={
                  <Link to="/app/repositories">
                    <Button size="sm" variant="secondary">
                      Add GitHub Repository
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {data.recent_repositories.map((repo) => (
                  <div key={repo.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-ink-primary">
                        {repo.owner_name}/{repo.repo_name}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] text-ink-secondary">
                        SHA: {shortSha(repo.resolved_commit_sha)} |{" "}
                        {formatTimestamp(repo.created_at)}
                      </p>
                    </div>
                    <StatusChip status={repo.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Validation Runs"
            description="Sandbox execution history recorded from real test runs"
          />
          <div className="p-4">
            {data.validation_history.length === 0 ? (
              <EmptyState
                icon={<XCircle className="h-5 w-5" strokeWidth={1.5} />}
                title="No validation runs recorded yet"
                description="Validation records appear once task pipelines execute tests in the isolated sandbox."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.validation_history.map((run) => (
                  <div key={run.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-[13px] font-medium text-ink-primary">
                        Task {run.task_id.slice(0, 8)}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] tabular-nums text-ink-secondary">
                        {run.duration_seconds !== null
                          ? `${run.duration_seconds.toFixed(1)}s`
                          : "Pending"}{" "}
                        | {formatTimestamp(run.created_at)}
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
