import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Play,
  RotateCcw,
  TerminalSquare,
  XCircle,
} from "lucide-react";
import { apiFetch, ApiError, getStoredToken } from "../lib/api";
import type {
  Repository,
  WorkflowLogEntry,
  WorkflowRun,
  WorkflowStageState,
} from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function WorkflowStudioPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [mode, setMode] = useState<"auto" | "llm" | "static">("auto");
  const [provider, setProvider] = useState<"openai" | "anthropic" | "gemini">("openai");
  const [runMutationTesting, setRunMutationTesting] = useState(false);
  const [autoExport, setAutoExport] = useState(true);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [liveStages, setLiveStages] = useState<WorkflowStageState[] | null>(null);
  const [liveLogs, setLiveLogs] = useState<WorkflowLogEntry[] | null>(null);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [logsExpanded, setLogsExpanded] = useState(true);
  const [wfError, setWfError] = useState<string | null>(null);

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const readyRepos = useMemo(
    () => (repositories || []).filter((r) => r.status === "ready"),
    [repositories]
  );

  useEffect(() => {
    if (!selectedRepoId && readyRepos.length > 0) {
      setSelectedRepoId(readyRepos[0].id);
    }
  }, [readyRepos, selectedRepoId]);

  const { data: workflows, isLoading: workflowsLoading } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => apiFetch<WorkflowRun[]>("/workflows"),
  });

  const activeWorkflow = useMemo(
    () =>
      (workflows || []).find((w) => w.id === selectedWorkflowId) ||
      (workflows || [])[0] ||
      null,
    [workflows, selectedWorkflowId]
  );

  // Subscribe to Server-Sent Events for the active workflow
  useEffect(() => {
    if (!activeWorkflow) {
      setLiveStages(null);
      setLiveLogs(null);
      setLiveStatus(null);
      return;
    }

    setLiveStages(activeWorkflow.stages);
    setLiveLogs(activeWorkflow.logs);
    setLiveStatus(activeWorkflow.status);

    if (["completed", "failed", "cancelled"].includes(activeWorkflow.status)) {
      return;
    }

    const controller = new AbortController();
    const streamedLogs: WorkflowLogEntry[] = [];

    const connectSse = async () => {
      const token = getStoredToken();
      try {
        const res = await fetch(`/api/v1/workflows/${activeWorkflow.id}/events`, {
          headers: {
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          signal: controller.signal,
        });
        if (!res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(":")) continue;
            const lines = frame.split("\n");
            let eventType = "message";
            let dataStr = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventType = line.slice(6).trim();
              if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (eventType === "log") {
                streamedLogs.push(parsed);
                setLiveLogs([...streamedLogs]);
              } else if (eventType === "status" || eventType === "done") {
                setLiveStages(parsed.stages);
                setLiveStatus(parsed.status);
                if (eventType === "done") {
                  queryClient.invalidateQueries({ queryKey: ["workflows"] });
                  queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
                  queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
                }
              }
            } catch {
              // Ignore malformed SSE frames
            }
          }
        }
      } catch {
        // Ignore abort on unmount
      }
    };

    connectSse();
    return () => controller.abort();
  }, [activeWorkflow?.id, activeWorkflow?.status, queryClient]);

  const startMutation = useMutation({
    mutationFn: () =>
      apiFetch<WorkflowRun>("/workflows/run", {
        method: "POST",
        body: JSON.stringify({
          repository_id: selectedRepoId,
          mode,
          provider,
          run_mutation_testing: runMutationTesting,
          auto_export: autoExport,
        }),
      }),
    onSuccess: (created) => {
      setWfError(null);
      setSelectedWorkflowId(created.id);
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      setWfError(err instanceof ApiError ? err.message : "Failed to start workflow");
    },
  });

  const retryMutation = useMutation({
    mutationFn: (workflowId: string) =>
      apiFetch<WorkflowRun>(`/workflows/${workflowId}/retry`, { method: "POST" }),
    onSuccess: (created) => {
      setWfError(null);
      setSelectedWorkflowId(created.id);
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (err) => {
      setWfError(err instanceof ApiError ? err.message : "Retry failed");
    },
  });

  const displayedStages = liveStages || activeWorkflow?.stages || [];
  const displayedLogs = liveLogs || activeWorkflow?.logs || [];
  const displayedStatus = liveStatus || activeWorkflow?.status || "queued";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Agent Workflow Studio
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Stateful LangGraph pipeline execution with bounded retries, real token tracking, and live Server-Sent Events log streaming.
          </p>
        </div>
      </div>

      {canMutate ? (
        <Card>
          <CardHeader
            title="Launch Pipeline Run"
            description="Executes analysis, planning, generation, implementation, tests, review, validation, and export"
          />
          <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-5">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">Repository</label>
              <select
                value={selectedRepoId}
                onChange={(e) => setSelectedRepoId(e.target.value)}
                disabled={readyRepos.length === 0}
                className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
              >
                {readyRepos.length === 0 ? (
                  <option value="">No ready repositories</option>
                ) : (
                  readyRepos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.owner_name}/{r.repo_name} ({shortSha(r.resolved_commit_sha)})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as "auto" | "llm" | "static")}
                className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
              >
                <option value="auto">auto</option>
                <option value="llm">llm</option>
                <option value="static">static</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Provider</label>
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

            <div className="flex items-end">
              <Button
                className="w-full"
                disabled={!selectedRepoId || startMutation.isPending}
                onClick={() => startMutation.mutate()}
              >
                <Play className="h-4 w-4" />
                <span>{startMutation.isPending ? "Starting..." : "Run Pipeline"}</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300 md:col-span-5">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={runMutationTesting}
                  onChange={(e) => setRunMutationTesting(e.target.checked)}
                />
                <span>Run AST mutation testing after validation</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={autoExport}
                  onChange={(e) => setAutoExport(e.target.checked)}
                />
                <span>Auto-export verified ZIP package</span>
              </label>
            </div>
          </div>
        </Card>
      ) : null}

      {wfError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{wfError}</span>
        </div>
      ) : null}

      {workflowsLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : !workflows || workflows.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Activity className="h-5 w-5" />}
            title="No workflow runs executed yet"
            description="Launch a LangGraph pipeline above to stream real stage transitions and execution logs."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader title="Workflow Runs" description="Persisted LangGraph executions" />
            <div className="max-h-[520px] space-y-2 overflow-y-auto p-3">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setSelectedWorkflowId(wf.id)}
                  className={`w-full rounded-md border p-3 text-left transition-colors ${
                    activeWorkflow?.id === wf.id
                      ? "border-accent bg-elevated"
                      : "border-border bg-canvas/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-200">{wf.id.slice(0, 8)}</span>
                    <Badge tone={statusTone(wf.status)}>{wf.status}</Badge>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{wf.current_stage || "finished"}</span>
                    <span>{formatTimestamp(wf.created_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {activeWorkflow ? (
            <div className="space-y-6 lg:col-span-8">
              <Card>
                <CardHeader
                  title={`Pipeline Stages (${activeWorkflow.id.slice(0, 8)})`}
                  description={`Tokens: ${activeWorkflow.token_usage?.total_tokens ?? 0} total`}
                  action={
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(displayedStatus)}>{displayedStatus}</Badge>
                      {canMutate && displayedStatus === "failed" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => retryMutation.mutate(activeWorkflow.id)}
                          disabled={retryMutation.isPending}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Re-run</span>
                        </Button>
                      ) : null}
                    </div>
                  }
                />
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  {displayedStages.map((stage) => (
                    <div
                      key={stage.name}
                      className="rounded-md border border-border bg-canvas/80 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-mono font-medium uppercase text-slate-100">
                          {stage.status === "completed" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : stage.status === "failed" ? (
                            <XCircle className="h-3.5 w-3.5 text-red-400" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          {stage.name}
                        </span>
                        <Badge tone={statusTone(stage.status)}>{stage.status}</Badge>
                      </div>
                      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                        <span>Retries: {stage.retries}</span>
                        <span>
                          {stage.completed_at
                            ? formatTimestamp(stage.completed_at)
                            : stage.started_at
                              ? `Started ${formatTimestamp(stage.started_at)}`
                              : "Waiting"}
                        </span>
                      </div>
                      {stage.error ? (
                        <p className="mt-1.5 text-[11px] text-red-300">{stage.error}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <CardHeader
                  title={`Live SSE Execution Logs (${displayedLogs.length})`}
                  description="Streaming real pipeline stage events"
                  action={
                    <button
                      type="button"
                      onClick={() => setLogsExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-accent"
                    >
                      {logsExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                      <span>{logsExpanded ? "Collapse" : "Expand"}</span>
                    </button>
                  }
                />
                {logsExpanded ? (
                  <div className="max-h-80 space-y-1.5 overflow-y-auto bg-canvas p-4 font-mono text-[11px]">
                    {displayedLogs.length === 0 ? (
                      <div className="flex items-center gap-2 text-slate-400">
                        <TerminalSquare className="h-4 w-4" />
                        <span>Waiting for log entries...</span>
                      </div>
                    ) : (
                      displayedLogs.map((entry, idx) => (
                        <div key={`${entry.ts}-${idx}`} className="flex items-start gap-2.5">
                          <span className="shrink-0 text-slate-500">
                            {new Date(entry.ts).toLocaleTimeString()}
                          </span>
                          <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase text-sky-300">
                            {entry.stage}
                          </span>
                          <span
                            className={
                              entry.level === "error" ? "text-red-300" : "text-slate-200"
                            }
                          >
                            {entry.message}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </Card>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
