import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  CopyCheck,
  ListChecks,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  XCircle,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import type {
  AcceptanceCriterionItem,
  Repository,
  RequirementItem,
  TaskOpportunity,
  TaskRecord,
} from "../types/api";
import {
  AutoResizeTextarea,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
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
import { shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

export function TaskStudioPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { activeRepoId } = usePreferences();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [confirmDupGenerateOpen, setConfirmDupGenerateOpen] = useState(false);

  const selectedTaskId = searchParams.get("task");
  const setSelectedTaskId = (taskId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (taskId) {
      next.set("task", taskId);
    } else {
      next.delete("task");
    }
    setSearchParams(next, { replace: true });
  };

  // Generation constraints
  const [customTitle, setCustomTitle] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [maxFiles, setMaxFiles] = useState(4);
  const [requireRegressionTests, setRequireRegressionTests] = useState(true);
  const [preservePublicApi, setPreservePublicApi] = useState(true);
  const [customInstructions, setCustomInstructions] = useState("");

  // Editable task state
  const [editTitle, setEditTitle] = useState("");
  const [editStatement, setEditStatement] = useState("");
  const [editRequirements, setEditRequirements] = useState<RequirementItem[]>([]);
  const [editCriteria, setEditCriteria] = useState<AcceptanceCriterionItem[]>([]);
  const [reviewNotes, setReviewNotes] = useState("");
  const [manualFixReason, setManualFixReason] = useState("");
  const [savedManualFixIds, setSavedManualFixIds] = useState<Record<string, boolean>>({});

  const {
    data: repositories,
    isLoading: reposLoading,
    isError: reposIsError,
    error: reposError,
    refetch: refetchRepos,
    isFetching: reposFetching,
  } = useQuery({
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

  const {
    data: opportunities,
    isLoading: oppsLoading,
    isError: oppsIsError,
    error: oppsError,
    refetch: refetchOpps,
    isFetching: oppsFetching,
  } = useQuery({
    queryKey: ["opportunities", selectedRepoId],
    queryFn: () => apiFetch<TaskOpportunity[]>(`/repositories/${selectedRepoId}/opportunities`),
    enabled: Boolean(selectedRepoId),
  });

  const {
    data: tasks,
    isLoading: tasksLoading,
    isError: tasksIsError,
    error: tasksError,
    refetch: refetchTasks,
    isFetching: tasksFetching,
  } = useQuery({
    queryKey: ["tasks", selectedRepoId],
    queryFn: () => apiFetch<TaskRecord[]>(`/tasks?repository_id=${selectedRepoId}`),
    enabled: Boolean(selectedRepoId),
  });

  const selectedTask = useMemo(
    () => (tasks || []).find((t) => t.id === selectedTaskId) || (tasks || [])[0] || null,
    [tasks, selectedTaskId],
  );

  useEffect(() => {
    if (selectedTask) {
      setEditTitle(selectedTask.title);
      setEditStatement(selectedTask.problem_statement);
      setEditRequirements(selectedTask.requirements);
      setEditCriteria(selectedTask.acceptance_criteria);
      setReviewNotes(selectedTask.review_notes || "");
    }
  }, [selectedTask]);

  const discoverMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskOpportunity[]>(`/repositories/${selectedRepoId}/opportunities/discover`, {
        method: "POST",
        body: JSON.stringify({ mode: "auto", max_opportunities: 5 }),
      }),
    onSuccess: (items) => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["opportunities", selectedRepoId] });
      toast.success(
        "Opportunities discovered",
        `${items.length} task candidates extracted from AST analysis.`,
      );
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to discover opportunities");
      setStudioError(msg);
      toast.error("Discovery failed", msg);
    },
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskRecord>("/tasks/generate", {
        method: "POST",
        body: JSON.stringify({
          repository_id: selectedRepoId,
          opportunity_id: selectedOppId,
          custom_title: customTitle.trim() ? customTitle.trim() : null,
          mode: "auto",
          constraints: {
            difficulty,
            max_files: maxFiles,
            require_regression_tests: requireRegressionTests,
            preserve_public_api: preservePublicApi,
            custom_instructions: customInstructions.trim(),
          },
        }),
      }),
    onSuccess: (created) => {
      setStudioError(null);
      setSelectedTaskId(created.id);
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
      queryClient.invalidateQueries({ queryKey: ["opportunities", selectedRepoId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success("Task specification synthesized", created.title);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to generate task");
      setStudioError(msg);
      toast.error("Generation failed", msg);
    },
  });

  const saveTaskMutation = useMutation({
    mutationFn: async () => {
      const updated = await apiFetch<TaskRecord>(`/tasks/${selectedTask!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle,
          problem_statement: editStatement,
          requirements: editRequirements,
          acceptance_criteria: editCriteria,
        }),
      });
      if (selectedTask?.task_set_id && manualFixReason.trim().length >= 5) {
        await apiFetch(`/task-sets/${selectedTask.task_set_id}/manual-fixes`, {
          method: "POST",
          body: JSON.stringify({
            task_id: selectedTask.id,
            stage: "instruction",
            fix_type: "manual_spec_edit",
            description: manualFixReason.trim(),
          }),
        });
      }
      return updated;
    },
    onSuccess: (updated) => {
      setStudioError(null);
      setSavedManualFixIds((prev) => ({ ...prev, [updated.id]: true }));
      setManualFixReason("");
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
      if (updated.task_set_id) {
        queryClient.invalidateQueries({ queryKey: ["task-set-declarations", updated.task_set_id] });
      }
      toast.success("instruction.md saved", "Manual fix logged and task contract persisted.");
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to save instruction.md changes");
      setStudioError(msg);
      toast.error("Save failed", msg);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: "approve" | "reject") =>
      apiFetch<TaskRecord>(`/tasks/${selectedTask!.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, review_notes: reviewNotes }),
      }),
    onSuccess: (_data, decision) => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success(
        decision === "approve" ? "Task approved" : "Task rejected",
        decision === "approve"
          ? "Ready for reference implementation."
          : "Marked rejected in audit log.",
      );
      setConfirmRejectOpen(false);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to submit review");
      setStudioError(msg);
      toast.error("Review submission failed", msg);
    },
  });

  const dupCheckMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskRecord>(`/tasks/${selectedTask!.id}/duplicate-check`, {
        method: "POST",
      }),
    onSuccess: () => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
      toast.success("Duplicate check complete", "Similarity score updated.");
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Duplicate check failed");
      setStudioError(msg);
      toast.error("Duplicate check failed", msg);
    },
  });

  const selectedOpp = useMemo(
    () => (opportunities || []).find((o) => o.id === selectedOppId) || null,
    [opportunities, selectedOppId],
  );
  const plannedTitle = (customTitle.trim() || selectedOpp?.title || "").trim();
  const matchingOpenDraft = useMemo(() => {
    if (!plannedTitle || !tasks?.length) return null;
    const norm = plannedTitle.toLowerCase();
    return (
      tasks.find((t) => t.status === "draft" && t.title.trim().toLowerCase() === norm) || null
    );
  }, [plannedTitle, tasks]);

  const handleRequestGenerate = () => {
    if (matchingOpenDraft) {
      setConfirmDupGenerateOpen(true);
      return;
    }
    generateMutation.mutate();
  };

  const difficultyOptions = [
    { value: "easy", label: "easy" },
    { value: "medium", label: "medium" },
    { value: "hard", label: "hard" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Task Studio"
        description={
          selectedRepo
            ? `Single-task inspector and custom authoring workbench for ${selectedRepo.owner_name}/${selectedRepo.repo_name} (${shortSha(selectedRepo.resolved_commit_sha)}). Use Task Sets for the primary 5-task batch workflow.`
            : "Single-task inspector and custom authoring workbench (secondary to Task Sets for reviewing or editing one task)."
        }
        actions={
          canMutate && selectedRepoId ? (
            <Button
              variant="secondary"
              onClick={() => discoverMutation.mutate()}
              disabled={discoverMutation.isPending}
            >
              <Sparkles className="h-4 w-4 text-ember-text" strokeWidth={1.5} />
              <span>{discoverMutation.isPending ? "Discovering..." : "Discover Opportunities"}</span>
            </Button>
          ) : null
        }
      />

      {studioError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
          <span>{studioError}</span>
        </div>
      ) : null}

      {reposLoading ? (
        <Skeleton className="h-56 w-full" />
      ) : reposIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load repositories"
            message={humanizeApiError(reposError, "Failed to load repositories")}
            onRetry={() => refetchRepos()}
            retrying={reposFetching}
          />
        </Card>
      ) : !selectedRepoId ? (
        <Card className="p-6">
          <EmptyState
            icon={<ListChecks className="h-5 w-5" strokeWidth={1.5} />}
            title="Connect a starter repository"
            description="Connect a starter repository on Repositories and generate a task set first, or author an individual task once a baseline passes."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left column: Scored Opportunities & Constraints */}
          <div className="space-y-6 xl:col-span-5">
            <Card>
              <CardHeader
                title="Scored Feature Opportunities"
                description="Grounded in AST, public API symbol, and test-gap analysis"
              />
              <div className="max-h-96 space-y-3 overflow-y-auto p-4">
                {oppsLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : oppsIsError ? (
                  <ErrorState
                    title="Unable to load opportunities"
                    message={humanizeApiError(oppsError, "Failed to load opportunities")}
                    onRetry={() => refetchOpps()}
                    retrying={oppsFetching}
                  />
                ) : !opportunities || opportunities.length === 0 ? (
                  <EmptyState
                    icon={<Sparkles className="h-5 w-5" strokeWidth={1.5} />}
                    title="No opportunities discovered yet"
                    description="Run Static Analysis in Code Explorer first, then click Discover Opportunities above."
                  />
                ) : (
                  opportunities.map((opp) => {
                    const isPicked = selectedOppId === opp.id;
                    return (
                      <button
                        key={opp.id}
                        type="button"
                        onClick={() => setSelectedOppId(isPicked ? null : opp.id)}
                        className={`w-full rounded-[8px] border p-3.5 text-left transition-colors duration-150 ${
                          isPicked
                            ? "border-ember bg-surface-3"
                            : "border-border bg-surface-2 hover:border-border-strong"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[14px] font-semibold text-ink-primary">
                            {opp.title}
                          </span>
                          <Badge tone="info">Score {opp.score.toFixed(1)}</Badge>
                        </div>
                        <p className="mt-1.5 text-[13px] leading-[20px] text-ink-secondary">
                          {opp.rationale}
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">{opp.category}</Badge>
                          {opp.constraints_json?.generation_source ? (
                            <Badge tone="neutral">{opp.constraints_json.generation_source}</Badge>
                          ) : null}
                          {opp.target_files.map((tf) => (
                            <span
                              key={tf}
                              className="rounded-[4px] border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-tungsten"
                            >
                              {tf}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>

            {canMutate ? (
              <Card>
                <CardHeader
                  title="Task Generation Constraints"
                  description="Configure scope and synthesize a structured task specification"
                />
                <div className="space-y-4 p-4">
                  <div>
                    <label
                      htmlFor="custom-title"
                      className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                    >
                      Custom Title Override (Optional)
                    </label>
                    <Input
                      id="custom-title"
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder={
                        selectedOppId ? "Using selected opportunity title" : "Custom task title"
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="mb-1.5 block text-[13px] font-medium text-ink-secondary">
                        Difficulty
                      </span>
                      <Select
                        aria-label="Difficulty"
                        value={difficulty}
                        onChange={(v) => setDifficulty(v as "easy" | "medium" | "hard")}
                        options={difficultyOptions}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="max-files"
                        className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                      >
                        Max Files
                      </label>
                      <Input
                        id="max-files"
                        type="number"
                        min={1}
                        max={15}
                        value={maxFiles}
                        onChange={(e) => setMaxFiles(Number(e.target.value))}
                        className="font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 pt-1">
                    <Checkbox
                      className="flex w-full"
                      checked={requireRegressionTests}
                      onChange={setRequireRegressionTests}
                      label="Require regression tests"
                    />
                    <Checkbox
                      className="flex w-full"
                      checked={preservePublicApi}
                      onChange={setPreservePublicApi}
                      label="Preserve existing public API contracts"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="custom-instructions"
                      className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                    >
                      Additional Constraints (Optional)
                    </label>
                    <AutoResizeTextarea
                      id="custom-instructions"
                      minRows={2}
                      value={customInstructions}
                      onChange={(e) => setCustomInstructions(e.target.value)}
                      placeholder="Specify edge cases, error codes, or performance bounds..."
                    />
                  </div>

                  {matchingOpenDraft ? (
                    <div
                      role="status"
                      className="rounded-[8px] border border-warning/40 bg-warning-soft px-3 py-2.5 text-[12.5px] leading-5 text-ink-primary"
                    >
                      An open draft named <span className="font-medium">"{matchingOpenDraft.title}"</span>{" "}
                      already exists. Change the custom title or confirm before generating a duplicate.
                    </div>
                  ) : null}

                  <Button
                    className="w-full"
                    variant={selectedTask?.status === "draft" ? "secondary" : "primary"}
                    onClick={handleRequestGenerate}
                    disabled={generateMutation.isPending}
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                    <span>
                      {generateMutation.isPending
                        ? "Generating instruction.md..."
                        : "Generate instruction.md"}
                    </span>
                  </Button>
                </div>
              </Card>
            ) : null}
          </div>

          {/* Right column: Task List, Spec Editor, Duplicate Checks & Approval */}
          <div className="space-y-6 xl:col-span-7">
            <Card>
              <CardHeader
                title={`Generated Tasks (${tasks?.length ?? 0})`}
                description="Select a task to inspect, edit, check duplicates, or approve/reject"
              />
              <div className="p-4">
                {tasksLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : tasksIsError ? (
                  <ErrorState
                    title="Unable to load generated tasks"
                    message={humanizeApiError(tasksError, "Failed to load tasks")}
                    onRetry={() => refetchTasks()}
                    retrying={tasksFetching}
                  />
                ) : !tasks || tasks.length === 0 ? (
                  <EmptyState
                    icon={<ListChecks className="h-5 w-5" strokeWidth={1.5} />}
                    title="No tasks generated yet"
                    description="Pick an opportunity on the left and click Generate Task Specification."
                  />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {tasks.map((task) => {
                      const active = selectedTask?.id === task.id;
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => setSelectedTaskId(task.id)}
                          className={`flex items-center gap-2 rounded-[8px] border px-3 py-2 text-[13px] transition-colors duration-150 ${
                            active
                              ? "border-ember bg-surface-3 text-ink-primary"
                              : "border-border bg-surface-2 text-ink-secondary hover:text-ink-primary"
                          }`}
                        >
                          <span className="max-w-[220px] truncate font-medium">{task.title}</span>
                          <StatusChip status={task.status} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>

            {selectedTask ? (
              <>
                <Card>
                  <CardHeader
                    title="Duplicate & Variation Analysis"
                    description={`Checked against ${selectedTask.duplicate_check.checked_against_count ?? 0} existing task(s) in repository`}
                    action={
                      canMutate ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => dupCheckMutation.mutate()}
                          disabled={dupCheckMutation.isPending}
                        >
                          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>Re-check</span>
                        </Button>
                      ) : null
                    }
                  />
                  <div className="space-y-3 p-4 text-[14px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge
                        tone={
                          selectedTask.duplicate_check.is_potential_duplicate ? "danger" : "success"
                        }
                      >
                        {selectedTask.duplicate_check.is_potential_duplicate
                          ? "Potential Duplicate"
                          : "Distinct Task"}
                      </Badge>
                      <span className="font-mono text-[13px] tabular-nums text-ink-secondary">
                        Max Similarity:{" "}
                        {((selectedTask.duplicate_check.max_similarity ?? 0) * 100).toFixed(1)}%
                      </span>
                    </div>

                    {(selectedTask.duplicate_check.variation_suggestions || []).map((note, idx) => (
                      <p key={idx} className="flex items-start gap-2 text-[13px] text-ink-secondary">
                        <CopyCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember-text" strokeWidth={1.5} />
                        <span>{note}</span>
                      </p>
                    ))}

                    {(selectedTask.duplicate_check.similar_tasks || []).length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {selectedTask.duplicate_check.similar_tasks.map((sim) => (
                          <div
                            key={sim.task_id}
                            className="flex items-center justify-between rounded-[6px] border border-border bg-canvas px-3 py-2 font-mono text-[12px]"
                          >
                            <span className="truncate text-ink-primary">{sim.title}</span>
                            <span className="tabular-nums text-warning">
                              {(sim.similarity_score * 100).toFixed(0)}% overlap
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </Card>

                <Card>
                  <CardHeader
                    title="instruction.md Editor & Review"
                    description={
                      <>
                        Commit {shortSha(selectedTask.starting_commit_sha)} | Updated{" "}
                        <Timestamp value={selectedTask.updated_at} />
                      </>
                    }
                    action={
                      <div className="flex items-center gap-2">
                        {savedManualFixIds[selectedTask.id] ? (
                          <Badge tone="warning">Manual fix</Badge>
                        ) : null}
                        <StatusChip status={selectedTask.status} />
                      </div>
                    }
                  />
                  <div className="space-y-4 p-4">
                    <div>
                      <label
                        htmlFor="spec-title"
                        className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                      >
                        Title
                      </label>
                      <Input
                        id="spec-title"
                        type="text"
                        value={editTitle}
                        disabled={!canMutate}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="spec-statement"
                        className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                      >
                        Problem Statement
                      </label>
                      <AutoResizeTextarea
                        id="spec-statement"
                        minRows={4}
                        value={editStatement}
                        disabled={!canMutate}
                        onChange={(e) => setEditStatement(e.target.value)}
                      />
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[13px] font-medium text-ink-secondary">
                          Requirements ({editRequirements.length})
                        </span>
                      </div>
                      <div className="space-y-2">
                        {editRequirements.map((req, idx) => (
                          <div
                            key={req.id}
                            className="flex flex-col gap-1.5 rounded-[8px] border border-border bg-surface-2 p-3"
                          >
                            <div className="flex items-center justify-between font-mono text-[12px] text-ember-text">
                              <span>{req.id}</span>
                              {req.target_file ? (
                                <span className="text-ink-tertiary">{req.target_file}</span>
                              ) : null}
                            </div>
                            <AutoResizeTextarea
                              minRows={2}
                              aria-label={`Requirement ${req.id}`}
                              value={req.description}
                              disabled={!canMutate}
                              onChange={(e) => {
                                const next = [...editRequirements];
                                next[idx] = { ...req, description: e.target.value };
                                setEditRequirements(next);
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-2 block text-[13px] font-medium text-ink-secondary">
                        Acceptance Criteria ({editCriteria.length})
                      </span>
                      <div className="space-y-2">
                        {editCriteria.map((ac, idx) => (
                          <div
                            key={ac.id}
                            className="flex flex-col gap-1.5 rounded-[8px] border border-border bg-surface-2 p-3"
                          >
                            <div className="flex items-center justify-between font-mono text-[12px]">
                              <span className="text-verified">{ac.id}</span>
                              <span className="text-ink-tertiary">{ac.verification_type}</span>
                            </div>
                            <AutoResizeTextarea
                              minRows={2}
                              aria-label={`Acceptance criterion ${ac.id}`}
                              value={ac.criterion}
                              disabled={!canMutate}
                              onChange={(e) => {
                                const next = [...editCriteria];
                                next[idx] = { ...ac, criterion: e.target.value };
                                setEditCriteria(next);
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {canMutate ? (
                      <div className="space-y-3 border-t border-border pt-4">
                        <div>
                          <label
                            htmlFor="review-notes"
                            className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                          >
                            Review Notes
                          </label>
                          <Input
                            id="review-notes"
                            type="text"
                            value={reviewNotes}
                            onChange={(e) => setReviewNotes(e.target.value)}
                            placeholder="Optional rationale for approval or rejection"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="manual-fix-reason"
                            className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                          >
                            Manual Fix Reason (Required to Save Edits)
                          </label>
                          <Input
                            id="manual-fix-reason"
                            type="text"
                            value={manualFixReason}
                            onChange={(e) => setManualFixReason(e.target.value)}
                            placeholder="Explain why manual edits were applied to instruction.md"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => saveTaskMutation.mutate()}
                            disabled={saveTaskMutation.isPending || manualFixReason.trim().length < 5}
                            title={
                              manualFixReason.trim().length < 5
                                ? "Enter a manual fix reason (at least 5 characters) before saving edits"
                                : undefined
                            }
                          >
                            <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>{saveTaskMutation.isPending ? "Saving..." : "Save Manual Fix"}</span>
                          </Button>

                          <div className="flex items-center gap-2">
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => setConfirmRejectOpen(true)}
                              disabled={reviewMutation.isPending}
                            >
                              <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>Reject</span>
                            </Button>
                            <Button
                              size="sm"
                              variant={selectedTask.status === "draft" ? "primary" : "secondary"}
                              onClick={() => reviewMutation.mutate("approve")}
                              disabled={reviewMutation.isPending}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>Approve Task</span>
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </Card>
              </>
            ) : null}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmRejectOpen}
        title={selectedTask ? `Reject "${selectedTask.title}"?` : "Reject task?"}
        description="Rejecting records an audit review entry and prevents this task from proceeding to validation unless re-approved."
        confirmLabel="Reject task"
        danger
        busy={reviewMutation.isPending}
        onConfirm={() => reviewMutation.mutate("reject")}
        onCancel={() => setConfirmRejectOpen(false)}
      />

      <ConfirmDialog
        open={confirmDupGenerateOpen}
        title="Generate another draft with the same title?"
        description={
          matchingOpenDraft
            ? `An open draft titled "${matchingOpenDraft.title}" already exists in this repository. Continue anyway to create another draft specification?`
            : "An open draft with this title already exists."
        }
        confirmLabel="Generate draft anyway"
        busy={generateMutation.isPending}
        onConfirm={() => {
          setConfirmDupGenerateOpen(false);
          generateMutation.mutate();
        }}
        onCancel={() => setConfirmDupGenerateOpen(false)}
      />
    </div>
  );
}
