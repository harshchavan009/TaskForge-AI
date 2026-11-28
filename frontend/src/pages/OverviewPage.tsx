import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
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
import { apiFetch } from "../lib/api";
import type { DashboardSummary } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatTimestamp, shortSha } from "../lib/utils";

export function OverviewPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiFetch<DashboardSummary>("/dashboard/summary"),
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
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card className="p-6">
        <div className="flex items-center gap-2 text-sm text-red-300">
          <AlertTriangle className="h-4 w-4 text-red-400" />
          <span>{error instanceof Error ? error.message : "Failed to load dashboard metrics"}</span>
        </div>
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
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Overview Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Live database metrics across ingested repositories, generated tasks, workflow runs, and validation evidence.
          </p>
        </div>
        <Link to="/app/repositories">
          <Button size="md">
            <Plus className="h-4 w-4" />
            <span>Connect Repository</span>
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <Card key={metric.label} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{metric.label}</span>
                <Icon className="h-4 w-4 text-slate-500" />
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-100">
                {metric.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">{metric.sub}</div>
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
          <div className="h-64 p-4">
            {validationChartData.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No validation runs recorded yet"
                description="Run sandbox validation on a task implementation to view real duration trends."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={validationChartData}>
                  <CartesianGrid stroke="#1F2937" strokeDasharray="3 3" />
                  <XAxis dataKey="run" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#334155",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="duration" fill="#38BDF8" radius={[4, 4, 0, 0]} />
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
                icon={<Activity className="h-5 w-5" />}
                title="No workflows executed yet"
                description="Start a pipeline in Workflow Studio to track stage execution and token usage."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.recent_workflows.map((wf) => (
                  <div key={wf.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-mono text-xs text-slate-200">Workflow {wf.id.slice(0, 8)}</p>
                      <p className="text-xs text-slate-400">
                        Stage: {wf.current_stage || "finished"} | {formatTimestamp(wf.created_at)}
                      </p>
                    </div>
                    <Badge tone={statusTone(wf.status)}>{wf.status}</Badge>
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
                icon={<FolderGit2 className="h-5 w-5" />}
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
                  <div key={repo.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-200">
                        {repo.owner_name}/{repo.repo_name}
                      </p>
                      <p className="font-mono text-xs text-slate-400">
                        SHA: {shortSha(repo.resolved_commit_sha)} | {formatTimestamp(repo.created_at)}
                      </p>
                    </div>
                    <Badge tone={statusTone(repo.status)}>{repo.status}</Badge>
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
                icon={<XCircle className="h-5 w-5" />}
                title="No validation runs recorded yet"
                description="Validation records appear once task pipelines execute tests in the isolated sandbox."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.validation_history.map((run) => (
                  <div key={run.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-mono text-xs text-slate-200">Task {run.task_id.slice(0, 8)}</p>
                      <p className="text-xs text-slate-400">
                        {run.duration_seconds !== null ? `${run.duration_seconds.toFixed(1)}s` : "Pending"} |{" "}
                        {formatTimestamp(run.created_at)}
                      </p>
                    </div>
                    <Badge tone={statusTone(run.overall_state)}>{run.overall_state}</Badge>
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
