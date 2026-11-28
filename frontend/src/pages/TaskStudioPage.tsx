import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { apiFetch, ApiError } from "../lib/api";
import type {
  AcceptanceCriterionItem,
  Repository,
  RequirementItem,
  TaskOpportunity,
  TaskRecord,
} from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function TaskStudioPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);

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

  const { data: repositories, isLoading: reposLoading } = useQuery({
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

  const { data: opportunities, isLoading: oppsLoading } = useQuery({
    queryKey: ["opportunities", selectedRepoId],
    queryFn: () => apiFetch<TaskOpportunity[]>(`/repositories/${selectedRepoId}/opportunities`),
    enabled: Boolean(selectedRepoId),
  });

  const { data: tasks, isLoading: tasksLoading } = useQuery({
    queryKey: ["tasks", selectedRepoId],
    queryFn: () => apiFetch<TaskRecord[]>(`/tasks?repository_id=${selectedRepoId}`),
    enabled: Boolean(selectedRepoId),
  });

  const selectedTask = useMemo(
    () => (tasks || []).find((t) => t.id === selectedTaskId) || (tasks || [])[0] || null,
    [tasks, selectedTaskId]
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
    onSuccess: () => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["opportunities", selectedRepoId] });
    },
    onError: (err) => {
      setStudioError(err instanceof ApiError ? err.message : "Failed to discover opportunities");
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
    },
    onError: (err) => {
      setStudioError(err instanceof ApiError ? err.message : "Failed to generate task");
    },
  });

  const saveTaskMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskRecord>(`/tasks/${selectedTask!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle,
          problem_statement: editStatement,
          requirements: editRequirements,
          acceptance_criteria: editCriteria,
        }),
      }),
    onSuccess: () => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
    },
    onError: (err) => {
      setStudioError(err instanceof ApiError ? err.message : "Failed to save task changes");
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: "approve" | "reject") =>
      apiFetch<TaskRecord>(`/tasks/${selectedTask!.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, review_notes: reviewNotes }),
      }),
    onSuccess: () => {
      setStudioError(null);
      queryClient.invalidateQueries({ queryKey: ["tasks", selectedRepoId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      setStudioError(err instanceof ApiError ? err.message : "Failed to submit review");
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
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Task Generation Studio
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Discover codebase opportunities, configure task constraints, review specifications, and verify uniqueness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select repository"
            value={selectedRepoId}
            onChange={(e) => {
              setSelectedRepoId(e.target.value);
              setSelectedOppId(null);
              setSelectedTaskId(null);
            }}
            disabled={reposLoading || readyRepos.length === 0}
            className="rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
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

          {canMutate && selectedRepoId ? (
            <Button
              variant="secondary"
              onClick={() => discoverMutation.mutate()}
              disabled={discoverMutation.isPending}
            >
              <Sparkles className="h-4 w-4 text-accent" />
              <span>{discoverMutation.isPending ? "Discovering..." : "Discover Opportunities"}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {studioError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{studioError}</span>
        </div>
      ) : null}

      {!selectedRepoId ? (
        <Card className="p-6">
          <EmptyState
            icon={<ListChecks className="h-5 w-5" />}
            title="No ready repositories available"
            description="Ingest and analyze a repository first before generating feature-development tasks."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left column: Scored Opportunities & Constraints */}
          <div className="space-y-6 xl:col-span-5">
            <Card>
              <CardHeader
                title="Scored Feature Opportunities"
                description="Grounded in AST, endpoint, and test-gap analysis"
              />
              <div className="max-h-96 space-y-3 overflow-y-auto p-4">
                {oppsLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : !opportunities || opportunities.length === 0 ? (
                  <EmptyState
                    icon={<Sparkles className="h-5 w-5" />}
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
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          isPicked
                            ? "border-accent bg-elevated"
                            : "border-border bg-canvas/70 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">{opp.title}</span>
                          <Badge tone="info">Score {opp.score.toFixed(1)}</Badge>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                          {opp.rationale}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">{opp.category}</Badge>
                          {opp.constraints_json?.generation_source ? (
                            <Badge tone="neutral">{opp.constraints_json.generation_source}</Badge>
                          ) : null}
                          {opp.target_files.map((tf) => (
                            <span
                              key={tf}
                              className="rounded border border-slate-800 bg-surface px-1.5 py-0.5 font-mono text-[10px] text-sky-300"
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
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Custom Title Override (Optional)
                    </label>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder={selectedOppId ? "Using selected opportunity title" : "Custom task title"}
                      className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Difficulty
                      </label>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                        className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-slate-100 focus:border-accent focus:outline-none"
                      >
                        <option value="easy">easy</option>
                        <option value="medium">medium</option>
                        <option value="hard">hard</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Max Files
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={maxFiles}
                        onChange={(e) => setMaxFiles(Number(e.target.value))}
                        className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-slate-300">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={requireRegressionTests}
                        onChange={(e) => setRequireRegressionTests(e.target.checked)}
                      />
                      <span>Require regression tests</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={preservePublicApi}
                        onChange={(e) => setPreservePublicApi(e.target.checked)}
                      />
                      <span>Preserve existing public API contracts</span>
                    </label>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Additional Constraints (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={customInstructions}
                      onChange={(e) => setCustomInstructions(e.target.value)}
                      placeholder="Specify edge cases, error codes, or performance bounds..."
                      className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                    />
                  </div>

                  <Button
                    className="w-full"
                    onClick={() => generateMutation.mutate()}
                    disabled={generateMutation.isPending}
                  >
                    <Plus className="h-4 w-4" />
                    <span>
                      {generateMutation.isPending
                        ? "Generating Specification..."
                        : "Generate Task Specification"}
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
                ) : !tasks || tasks.length === 0 ? (
                  <EmptyState
                    icon={<ListChecks className="h-5 w-5" />}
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
                          className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                            active
                              ? "border-accent bg-elevated text-slate-100"
                              : "border-border bg-canvas text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          <span className="max-w-[220px] truncate font-medium">{task.title}</span>
                          <Badge tone={statusTone(task.status)}>{task.status}</Badge>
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
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Re-check</span>
                        </Button>
                      ) : null
                    }
                  />
                  <div className="space-y-3 p-4 text-xs">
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
                      <span className="font-mono text-slate-300">
                        Max Similarity:{" "}
                        {((selectedTask.duplicate_check.max_similarity ?? 0) * 100).toFixed(1)}%
                      </span>
                    </div>

                    {(selectedTask.duplicate_check.variation_suggestions || []).map((note, idx) => (
                      <p key={idx} className="flex items-start gap-2 text-slate-300">
                        <CopyCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                        <span>{note}</span>
                      </p>
                    ))}

                    {(selectedTask.duplicate_check.similar_tasks || []).length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {selectedTask.duplicate_check.similar_tasks.map((sim) => (
                          <div
                            key={sim.task_id}
                            className="flex items-center justify-between rounded border border-slate-800 bg-canvas px-3 py-1.5 font-mono text-[11px]"
                          >
                            <span className="truncate text-slate-200">{sim.title}</span>
                            <span className="text-amber-300">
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
                    title="Specification Editor & Review"
                    description={`Commit ${shortSha(selectedTask.starting_commit_sha)} | Updated ${formatTimestamp(selectedTask.updated_at)}`}
                    action={<Badge tone={statusTone(selectedTask.status)}>{selectedTask.status}</Badge>}
                  />
                  <div className="space-y-4 p-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">Title</label>
                      <input
                        type="text"
                        value={editTitle}
                        disabled={!canMutate}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 focus:border-accent focus:outline-none disabled:opacity-70"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Problem Statement
                      </label>
                      <textarea
                        rows={4}
                        value={editStatement}
                        disabled={!canMutate}
                        onChange={(e) => setEditStatement(e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs leading-relaxed text-slate-100 focus:border-accent focus:outline-none disabled:opacity-70"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-300">
                          Requirements ({editRequirements.length})
                        </span>
                      </div>
                      <div className="space-y-2">
                        {editRequirements.map((req, idx) => (
                          <div
                            key={req.id}
                            className="flex flex-col gap-1.5 rounded border border-slate-800 bg-canvas p-2.5"
                          >
                            <div className="flex items-center justify-between font-mono text-[11px] text-accent">
                              <span>{req.id}</span>
                              {req.target_file ? (
                                <span className="text-slate-400">{req.target_file}</span>
                              ) : null}
                            </div>
                            <input
                              type="text"
                              value={req.description}
                              disabled={!canMutate}
                              onChange={(e) => {
                                const next = [...editRequirements];
                                next[idx] = { ...req, description: e.target.value };
                                setEditRequirements(next);
                              }}
                              className="w-full rounded border border-slate-800 bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-accent focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-300">
                        Acceptance Criteria ({editCriteria.length})
                      </span>
                      <div className="space-y-2">
                        {editCriteria.map((ac, idx) => (
                          <div
                            key={ac.id}
                            className="flex flex-col gap-1.5 rounded border border-slate-800 bg-canvas p-2.5"
                          >
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span className="text-emerald-300">{ac.id}</span>
                              <span className="text-slate-400">{ac.verification_type}</span>
                            </div>
                            <input
                              type="text"
                              value={ac.criterion}
                              disabled={!canMutate}
                              onChange={(e) => {
                                const next = [...editCriteria];
                                next[idx] = { ...ac, criterion: e.target.value };
                                setEditCriteria(next);
                              }}
                              className="w-full rounded border border-slate-800 bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-accent focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {canMutate ? (
                      <div className="space-y-3 border-t border-border pt-4">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-300">
                            Review Notes
                          </label>
                          <input
                            type="text"
                            value={reviewNotes}
                            onChange={(e) => setReviewNotes(e.target.value)}
                            placeholder="Optional rationale for approval or rejection"
                            className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => saveTaskMutation.mutate()}
                            disabled={saveTaskMutation.isPending}
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>{saveTaskMutation.isPending ? "Saving..." : "Save Edits"}</span>
                          </Button>

                          <div className="flex items-center gap-2">
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => reviewMutation.mutate("reject")}
                              disabled={reviewMutation.isPending}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => reviewMutation.mutate("approve")}
                              disabled={reviewMutation.isPending}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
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
    </div>
  );
}
