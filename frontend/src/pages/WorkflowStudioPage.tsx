import { useEffect, useMemo, useRef, useState } from "react";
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
  ShieldAlert,
  TerminalSquare,
  XCircle,
} from "lucide-react";
import { apiFetch, getStoredToken, humanizeApiError, notifyUnauthorized } from "../lib/api";
import type {
  Repository,
  WorkflowLogEntry,
  WorkflowRun,
  WorkflowStageState,
} from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  StatusChip,
} from "../components/ui";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

function canonicalStageLabel(status: string): string {
  const s = status.toLowerCase();
  if (s === "completed" || s === "passed") return "PASSED";
  if (s === "running") return "RUNNING";
  if (s === "failed") return "FAILED";
  if (s === "blocked") return "BLOCKED";
  if (s === "skipped" || s === "incomplete") return "INCOMPLETE";
  return "PENDING";
}

export function WorkflowStudioPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeRepoId, setActiveRepoId } = usePreferences();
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
  const logViewportRef = useRef<HTMLDivElement>(null);

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const readyRepos = useMemo(
    () => (repositories || []).filter((r) => r.status === "ready"),
    [repositories],
  );

  useEffect(() => {
    if (readyRepos.length === 0) return;
    if (activeRepoId && readyRepos.some((r) => r.id === activeRepoId)) {
      if (selectedRepoId !== activeRepoId) {
        setSelectedRepoId(activeRepoId);
      }
      return;
    }
    if (!selectedRepoId) {
      setSelectedRepoId(readyRepos[0].id);
    }
  }, [readyRepos, selectedRepoId, activeRepoId]);

  const {
    data: workflows,
    isLoading: workflowsLoading,
    isError: workflowsIsError,
    error: workflowsError,
    refetch: refetchWorkflows,
    isFetching: workflowsFetching,
  } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => apiFetch<WorkflowRun[]>("/workflows"),
  });

  const activeWorkflow = useMemo(
    () =>
      (workflows || []).find((w) => w.id === selectedWorkflowId) ||
      (workflows || [])[0] ||
      null,
    [workflows, selectedWorkflowId],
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
    const streamedLogs: WorkflowLogEntry[] = [...(activeWorkflow.logs || [])];
    const seenKeys = new Set(streamedLogs.map((l) => `${l.ts}:${l.stage}:${l.message}`));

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
        if (res.status === 401) {
          notifyUnauthorized();
          return;
        }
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
                const key = `${parsed.ts}:${parsed.stage}:${parsed.message}`;
                if (!seenKeys.has(key)) {
                  seenKeys.add(key);
                  streamedLogs.push(parsed);
                  setLiveLogs([...streamedLogs]);
                }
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
      setWfError(humanizeApiError(err, "Failed to start workflow"));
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
      setWfError(humanizeApiError(err, "Retry failed"));
    },
  });

  const displayedStages = liveStages || activeWorkflow?.stages || [];
  const displayedLogs = liveLogs || activeWorkflow?.logs || [];
  const displayedStatus = liveStatus || activeWorkflow?.status || "queued";

  useEffect(() => {
    if (logsExpanded && logViewportRef.current) {
      logViewportRef.current.scrollTop = logViewportRef.current.scrollHeight;
    }
  }, [displayedLogs.length, logsExpanded]);

  const repoOptions = readyRepos.map((r) => ({
    value: r.id,
    label: `${r.owner_name}/${r.repo_name}`,
    hint: shortSha(r.resolved_commit_sha),
  }));

  const modeOptions = [
    { value: "auto", label: "auto" },
    { value: "llm", label: "llm" },
    { value: "static", label: "static" },
  ];

  const providerOptions = [
    { value: "openai", label: "openai" },
    { value: "anthropic", label: "anthropic" },
    { value: "gemini", label: "gemini" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
            Agent Workflow Studio
          </h1>
          <p className="mt-1 text-[14px] leading-[22px] text-ink-secondary">
            Stateful LangGraph pipeline execution with bounded retries, real token tracking, and
            live Server-Sent Events log streaming.
          </p>
        </div>
      </div>

      {canMutate ? (
        <Card>
          <CardHeader
            title="Launch Pipeline Run"
            description="Executes analysis, planning, generation, implementation, tests, review, validation, and export"
          />
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-5">
            <div className="md:col-span-2">
              <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                Repository
              </span>
              <Select
                aria-label="Repository"
                value={selectedRepoId}
                onChange={(val) => {
                  setSelectedRepoId(val);
                  setActiveRepoId(val);
                }}
                options={repoOptions}
                disabled={readyRepos.length === 0}
                placeholder="No ready repositories"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                Mode
              </span>
              <Select
                aria-label="Mode"
                value={mode}
                onChange={(v) => setMode(v as "auto" | "llm" | "static")}
                options={modeOptions}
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

            <div className="flex items-end">
              <Button
                className="w-full"
                disabled={!selectedRepoId || startMutation.isPending}
                onClick={() => startMutation.mutate()}
              >
                <Play className="h-4 w-4" strokeWidth={1.5} />
                <span>{startMutation.isPending ? "Starting..." : "Run Pipeline"}</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 md:col-span-5">
              <Checkbox
                checked={runMutationTesting}
                onChange={setRunMutationTesting}
                label="Run AST mutation testing after validation"
              />
              <Checkbox
                checked={autoExport}
                onChange={setAutoExport}
                label="Auto-export verified ZIP package"
              />
            </div>
          </div>
        </Card>
      ) : null}

      {wfError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
          <span>{wfError}</span>
        </div>
      ) : null}

      {workflowsLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : workflowsIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load workflow runs"
            message={humanizeApiError(workflowsError, "Failed to load workflow runs")}
            onRetry={() => refetchWorkflows()}
            retrying={workflowsFetching}
          />
        </Card>
      ) : !workflows || workflows.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Activity className="h-5 w-5" strokeWidth={1.5} />}
            title="No workflow runs executed yet"
            description="Launch a LangGraph pipeline above to stream real stage transitions and execution logs."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader title="Workflow Runs" description="Persisted LangGraph executions" />
            <div className="max-h-[540px] space-y-2 overflow-y-auto p-3.5">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => setSelectedWorkflowId(wf.id)}
                  className={`w-full rounded-[8px] border p-3.5 text-left transition-colors duration-150 ${
                    activeWorkflow?.id === wf.id
                      ? "border-ember bg-surface-3"
                      : "border-border bg-surface-2 hover:border-border-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-medium text-ink-primary">
                      {wf.id.slice(0, 8)}
                    </span>
                    <StatusChip status={wf.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[12px] text-ink-secondary">
                    <span>{wf.current_stage || "finished"}</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(wf.created_at)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {activeWorkflow ? (
            <div className="space-y-6 lg:col-span-8">
              <Card>
                <CardHeader
                  title={`Pipeline Rail (${activeWorkflow.id.slice(0, 8)})`}
                  description={`Tokens: ${activeWorkflow.token_usage?.total_tokens ?? 0} total`}
                  action={
                    <div className="flex items-center gap-2">
                      <StatusChip status={displayedStatus} />
                      {canMutate && displayedStatus === "failed" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => retryMutation.mutate(activeWorkflow.id)}
                          disabled={retryMutation.isPending}
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>Re-run</span>
                        </Button>
                      ) : null}
                    </div>
                  }
                />

                {/* Depth-styled pipeline rail synced to live SSE stage states */}
                <div className="relative p-5">
                  <div
                    className="pointer-events-none absolute inset-x-8 top-10 hidden h-[2px] bg-border sm:block"
                    aria-hidden="true"
                  />
                  <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {displayedStages.map((stage, idx) => {
                      const label = canonicalStageLabel(stage.status);
                      const isRunning = label === "RUNNING";
                      const isPassed = label === "PASSED";
                      const isFailed = label === "FAILED";
                      const isBlocked = label === "BLOCKED";

                      return (
                        <div
                          key={stage.name}
                          className={`relative overflow-hidden rounded-[8px] border p-3.5 shadow-card transition-colors duration-150 ${
                            isRunning
                              ? "border-ember bg-surface-3"
                              : isPassed
                                ? "border-verified/40 bg-surface-2"
                                : isFailed
                                  ? "border-danger/50 bg-danger-soft/40"
                                  : isBlocked
                                    ? "border-warning/40 bg-warning-soft/30"
                                    : "border-border bg-canvas"
                          }`}
                        >
                          {/* Traveling copper pulse rail for RUNNING stages */}
                          {isRunning ? (
                            <div
                              className="absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-ember-soft"
                              aria-hidden="true"
                            >
                              <div className="h-full w-1/2 bg-ember animate-forge-pulse" />
                            </div>
                          ) : isPassed ? (
                            <div
                              className="absolute inset-x-0 top-0 h-[2px] bg-verified"
                              aria-hidden="true"
                            />
                          ) : null}

                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 font-mono text-[12.5px] font-semibold uppercase text-ink-primary">
                              {isPassed ? (
                                <CheckCircle2
                                  className="h-4 w-4 text-verified"
                                  strokeWidth={1.5}
                                />
                              ) : isFailed ? (
                                <XCircle className="h-4 w-4 text-danger" strokeWidth={1.5} />
                              ) : isBlocked ? (
                                <ShieldAlert
                                  className="h-4 w-4 text-warning"
                                  strokeWidth={1.5}
                                />
                              ) : isRunning ? (
                                <Activity
                                  className="h-4 w-4 text-ember-text"
                                  strokeWidth={1.75}
                                />
                              ) : (
                                <Clock
                                  className="h-4 w-4 text-ink-tertiary"
                                  strokeWidth={1.5}
                                />
                              )}
                              <span>
                                {String(idx + 1).padStart(2, "0")} {stage.name}
                              </span>
                            </span>
                            <Badge
                              tone={
                                isPassed
                                  ? "success"
                                  : isRunning
                                    ? "ember"
                                    : isFailed
                                      ? "danger"
                                      : isBlocked
                                        ? "warning"
                                        : "neutral"
                              }
                            >
                              {label}
                            </Badge>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between font-mono text-[11.5px] tabular-nums text-ink-secondary">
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
                            <p className="mt-2 text-[12.5px] text-danger">{stage.error}</p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title={`Live SSE Execution Logs (${displayedLogs.length})`}
                  description="Streaming real pipeline stage events"
                  action={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLogsExpanded((prev) => !prev)}
                      aria-expanded={logsExpanded}
                    >
                      {logsExpanded ? (
                        <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
                      ) : (
                        <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                      )}
                      <span>{logsExpanded ? "Collapse" : "Expand"}</span>
                    </Button>
                  }
                />
                {logsExpanded ? (
                  <div
                    ref={logViewportRef}
                    className="max-h-80 space-y-2 overflow-y-auto bg-canvas p-4 font-mono text-[12.5px] leading-[20px]"
                  >
                    {displayedLogs.length === 0 ? (
                      <div className="flex items-center gap-2 text-ink-secondary">
                        <TerminalSquare className="h-4 w-4" strokeWidth={1.5} />
                        <span>Waiting for log entries...</span>
                      </div>
                    ) : (
                      displayedLogs.map((entry, idx) => (
                        <div key={`${entry.ts}-${idx}`} className="flex items-start gap-2.5">
                          <span className="shrink-0 tabular-nums text-ink-tertiary">
                            {new Date(entry.ts).toLocaleTimeString()}
                          </span>
                          <Badge tone={entry.level === "error" ? "danger" : "info"}>
                            {entry.stage}
                          </Badge>
                          <span
                            className={
                              entry.level === "error" ? "text-danger" : "text-ink-primary"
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
