import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FolderGit2,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  TerminalSquare,
  XCircle,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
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
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { StructuredErrorCard } from "../components/workflow/StructuredErrorCard";
import { formatUtcIso, shortSha } from "../lib/utils";
import { TRACK1_PIPELINE_STAGES } from "../lib/track1";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";
import { useVisibleRefetchInterval } from "../lib/live";
import { useWorkflowSseStream } from "../lib/stream";

function formatWorkflowStageTitle(rawName: string): string {
  const key = rawName.toLowerCase();
  if (key.includes("snapshot") || key.includes("baseline")) return "Snapshot & baseline verification";
  if (key.includes("analy")) return "Analysis";
  if (key.includes("variation") || key.includes("discover") || key.includes("plan")) return "Variation planning";
  if (key.includes("spec") || key.includes("task") || key.includes("instruction")) return "Instruction (instruction.md)";
  if (key.includes("impl") || key.includes("solution")) return "Solution and tests";
  if (key.includes("package") || key.includes("harbor_build")) return "Package build";
  if (key.includes("valid")) return "Harbor validation (nop, oracle)";
  if (key.includes("mutat") || key.includes("quality") || key.includes("gate")) return "Quality gates";
  if (key.includes("export")) return "Export";
  return rawName.replace(/_/g, " ");
}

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
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { activeRepoId } = usePreferences();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [mode, setMode] = useState<"auto" | "llm" | "static">("auto");
  const [provider, setProvider] = useState<"openai" | "anthropic" | "gemini">("openai");
  const [runMutationTesting, setRunMutationTesting] = useState(false);
  const [autoExport, setAutoExport] = useState(true);

  const selectedWorkflowId = searchParams.get("wf");
  const setSelectedWorkflowId = (wfId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (wfId) {
      next.set("wf", wfId);
    } else {
      next.delete("wf");
    }
    setSearchParams(next, { replace: true });
  };

  const [liveStages, setLiveStages] = useState<WorkflowStageState[] | null>(null);
  const [liveLogs, setLiveLogs] = useState<WorkflowLogEntry[] | null>(null);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [logsExpanded, setLogsExpanded] = useState(true);
  const [logSearch, setLogSearch] = useState("");
  const [logLevel, setLogLevel] = useState<"ALL" | "info" | "warning" | "error">("ALL");
  const [scrollPaused, setScrollPaused] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [wfError, setWfError] = useState<string | null>(null);
  const logViewportRef = useRef<HTMLDivElement>(null);

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const readyRepos = useMemo(
    () =>
      (repositories || []).filter(
        (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
      ),
    [repositories],
  );

  const urlRepoParam = searchParams.get("repo") || "";
  const selectedRepoId =
    (urlRepoParam && readyRepos.some((r) => r.id === urlRepoParam) ? urlRepoParam : "") ||
    (activeRepoId && readyRepos.some((r) => r.id === activeRepoId) ? activeRepoId : "") ||
    readyRepos[0]?.id ||
    "";
  const selectedRepo = readyRepos.find((r) => r.id === selectedRepoId) || null;

  const workflowsInterval = useVisibleRefetchInterval(6000);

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
    refetchInterval: workflowsInterval,
  });

  const activeWorkflow = useMemo(
    () =>
      (workflows || []).find((w) => w.id === selectedWorkflowId) ||
      (workflows || [])[0] ||
      null,
    [workflows, selectedWorkflowId],
  );

  const activeIsRunning =
    !!activeWorkflow && !["completed", "failed", "cancelled"].includes(activeWorkflow.status);

  const prevWorkflowIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeWorkflow) {
      prevWorkflowIdRef.current = null;
      setLiveStages(null);
      setLiveLogs(null);
      setLiveStatus(null);
      return;
    }

    const isWorkflowSwitch = prevWorkflowIdRef.current !== activeWorkflow.id;
    prevWorkflowIdRef.current = activeWorkflow.id;

    setLiveStages(activeWorkflow.stages);
    setLiveStatus(activeWorkflow.status);
    setLiveLogs((prev) => {
      if (isWorkflowSwitch || !prev) {
        return activeWorkflow.logs;
      }
      const merged = [...activeWorkflow.logs];
      const seen = new Set(merged.map((l) => `${l.ts}:${l.stage}:${l.message}`));
      for (const entry of prev) {
        const key = `${entry.ts}:${entry.stage}:${entry.message}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(entry);
        }
      }
      return merged;
    });
  }, [activeWorkflow]);

  const handleStreamLog = useCallback((entry: WorkflowLogEntry) => {
    setLiveLogs((prev) => {
      const list = prev || [];
      const key = `${entry.ts}:${entry.stage}:${entry.message}`;
      if (list.some((l) => `${l.ts}:${l.stage}:${l.message}` === key)) {
        return list;
      }
      return [...list, entry];
    });
  }, []);

  const handleStreamStatus = useCallback(
    (payload: { status: string; stages: WorkflowStageState[] }) => {
      if (payload.stages) setLiveStages(payload.stages);
      if (payload.status) setLiveStatus(payload.status);
    },
    [],
  );

  const handleStreamDone = useCallback(
    (payload: { status: string; stages: WorkflowStageState[] }) => {
      if (payload.stages) setLiveStages(payload.stages);
      if (payload.status) setLiveStatus(payload.status);
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
      toast.info("Workflow finished", `Status: ${payload.status}`);
    },
    [queryClient, toast],
  );

  useWorkflowSseStream<WorkflowLogEntry, { status: string; stages: WorkflowStageState[] }>({
    workflowId: activeWorkflow?.id ?? null,
    enabled: activeIsRunning,
    onLog: handleStreamLog,
    onStatus: handleStreamStatus,
    onDone: handleStreamDone,
  });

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
      toast.success("Workflow launched", `Run ${created.id.slice(0, 8)} (${created.status}).`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to start workflow");
      setWfError(msg);
      toast.error("Failed to start workflow", msg);
    },
  });

  const retryMutation = useMutation({
    mutationFn: (workflowId: string) =>
      apiFetch<WorkflowRun>(`/workflows/${workflowId}/retry`, { method: "POST" }),
    onSuccess: (created) => {
      setWfError(null);
      setSelectedWorkflowId(created.id);
      queryClient.invalidateQueries({ queryKey: ["workflows"] });
      toast.success("Workflow retry queued", `Run ${created.id.slice(0, 8)} resumed.`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Retry failed");
      setWfError(msg);
      toast.error("Workflow retry failed", msg);
    },
  });

  const displayedStages = liveStages || activeWorkflow?.stages || [];
  const displayedLogs = liveLogs || activeWorkflow?.logs || [];
  const displayedStatus = liveStatus || activeWorkflow?.status || "queued";

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return displayedLogs.filter((entry) => {
      if (logLevel !== "ALL" && entry.level.toLowerCase() !== logLevel) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.stage.toLowerCase().includes(q) ||
        entry.level.toLowerCase().includes(q)
      );
    });
  }, [displayedLogs, logSearch, logLevel]);

  const handleDownloadLogs = () => {
    const lines = filteredLogs
      .map((entry) => `[${formatUtcIso(entry.ts)}] [${entry.stage}] [${entry.level}] ${entry.message}`)
      .join("\n");
    const blob = new Blob([lines], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `workflow-${activeWorkflow ? activeWorkflow.id.slice(0, 8) : "run"}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (logsExpanded && !scrollPaused && logViewportRef.current) {
      logViewportRef.current.scrollTop = logViewportRef.current.scrollHeight;
    }
  }, [displayedLogs.length, logsExpanded, scrollPaused]);

  const handleCopyLogs = async () => {
    const text = filteredLogs
      .map(
        (entry) =>
          `[${formatUtcIso(entry.ts)}] [${entry.stage}] [${entry.level}] ${entry.message}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogs(true);
      toast.success("Logs copied", `${filteredLogs.length} log line(s) copied to clipboard.`);
      window.setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      toast.error("Copy failed", "Clipboard access was blocked by the browser.");
    }
  };

  const modeOptions = [
    { value: "auto", label: "Auto (LLM + static fallback)" },
    { value: "llm", label: "LLM only (requires server key)" },
    { value: "static", label: "Static offline template" },
  ];

  const providerOptions = [
    { value: "openai", label: "OpenAI (server config)" },
    { value: "anthropic", label: "Anthropic (server config)" },
    { value: "gemini", label: "Gemini (server config)" },
  ];

  const logLevelOptions = [
    { value: "ALL", label: "All levels" },
    { value: "info", label: "Info" },
    { value: "warning", label: "Warning" },
    { value: "error", label: "Error" },
  ];

  const activeFailedStage = displayedStages.find((s) => s.status === "failed");
  const activeFailureError =
    activeWorkflow?.error_message || activeFailedStage?.error || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow Studio"
        description="Automated pipeline execution across all nine Track 1 stages with live execution logs."
      />

      <Card>
        <CardHeader
          title="Track 1 Pipeline Stages"
          description="Standardized nine-stage workflow for Harbor 0.25.x task production."
        />
        <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3 lg:grid-cols-9">
          {TRACK1_PIPELINE_STAGES.map((st) => (
            <div
              key={st.key}
              className="rounded-[6px] border border-border bg-surface-2/60 p-2.5"
              title={st.description}
            >
              <div className="font-mono text-[10.5px] font-semibold text-ember-text">{st.number}</div>
              <div className="mt-0.5 text-[12px] font-medium leading-snug text-ink-primary">
                {st.label}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {canMutate ? (
        <Card>
          <CardHeader
            title="Launch Pipeline Run"
            description="Runs static analysis, planning, specification, patch generation, test verification, review, sandbox checks, and packaging"
          />
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-5">
            <div className="md:col-span-2">
              <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                Active Repository
              </span>
              <div className="flex h-10 items-center justify-between gap-2 rounded-[8px] border border-border-strong bg-surface-2 px-3 font-mono text-[13px]">
                <span className="inline-flex min-w-0 items-center gap-2 truncate text-ink-primary">
                  <FolderGit2 className="h-4 w-4 shrink-0 text-ember-text" strokeWidth={1.5} />
                  <span className="truncate">
                    {selectedRepo
                      ? `${selectedRepo.owner_name}/${selectedRepo.repo_name}`
                      : "No ready repositories"}
                  </span>
                </span>
                {selectedRepo ? (
                  <span className="shrink-0 text-[11.5px] text-ink-tertiary">
                    {shortSha(selectedRepo.resolved_commit_sha)}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 font-mono text-[11px] text-ink-tertiary">
                Switch active repository using the workspace selector above.
              </p>
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                Synthesis Mode
              </span>
              <Select
                aria-label="Synthesis Mode"
                value={mode}
                onChange={(v) => setMode(v as "auto" | "llm" | "static")}
                options={modeOptions}
              />
              <p className="mt-1 font-mono text-[11px] text-ink-tertiary">
                Auto tries live LLM generation with repair retries and falls back if offline.
              </p>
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
              <p className="mt-1 font-mono text-[11px] text-ink-tertiary">
                Server key verified automatically when the run starts.
              </p>
            </div>

            <div className="flex items-start pt-[26px]">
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
                label="Auto-export Harbor 0.25.x task package"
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
            description="Start a pipeline run above to stream live stage transitions and execution logs."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader title="Workflow Runs" description="Recorded pipeline runs" />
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
                      <Timestamp value={wf.created_at} />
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
                  description={
                    activeWorkflow.token_usage &&
                    (activeWorkflow.token_usage.total_tokens ||
                      activeWorkflow.token_usage.prompt_tokens ||
                      activeWorkflow.token_usage.completion_tokens)
                      ? `Tokens: ${activeWorkflow.token_usage.total_tokens ?? 0} total (${activeWorkflow.token_usage.prompt_tokens ?? 0} prompt / ${activeWorkflow.token_usage.completion_tokens ?? 0} completion)`
                      : "Token usage: awaiting LLM stage telemetry"
                  }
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

                {activeFailureError ? (
                  <div className="border-b border-border px-5 py-4">
                    <StructuredErrorCard
                      error={activeFailureError}
                      taskId={activeWorkflow.task_id}
                      repoId={activeWorkflow.repository_id}
                      onRerun={
                        canMutate ? () => retryMutation.mutate(activeWorkflow.id) : undefined
                      }
                      rerunning={retryMutation.isPending}
                    />
                  </div>
                ) : null}

                {/* Segmented stage progress strip positioned cleanly above stage cards (never overlapping text) */}
                <div className="space-y-4 p-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      {displayedStages.map((stage) => {
                        const label = canonicalStageLabel(stage.status);
                        const segColor =
                          label === "PASSED"
                            ? "bg-verified"
                            : label === "FAILED"
                              ? "bg-danger"
                              : label === "BLOCKED"
                                ? "bg-warning"
                                : label === "RUNNING"
                                  ? "bg-ember animate-pulse"
                                  : "bg-surface-3";
                        return (
                          <div
                            key={stage.name}
                            className={`h-1.5 flex-1 rounded-[3px] transition-colors ${segColor}`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {displayedStages.map((stage, idx) => {
                      const label = canonicalStageLabel(stage.status);
                      const isRunning = label === "RUNNING";
                      const isPassed = label === "PASSED";
                      const isFailed = label === "FAILED";
                      const isBlocked = label === "BLOCKED";

                      return (
                        <div
                          key={stage.name}
                          className={`relative flex min-h-[112px] flex-col justify-between overflow-hidden rounded-[8px] border p-3.5 transition-all duration-150 ${
                            isRunning
                              ? "border-ember bg-surface-3/90 shadow-card-active"
                              : isPassed
                                ? "border-verified/40 bg-surface-2/85 shadow-card"
                                : isFailed
                                  ? "border-danger/50 bg-danger-soft/45 shadow-card"
                                  : isBlocked
                                    ? "border-warning/40 bg-warning-soft/35 shadow-card"
                                    : "border-border bg-canvas/80"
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
                            <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap font-mono text-[11.5px] font-semibold uppercase text-ink-primary">
                              {isPassed ? (
                                <CheckCircle2
                                  className="h-3.5 w-3.5 shrink-0 text-verified"
                                  strokeWidth={1.5}
                                />
                              ) : isFailed ? (
                                <XCircle className="h-3.5 w-3.5 shrink-0 text-danger" strokeWidth={1.5} />
                              ) : isBlocked ? (
                                <ShieldAlert
                                  className="h-3.5 w-3.5 shrink-0 text-warning"
                                  strokeWidth={1.5}
                                />
                              ) : isRunning ? (
                                <Activity
                                  className="h-3.5 w-3.5 shrink-0 text-ember-text"
                                  strokeWidth={1.75}
                                />
                              ) : (
                                <Clock
                                  className="h-3.5 w-3.5 shrink-0 text-ink-tertiary"
                                  strokeWidth={1.5}
                                />
                              )}
                              <span className="truncate" title={formatWorkflowStageTitle(stage.name)}>
                                {String(idx + 1).padStart(2, "0")} {formatWorkflowStageTitle(stage.name)}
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
                              {stage.completed_at ? (
                                <Timestamp value={stage.completed_at} />
                              ) : stage.started_at ? (
                                <Timestamp value={stage.started_at} prefix="Started " />
                              ) : (
                                "Waiting"
                              )}
                            </span>
                          </div>

                          {stage.error ? (
                            <p className="mt-2 font-mono text-[11.5px] text-danger">
                              Failed: see actionable guidance above
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title={`Live SSE Execution Logs (${filteredLogs.length}${
                    logSearch.trim() ? ` of ${displayedLogs.length}` : ""
                  })`}
                  description="Streaming pipeline stage events with auto-scroll pause lock and search"
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant={scrollPaused ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => setScrollPaused((p) => !p)}
                        aria-pressed={scrollPaused}
                      >
                        {scrollPaused ? (
                          <Play className="h-3.5 w-3.5 text-ember-text" strokeWidth={1.5} />
                        ) : (
                          <Pause className="h-3.5 w-3.5 text-verified" strokeWidth={1.5} />
                        )}
                        <span>{scrollPaused ? "Resume Scroll" : "Pause Scroll"}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCopyLogs}
                        disabled={filteredLogs.length === 0}
                      >
                        {copiedLogs ? (
                          <Check className="h-3.5 w-3.5 text-verified" strokeWidth={1.5} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                        )}
                        <span>{copiedLogs ? "Copied" : "Copy"}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleDownloadLogs}
                        disabled={filteredLogs.length === 0}
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>.log</span>
                      </Button>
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
                    </div>
                  }
                />
                {logsExpanded ? (
                  <div>
                    <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface-2/75 px-4 py-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Search className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" strokeWidth={1.5} />
                        <input
                          type="text"
                          value={logSearch}
                          onChange={(e) => setLogSearch(e.target.value)}
                          aria-label="Search execution logs"
                          placeholder="Search logs by stage, level, or message..."
                          className="w-full bg-transparent font-mono text-[12.5px] text-ink-primary placeholder:text-ink-tertiary focus:outline-none"
                        />
                        {logSearch ? (
                          <button
                            type="button"
                            onClick={() => setLogSearch("")}
                            className="font-mono text-[11px] text-ink-tertiary hover:text-ink-primary"
                          >
                            Clear
                          </button>
                        ) : null}
                      </div>
                      <div className="w-32 shrink-0">
                        <Select
                          aria-label="Filter log level"
                          value={logLevel}
                          onChange={(v) => setLogLevel(v as "ALL" | "info" | "warning" | "error")}
                          options={logLevelOptions}
                        />
                      </div>
                    </div>
                    <div
                      ref={logViewportRef}
                      onScroll={(e) => {
                        const el = e.currentTarget;
                        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
                        if (!atBottom && !scrollPaused) {
                          setScrollPaused(true);
                        }
                      }}
                      className="max-h-80 space-y-2 overflow-y-auto bg-canvas/90 p-4 font-mono text-[12.5px] leading-[20px]"
                    >
                      {filteredLogs.length === 0 ? (
                        <div className="flex items-center gap-2 text-ink-secondary">
                          <TerminalSquare className="h-4 w-4" strokeWidth={1.5} />
                          <span>
                            {logSearch.trim()
                              ? "No log entries match your search filter."
                              : "Waiting for log entries..."}
                          </span>
                        </div>
                      ) : (
                        filteredLogs.map((entry, idx) => (
                          <div key={`${entry.ts}-${idx}`} className="flex items-start gap-2.5">
                            <span className="shrink-0 tabular-nums text-ink-tertiary">
                              <Timestamp value={entry.ts} mode="time" />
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
