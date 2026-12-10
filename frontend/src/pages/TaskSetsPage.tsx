import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FlaskConical,
  Layers,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";
import { formatHarborReward, useUrlSelectionState } from "../lib/track1";
import { shortSha } from "../lib/utils";
import type {
  ExportPreview,
  QualityGateReport,
  ReferenceImplementation,
  Repository,
  TaskRecord,
  TaskSetRecord,
  TaskSetWithTasks,
  UpstreamCheckResponse,
  ValidationRun,
} from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CopyButton,
  EmptyState,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { UnifiedDiffViewer } from "../components/diff/UnifiedDiffViewer";

type TaskDetailTabKey =
  | "instruction"
  | "solution"
  | "tests"
  | "environment"
  | "task_toml"
  | "validation"
  | "evidence";

const DETAIL_TABS: Array<{ key: TaskDetailTabKey; label: string }> = [
  { key: "instruction", label: "instruction.md" },
  { key: "solution", label: "Solution" },
  { key: "tests", label: "Tests" },
  { key: "environment", label: "Environment" },
  { key: "task_toml", label: "task.toml" },
  { key: "validation", label: "Validation" },
  { key: "evidence", label: "Evidence" },
];

export function TaskSetsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { activeRepoId, setActiveRepoId } = usePreferences();
  const {
    repo: urlRepoId,
    commit: urlCommit,
    set: urlSetId,
    task: urlTaskId,
    tab: urlTab,
    updateSelection,
  } = useUrlSelectionState();

  const canMutate = user?.role === "admin" || user?.role === "engineer";
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [upstreamResult, setUpstreamResult] = useState<UpstreamCheckResponse | null>(null);
  const [qualityResult, setQualityResult] = useState<QualityGateReport | null>(null);

  const activeTab: TaskDetailTabKey = DETAIL_TABS.some((t) => t.key === urlTab)
    ? (urlTab as TaskDetailTabKey)
    : "instruction";

  const reposQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const eligibleReadyRepos = useMemo(
    () =>
      (reposQuery.data || []).filter(
        (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
      ),
    [reposQuery.data],
  );

  const selectedRepoId =
    (urlRepoId && eligibleReadyRepos.some((r) => r.id === urlRepoId) ? urlRepoId : "") ||
    (activeRepoId && eligibleReadyRepos.some((r) => r.id === activeRepoId) ? activeRepoId : "") ||
    eligibleReadyRepos[0]?.id ||
    "";

  const selectedRepo = eligibleReadyRepos.find((r) => r.id === selectedRepoId) || null;
  const activeCommitSha =
    urlCommit ||
    selectedRepo?.baseline_commit_sha ||
    selectedRepo?.resolved_commit_sha ||
    "";

  const taskSetsQuery = useQuery({
    queryKey: ["task-sets", selectedRepoId],
    queryFn: () =>
      apiFetch<TaskSetRecord[]>(
        selectedRepoId
          ? `/task-sets?repository_id=${encodeURIComponent(selectedRepoId)}`
          : "/task-sets",
      ),
    enabled: Boolean(selectedRepoId),
  });

  const taskSets = taskSetsQuery.data || [];
  const activeSetSummary =
    taskSets.find((s) => s.id === urlSetId) || taskSets[0] || null;

  const taskSetDetailQuery = useQuery({
    queryKey: ["task-set-detail", activeSetSummary?.id],
    queryFn: () => apiFetch<TaskSetWithTasks>(`/task-sets/${activeSetSummary!.id}`),
    enabled: Boolean(activeSetSummary?.id),
  });

  const setTasks: TaskRecord[] = taskSetDetailQuery.data?.tasks || [];
  const activeSet = taskSetDetailQuery.data?.task_set || activeSetSummary;

  const selectedTask =
    setTasks.find((t) => t.id === urlTaskId) || setTasks[0] || null;

  useEffect(() => {
    if (selectedRepo && activeRepoId !== selectedRepo.id) {
      setActiveRepoId(selectedRepo.id);
    }
  }, [selectedRepo, activeRepoId, setActiveRepoId]);

  // Task detail queries
  const previewQuery = useQuery({
    queryKey: ["export-preview", selectedTask?.id],
    queryFn: () => apiFetch<ExportPreview>(`/tasks/${selectedTask!.id}/export-preview`),
    enabled: Boolean(selectedTask?.id),
  });

  const implQuery = useQuery({
    queryKey: ["implementations", selectedTask?.id],
    queryFn: () =>
      apiFetch<ReferenceImplementation[]>(`/tasks/${selectedTask!.id}/implementations`),
    enabled: Boolean(selectedTask?.id),
  });

  const validationsQuery = useQuery({
    queryKey: ["validations", selectedTask?.id],
    queryFn: () => apiFetch<ValidationRun[]>(`/tasks/${selectedTask!.id}/validations`),
    enabled: Boolean(selectedTask?.id),
  });

  const createSetMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskSetWithTasks>("/task-sets", {
        method: "POST",
        body: JSON.stringify({
          repository_id: selectedRepo!.id,
          count: 5,
          require_baseline_verified: true,
          run_config: {
            selected_commit_sha: activeCommitSha,
          },
        }),
      }),
    onSuccess: (created) => {
      setGenerationError(null);
      updateSelection({
        repo: selectedRepo!.id,
        commit: created.task_set.base_commit_sha,
        set: created.task_set.id,
        task: created.tasks[0]?.id || "",
      });
      toast.success(
        "Task set generated",
        `${created.tasks.length} distinct tasks planned for ${shortSha(created.task_set.base_commit_sha)}.`,
      );
      queryClient.invalidateQueries({ queryKey: ["task-sets"] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Task set generation failed");
      setGenerationError(msg);
      toast.error("Task set generation blocked", msg);
    },
  });

  const runGatesMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch<QualityGateReport>(`/tasks/${taskId}/quality-gates`, { method: "POST" }),
    onSuccess: (report) => {
      setQualityResult(report);
      toast.info(
        report.passed ? "Quality gates passed" : "Quality gates flagged issues",
        report.passed ? "Hermetic, scope, alignment, and uniqueness checks passed." : report.notes.join(" "),
      );
      queryClient.invalidateQueries({ queryKey: ["task-set-detail", activeSet?.id] });
    },
    onError: (err) => {
      toast.error("Quality gate check failed", humanizeApiError(err));
    },
  });

  const runUpstreamMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch<UpstreamCheckResponse>(`/tasks/${taskId}/upstream-check`, { method: "POST" }),
    onSuccess: (res) => {
      setUpstreamResult(res);
      toast.info("Upstream novelty check", `Status: ${res.status}`);
    },
    onError: (err) => {
      toast.error("Upstream check failed", humanizeApiError(err));
    },
  });

  const validatedCount = setTasks.filter((t) => t.status === "validated" || t.status === "exported").length;
  const baselineVerified = Boolean(selectedRepo?.baseline_verified);

  const previewFilesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of previewQuery.data?.files || []) {
      map[f.path] = f.content_preview;
    }
    return map;
  }, [previewQuery.data]);

  const latestImpl = implQuery.data?.[0] || null;
  const latestVal = validationsQuery.data?.[0] || null;

  const parseJsonSafe = <T,>(raw: string | undefined, fallback: T): T => {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };

  const failToPassObj = parseJsonSafe<{
    derived_from_real_run?: boolean;
    tests?: string[];
    candidate_test_files?: string[];
  }>(previewFilesMap["tests/fail_to_pass.json"], {});
  const passToPassObj = parseJsonSafe<{
    derived_from_real_run?: boolean;
    tests?: string[];
    candidate_test_files?: string[];
  }>(previewFilesMap["tests/pass_to_pass.json"], {});

  const fallbackInstruction = selectedTask
    ? [
        `# ${selectedTask.title}`,
        "",
        `- Repository: ${selectedRepo?.owner_name || ""}/${selectedRepo?.repo_name || ""}`,
        `- Task Type: ${selectedTask.task_type || "feature"}`,
        `- Base Commit: ${selectedTask.starting_commit_sha}`,
        "",
        "## Problem Statement",
        selectedTask.problem_statement,
        "",
        "## Requirements",
        ...(selectedTask.requirements || []).map(
          (r, i) => `${i + 1}. ${r.id}: ${r.description}${r.target_file ? ` (${r.target_file})` : ""}`,
        ),
        "",
        "## Acceptance Criteria",
        ...(selectedTask.acceptance_criteria || []).map(
          (c) => `- ${c.id} [${c.verification_type}]: ${c.criterion}`,
        ),
      ].join("\n")
    : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Task Sets & Variation Matrix"
        description="Main Track 1 pipeline flow: generate 5 substantively distinct feature and behavior-change Harbor 0.25.x tasks for a pinned starter commit."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={validatedCount === 5 ? "success" : "ember"}>
              {validatedCount} of 5 validated
            </Badge>
            <Button
              variant="primary"
              loading={createSetMutation.isPending}
              disabled={!canMutate || !selectedRepo || !baselineVerified}
              title={
                !selectedRepo
                  ? "Connect an eligible starter repository first"
                  : !baselineVerified
                    ? "Commit baseline not verified"
                    : "Generate 5-task variation matrix set"
              }
              onClick={() => createSetMutation.mutate()}
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.6} />
              <span>Generate task set</span>
            </Button>
          </div>
        }
      />

      {/* Context Strip: Selected Repo + Commit + Task Set Selector */}
      <Card>
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-4">
          <div>
            <div className="mb-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              Starter Repository
            </div>
            {eligibleReadyRepos.length > 0 ? (
              <Select
                aria-label="Select starter repository"
                value={selectedRepoId}
                onChange={(nextRepo) => {
                  setActiveRepoId(nextRepo);
                  updateSelection({ repo: nextRepo, set: "", task: "", commit: "" });
                }}
                options={eligibleReadyRepos.map((r) => ({
                  value: r.id,
                  label: `${r.owner_name}/${r.repo_name}`,
                  description: r.baseline_verified ? "Baseline verified" : "Baseline unverified",
                }))}
              />
            ) : (
              <div className="text-[13px] text-ink-tertiary">No ready starter repository connected.</div>
            )}
          </div>

          <div>
            <div className="mb-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              Base Commit (base_commit)
            </div>
            <div className="flex items-center gap-2 font-mono text-[12px] text-ink-primary">
              <span className="truncate">{activeCommitSha || "Unresolved"}</span>
              {activeCommitSha ? <CopyButton value={activeCommitSha} label="Copy SHA" /> : null}
            </div>
          </div>

          <div>
            <div className="mb-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              Task Set Batch
            </div>
            {taskSets.length > 0 ? (
              <Select
                aria-label="Select task set"
                value={activeSet?.id || ""}
                onChange={(nextSetId) => updateSelection({ set: nextSetId, task: "" })}
                options={taskSets.map((s) => ({
                  value: s.id,
                  label: `${s.id.slice(0, 8)} (${s.target_count} tasks)`,
                  description: `Commit ${shortSha(s.base_commit_sha)}`,
                }))}
              />
            ) : (
              <div className="text-[13px] text-ink-tertiary">No task set generated yet.</div>
            )}
          </div>

          <div className="flex flex-col justify-center">
            <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              Baseline Gate
            </div>
            <div className="mt-1 flex items-center gap-2">
              {baselineVerified ? (
                <Badge tone="success">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Baseline Verified</span>
                </Badge>
              ) : (
                <Badge tone="warning">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Commit baseline not verified</span>
                </Badge>
              )}
            </div>
          </div>
        </div>
      </Card>

      {generationError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3.5 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.6} />
          <div>{generationError}</div>
        </div>
      ) : null}

      {!baselineVerified && selectedRepo ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-warning/40 bg-warning-soft/45 p-3.5 text-[13px] text-ink-primary"
        >
          <span>
            Task generation is locked until Docker baseline build and existing tests pass for this commit.
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate(`/app/repositories?repo=${encodeURIComponent(selectedRepo.id)}`)}
          >
            <span>Go to Repositories & Verify Baseline</span>
          </Button>
        </div>
      ) : null}

      {/* Variation Matrix Table */}
      <Card>
        <CardHeader
          title="Variation Matrix (5 Substantively Distinct Tasks)"
          description="Each slot enforces a distinct behavior change, ruleset, component interaction, and target fileset."
          action={
            activeSet ? (
              <Badge tone="neutral">
                Config Hash: {activeSet.run_config_hash.slice(0, 12)}
              </Badge>
            ) : null
          }
        />
        <div className="p-5">
          {taskSetsQuery.isLoading || taskSetDetailQuery.isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : !activeSet || setTasks.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" strokeWidth={1.5} />}
              title="No task set generated for this starter commit"
              description={
                !selectedRepo
                  ? "Connect a starter repository and verify its Docker baseline first, then generate a 5-task set."
                  : "Verify the starter commit baseline on Repositories, then click Generate task set above."
              }
              action={
                !selectedRepo ? (
                  <Button variant="secondary" size="sm" onClick={() => navigate("/app/repositories")}>
                    <span>Connect a starter repository</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    <th scope="col" className="py-2.5 pr-3">Task</th>
                    <th scope="col" className="py-2.5 pr-3">Behaviour Change / Type</th>
                    <th scope="col" className="py-2.5 pr-3">Rules / Axis</th>
                    <th scope="col" className="py-2.5 pr-3">Interactions</th>
                    <th scope="col" className="py-2.5 pr-3">Files Touched</th>
                    <th scope="col" className="py-2.5 pr-3">Similarity</th>
                    <th scope="col" className="py-2.5">Gate Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {setTasks.map((t, idx) => {
                    const rowMeta = (activeSet.variation_matrix || []).find(
                      (m) => m.task_id === t.id,
                    );
                    const isSelected = selectedTask?.id === t.id;
                    const simScore = t.duplicate_check?.max_similarity;
                    const isDup = Boolean(
                      t.duplicate_check?.is_potential_duplicate ||
                        (t.quality_gate_report?.similar_task_conflicts?.length ?? 0) > 0,
                    );
                    const gateLabel = t.quality_gate_status || "pending";

                    return (
                      <tr
                        key={t.id}
                        onClick={() => updateSelection({ task: t.id })}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-surface-2" : "hover:bg-surface-2/50"
                        }`}
                      >
                        <td className="py-3 pr-3 align-top">
                          <div className="font-medium text-ink-primary">
                            {idx + 1}. {t.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <StatusChip status={t.status} />
                            {isDup ? (
                              <Badge tone="danger">Duplicate conflict</Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 pr-3 align-top">
                          <Badge tone={t.task_type === "behavior_change" ? "brass" : "info"}>
                            {t.task_type === "behavior_change" ? "Behavior Change" : "Feature"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-3 align-top font-mono text-[12px] text-ink-secondary">
                          {rowMeta?.axis || t.variation_key || "Custom"}
                        </td>
                        <td className="py-3 pr-3 align-top text-[12.5px] text-ink-secondary">
                          {rowMeta?.interaction_scope || "Core module behavior"}
                        </td>
                        <td className="py-3 pr-3 align-top font-mono text-[11.5px] text-ink-secondary">
                          {(rowMeta?.target_files || []).join(", ") ||
                            t.requirements
                              .map((r) => r.target_file)
                              .filter(Boolean)
                              .join(", ") ||
                            "N/A"}
                        </td>
                        <td className="py-3 pr-3 align-top font-mono text-[12px] tabular-nums text-ink-secondary">
                          {typeof simScore === "number" ? simScore.toFixed(2) : "0.00"}
                        </td>
                        <td className="py-3 align-top">
                          <Badge
                            tone={
                              gateLabel === "passed"
                                ? "success"
                                : gateLabel === "failed"
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {gateLabel}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {/* Task Detail Tabs Inspector */}
      {selectedTask ? (
        <Card>
          <CardHeader
            title={`Task Inspector - ${selectedTask.title}`}
            description={`Base Commit: ${selectedTask.starting_commit_sha}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {canMutate ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={runGatesMutation.isPending}
                      onClick={() => runGatesMutation.mutate(selectedTask.id)}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Run Quality Gates</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={runUpstreamMutation.isPending}
                      onClick={() => runUpstreamMutation.mutate(selectedTask.id)}
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Upstream Check</span>
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/app/validations/${selectedTask.id}?repo=${encodeURIComponent(selectedRepoId)}&task=${encodeURIComponent(selectedTask.id)}`,
                    )
                  }
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  <span>Open Validation Center</span>
                </Button>
              </div>
            }
          />

          {/* Duplicate / Quality Rejection Callout with Real Reason */}
          {(selectedTask.quality_gate_report && !selectedTask.quality_gate_report.passed) ||
          selectedTask.duplicate_check?.is_potential_duplicate ? (
            <div className="border-b border-border bg-danger-soft/40 px-5 py-3 text-[13px] text-ink-primary">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <div className="space-y-1">
                  <div className="font-medium">Quality or Duplicate Rejection Reason</div>
                  {(selectedTask.quality_gate_report?.notes || []).map((note, idx) => (
                    <div key={idx} className="text-ink-secondary">
                      {note}
                    </div>
                  ))}
                  {selectedTask.duplicate_check?.is_potential_duplicate ? (
                    <div className="text-ink-secondary">
                      Similarity score {selectedTask.duplicate_check.max_similarity}:{" "}
                      {(selectedTask.duplicate_check.variation_suggestions || []).join(" ")}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {/* 7-Tab Navigation Bar */}
          <div className="flex flex-wrap gap-1 border-b border-border px-5 pt-3">
            {DETAIL_TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => updateSelection({ tab: t.key })}
                  className={`border-b-2 px-3 py-2 font-mono text-[12px] font-medium transition-colors ${
                    active
                      ? "border-ember text-ink-primary"
                      : "border-transparent text-ink-tertiary hover:text-ink-primary"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="p-5">
            {activeTab === "instruction" ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-[8px] border border-ember/40 bg-ember-soft/40 p-3 text-[13px] text-ink-primary">
                  <Eye className="mt-0.5 h-4 w-4 shrink-0 text-ember-text" strokeWidth={1.6} />
                  <span>
                    <strong>Agent visibility rule:</strong>{" "}
                    <span className="font-mono">instruction.md</span> is the{" "}
                    <strong>only file visible</strong> to the evaluated AI system. No reference patch or hidden test code is exposed here.
                  </span>
                </div>
                <pre className="whitespace-pre-wrap rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12.5px] leading-relaxed text-ink-primary">
                  {previewFilesMap["instruction.md"] || fallbackInstruction}
                </pre>
              </div>
            ) : activeTab === "solution" ? (
              <div className="space-y-4">
                {!latestImpl ? (
                  <EmptyState
                    icon={<Layers className="h-5 w-5" strokeWidth={1.5} />}
                    title="Solution not generated yet"
                    description="Author or generate a reference implementation for this task in Solution & Tests."
                    action={
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          navigate(
                            `/app/implementations/${selectedTask.id}?repo=${encodeURIComponent(selectedRepoId)}`,
                          )
                        }
                      >
                        <span>Open Solution & Tests</span>
                      </Button>
                    }
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] text-ink-secondary">
                        Changed files: {(latestImpl.changed_files || []).join(", ") || "None"}
                      </span>
                      <Timestamp value={latestImpl.created_at} prefix="Updated " />
                    </div>
                    <UnifiedDiffViewer
                      diffText={previewFilesMap["solution/patch.diff"] || latestImpl.patch_diff}
                    />
                    {previewFilesMap["solution/solve.sh"] ? (
                      <div>
                        <div className="mb-1.5 font-mono text-[11px] uppercase text-ink-tertiary">
                          solution/solve.sh
                        </div>
                        <pre className="rounded-[8px] border border-border bg-canvas p-3 font-mono text-[12px] text-ink-secondary">
                          {previewFilesMap["solution/solve.sh"]}
                        </pre>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : activeTab === "tests" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[12px] font-semibold text-ink-primary">
                        fail_to_pass.json
                      </span>
                      <Badge tone="neutral">
                        {(failToPassObj.tests || []).length} real test(s)
                      </Badge>
                    </div>
                    {!failToPassObj.derived_from_real_run ? (
                      <p className="text-[12.5px] text-ink-tertiary">
                        Pending real Harbor execution. Candidate test files:{" "}
                        {(failToPassObj.candidate_test_files || latestImpl?.test_files || []).join(", ") || "None yet"}
                      </p>
                    ) : (
                      <ul className="space-y-1 font-mono text-[12px] text-ink-secondary">
                        {(failToPassObj.tests || []).map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[12px] font-semibold text-ink-primary">
                        pass_to_pass.json
                      </span>
                      <Badge tone="neutral">
                        {(passToPassObj.tests || []).length} regression test(s)
                      </Badge>
                    </div>
                    {!passToPassObj.derived_from_real_run ? (
                      <p className="text-[12.5px] text-ink-tertiary">
                        Pending real baseline and solution execution. Candidate files:{" "}
                        {(passToPassObj.candidate_test_files || []).slice(0, 8).join(", ") || "None discovered yet"}
                      </p>
                    ) : (
                      <ul className="space-y-1 font-mono text-[12px] text-ink-secondary">
                        {(passToPassObj.tests || []).map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {latestImpl?.test_patch_diff ? (
                  <div>
                    <div className="mb-1.5 font-mono text-[11px] uppercase text-ink-tertiary">
                      Feature Test Diff (tests/feature.patch)
                    </div>
                    <UnifiedDiffViewer
                      diffText={previewFilesMap["tests/feature.patch"] || latestImpl.test_patch_diff}
                    />
                  </div>
                ) : (
                  <div className="rounded-[8px] border border-border bg-surface-2/40 p-3 text-[13px] text-ink-tertiary">
                    Feature tests not generated yet.
                  </div>
                )}
              </div>
            ) : activeTab === "environment" ? (
              previewFilesMap["environment/Dockerfile"] ? (
                <pre className="overflow-auto rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12px] text-ink-primary">
                  {previewFilesMap["environment/Dockerfile"]}
                </pre>
              ) : (
                <div className="text-[13px] text-ink-tertiary">
                  Not generated yet (author solution and tests to build the full Harbor Dockerfile preview).
                </div>
              )
            ) : activeTab === "task_toml" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-ember/40 bg-ember-soft/35 p-3">
                  <div className="font-mono text-[12px] text-ink-primary">
                    <span className="text-ink-tertiary">Highlighted base_commit: </span>
                    <span className="font-semibold text-ember-text">
                      {selectedTask.starting_commit_sha}
                    </span>
                  </div>
                  <CopyButton value={selectedTask.starting_commit_sha} label="Copy base_commit" />
                </div>
                {previewFilesMap["task.toml"] ? (
                  <pre className="overflow-auto rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12px] text-ink-primary">
                    {previewFilesMap["task.toml"]}
                  </pre>
                ) : (
                  <div className="text-[13px] text-ink-tertiary">
                    Not generated yet. Add implementation and tests to inspect full Harbor task.toml.
                  </div>
                )}
              </div>
            ) : activeTab === "validation" ? (
              latestVal ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusChip status={latestVal.overall_state} />
                    <Badge tone="neutral">
                      nop reward: {formatHarborReward(latestVal.harbor_nop_reward)}
                    </Badge>
                    <Badge tone="neutral">
                      oracle reward: {formatHarborReward(latestVal.harbor_oracle_reward)}
                    </Badge>
                    {latestVal.is_flaky !== null && latestVal.is_flaky !== undefined ? (
                      <Badge tone={latestVal.is_flaky ? "danger" : "success"}>
                        {latestVal.is_flaky ? "Flaky" : "Deterministic"}
                      </Badge>
                    ) : null}
                  </div>
                  {latestVal.error_summary ? (
                    <p className="text-[13px] text-ink-secondary">{latestVal.error_summary}</p>
                  ) : null}
                </div>
              ) : (
                <div className="text-[13px] text-ink-tertiary">
                  No Harbor validation run recorded yet for this task.
                </div>
              )
            ) : (
              <div className="space-y-4">
                {(() => {
                  const report = qualityResult || selectedTask.quality_gate_report;
                  return report ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        { name: "Hermetic Tests", ok: report.hermetic_ok },
                        { name: "Instruction Alignment", ok: report.instruction_alignment_ok },
                        { name: "Feature Scope", ok: report.scope_ok },
                        { name: "Behavioral Uniqueness", ok: report.behavioral_uniqueness_ok },
                      ].map((g) => (
                        <div
                          key={g.name}
                          className="flex items-center justify-between rounded-[8px] border border-border bg-surface-2/70 p-3 text-[13px]"
                        >
                          <span className="text-ink-primary">{g.name}</span>
                          {g.ok ? (
                            <CheckCircle2 className="h-4 w-4 text-verified" />
                          ) : (
                            <XCircle className="h-4 w-4 text-danger" />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[13px] text-ink-tertiary">
                      Click Run Quality Gates above to record gate evidence.
                    </div>
                  );
                })()}

                {upstreamResult ? (
                  <div className="rounded-[8px] border border-border bg-surface-2/60 p-3.5 text-[13px]">
                    <div className="flex items-center gap-2 font-mono text-[12px]">
                      <span className="text-ink-tertiary">Upstream novelty status:</span>
                      <Badge
                        tone={
                          upstreamResult.status === "novel"
                            ? "success"
                            : upstreamResult.status === "already_exists_upstream"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {upstreamResult.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-ink-secondary">{upstreamResult.notes}</p>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
