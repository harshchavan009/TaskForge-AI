import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  FileDiff,
  Play,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import type { ReferenceImplementation, TaskRecord } from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Textarea,
  Timestamp,
  useToast,
} from "../components/ui";
import { UnifiedDiffViewer } from "../components/diff/UnifiedDiffViewer";
import { StructuredErrorCard } from "../components/workflow/StructuredErrorCard";
import { shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

export function ImplementationPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const { activeRepoId } = usePreferences();
  const canMutate = user?.role === "admin" || user?.role === "engineer";
  const repoQuery = searchParams.get("repo") || activeRepoId;

  const [provider, setProvider] = useState<"openai" | "anthropic" | "gemini">("openai");
  const [generateTests, setGenerateTests] = useState(true);
  const [diffTab, setDiffTab] = useState<"implementation" | "tests">("implementation");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Manual file-edit submission mode (for offline/BYO patch authoring without LLM keys)
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualFilePath, setManualFilePath] = useState("");
  const [manualFileContent, setManualFileContent] = useState("");
  const [manualTestPath, setManualTestPath] = useState("");
  const [manualTestContent, setManualTestContent] = useState("");
  const [manualSummary, setManualSummary] = useState("");
  const [manualFixSavedForTask, setManualFixSavedForTask] = useState<Record<string, boolean>>({});

  const {
    data: tasks,
    isLoading: tasksLoading,
    isError: tasksIsError,
    error: tasksError,
    refetch: refetchTasks,
    isFetching: tasksFetching,
  } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const eligibleTasks = useMemo(
    () => (tasks || []).filter((t) => t.status !== "rejected"),
    [tasks],
  );

  const selectedTaskId = taskId || eligibleTasks[0]?.id || "";
  const selectedTask = eligibleTasks.find((t) => t.id === selectedTaskId) || null;

  const {
    data: implementations,
    isLoading: implLoading,
    isError: implIsError,
    error: implError,
    refetch: refetchImpl,
    isFetching: implFetching,
  } = useQuery({
    queryKey: ["implementations", selectedTaskId],
    queryFn: () => apiFetch<ReferenceImplementation[]>(`/tasks/${selectedTaskId}/implementations`),
    enabled: Boolean(selectedTaskId),
  });

  const latestImpl = implementations?.[0] || null;

  const implementMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const created = await apiFetch<ReferenceImplementation>(`/tasks/${selectedTaskId}/implement`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (payload.manual_edits && selectedTask?.task_set_id && manualSummary.trim().length >= 5) {
        await apiFetch(`/task-sets/${selectedTask.task_set_id}/manual-fixes`, {
          method: "POST",
          body: JSON.stringify({
            task_id: selectedTask.id,
            stage: "solution_tests",
            fix_type: "manual_patch",
            description: manualSummary.trim(),
          }),
        });
      }
      return created;
    },
    onSuccess: (created, variables) => {
      setErrorBanner(null);
      setShowManualForm(false);
      if (variables.manual_edits) {
        setManualFixSavedForTask((prev) => ({ ...prev, [selectedTaskId]: true }));
        setManualSummary("");
      }
      queryClient.invalidateQueries({ queryKey: ["implementations", selectedTaskId] });
      if (selectedTask?.task_set_id) {
        queryClient.invalidateQueries({ queryKey: ["task-set-declarations", selectedTask.task_set_id] });
      }
      toast.success("Reference implementation generated", `Artifact ${created.id.slice(0, 8)} ready.`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Implementation failed");
      setErrorBanner(msg);
      toast.error("Implementation failed", msg);
    },
  });

  const handleRunAgent = () => {
    setErrorBanner(null);
    implementMutation.mutate({
      provider,
      generate_tests: generateTests,
    });
  };

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (manualSummary.trim().length < 5) {
      setErrorBanner("A manual fix reason (at least 5 characters) is required for the Submission Kit audit log.");
      return;
    }
    setErrorBanner(null);
    implementMutation.mutate({
      generate_tests: false,
      manual_edits: [{ file_path: manualFilePath.trim(), content: manualFileContent }],
      manual_test_edits: manualTestPath.trim()
        ? [{ file_path: manualTestPath.trim(), content: manualTestContent }]
        : null,
      manual_summary: manualSummary.trim(),
    });
  };

  const taskOptions = eligibleTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 48),
    hint: shortSha(t.starting_commit_sha),
  }));

  const providerOptions = [
    { value: "openai", label: "OpenAI (server config)" },
    { value: "anthropic", label: "Anthropic (server config)" },
    { value: "gemini", label: "Gemini (server config)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Solution & Tests"
        description="Generate or manually author reference patches and feature tests in isolated working copies."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-72">
              <Select
                aria-label="Select task"
                value={selectedTaskId}
                onChange={(val) =>
                  navigate(
                    repoQuery
                      ? `/app/implementations/${val}?repo=${encodeURIComponent(repoQuery)}`
                      : `/app/implementations/${val}`,
                  )
                }
                options={taskOptions}
                disabled={tasksLoading || eligibleTasks.length === 0}
                placeholder="No tasks available"
              />
            </div>

            {canMutate && selectedTask ? (
              <>
                <div className="w-44">
                  <Select
                    aria-label="Select LLM provider"
                    value={provider}
                    onChange={(v) => setProvider(v as "openai" | "anthropic" | "gemini")}
                    options={providerOptions}
                  />
                </div>

                <Button
                  variant={showManualForm ? "secondary" : "primary"}
                  onClick={handleRunAgent}
                  disabled={implementMutation.isPending}
                >
                  <Play className="h-4 w-4" strokeWidth={1.5} />
                  <span>
                    {implementMutation.isPending ? "Implementing..." : "Run Implementation Agent"}
                  </span>
                </Button>

                <Button
                  variant="secondary"
                  onClick={() => setShowManualForm((prev) => !prev)}
                >
                  <Wrench className="h-4 w-4" strokeWidth={1.5} />
                  <span>Manual Edit</span>
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {canMutate && selectedTask ? (
        <div>
          <Checkbox
            checked={generateTests}
            onChange={setGenerateTests}
            label="Invoke Test Engineer Agent to author feature tests"
          />
        </div>
      ) : null}

      {errorBanner ? (
        <StructuredErrorCard
          error={errorBanner}
          taskId={selectedTask?.id}
          repoId={repoQuery}
          onRerun={canMutate && selectedTask ? handleRunAgent : undefined}
          rerunning={implementMutation.isPending}
        />
      ) : null}

      {showManualForm && selectedTask ? (
        <Card>
          <CardHeader
            title="Apply Isolated Working-Copy File Edits"
            description="Creates a real unified diff against the pinned snapshot without modifying the original repository"
          />
          <form onSubmit={handleManualSubmit} className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="manual-file-path"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Target Source File Path
                </label>
                <Input
                  id="manual-file-path"
                  type="text"
                  required
                  value={manualFilePath}
                  onChange={(e) => setManualFilePath(e.target.value)}
                  placeholder="src/module.py"
                  className="font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="manual-test-path"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Feature Test File Path (Optional)
                </label>
                <Input
                  id="manual-test-path"
                  type="text"
                  value={manualTestPath}
                  onChange={(e) => setManualTestPath(e.target.value)}
                  placeholder="tests/test_feature.py"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="manual-file-content"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Updated Source File Contents
                </label>
                <Textarea
                  id="manual-file-content"
                  rows={8}
                  required
                  value={manualFileContent}
                  onChange={(e) => setManualFileContent(e.target.value)}
                  className="font-mono text-[13px]"
                />
              </div>
              <div>
                <label
                  htmlFor="manual-test-content"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Feature Test File Contents (Optional)
                </label>
                <Textarea
                  id="manual-test-content"
                  rows={8}
                  value={manualTestContent}
                  onChange={(e) => setManualTestContent(e.target.value)}
                  className="font-mono text-[13px]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-impl-summary"
                className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
              >
                Manual Fix Reason (Required for Submission Kit)
              </label>
              <Input
                id="manual-impl-summary"
                type="text"
                required
                value={manualSummary}
                onChange={(e) => setManualSummary(e.target.value)}
                placeholder="Explain why manual patch or test edits were needed"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowManualForm(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={implementMutation.isPending || manualSummary.trim().length < 5}
                title={
                  manualSummary.trim().length < 5
                    ? "Enter a manual fix reason before applying"
                    : undefined
                }
              >
                {implementMutation.isPending
                  ? "Generating Diff..."
                  : "Apply Manual Fix & Compute Diff"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {tasksLoading || (selectedTaskId && implLoading) ? (
        <Skeleton className="h-72 w-full" />
      ) : tasksIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load tasks"
            message={humanizeApiError(tasksError, "Failed to load tasks")}
            onRetry={() => refetchTasks()}
            retrying={tasksFetching}
          />
        </Card>
      ) : !selectedTask ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileDiff className="h-5 w-5" strokeWidth={1.5} />}
            title="No tasks available yet"
            description="Generate and approve a task in Task Studio before building a reference implementation."
          />
        </Card>
      ) : implIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load reference implementations"
            message={humanizeApiError(implError, "Failed to load implementations")}
            onRetry={() => refetchImpl()}
            retrying={implFetching}
          />
        </Card>
      ) : !latestImpl ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileDiff className="h-5 w-5" strokeWidth={1.5} />}
            title="No reference implementation generated yet"
            description={`Run the Reference Implementation Agent or apply isolated edits for "${selectedTask.title}".`}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Implementation Summary"
                description={
                  <>
                    Pinned commit {shortSha(selectedTask.starting_commit_sha)} | Created{" "}
                    <Timestamp value={latestImpl.created_at} />
                  </>
                }
                action={
                  <div className="flex items-center gap-2">
                    {manualFixSavedForTask[selectedTask.id] ||
                    /manual/i.test(latestImpl.implementation_summary || "") ? (
                      <Badge tone="warning">Manual fix</Badge>
                    ) : null}
                    <StatusChip status={selectedTask.status} />
                  </div>
                }
              />
              <div className="space-y-4 p-5">
                <p className="whitespace-pre-line text-[14px] leading-[22px] text-ink-primary">
                  {latestImpl.implementation_summary}
                </p>

                <div className="space-y-2.5 border-t border-border pt-4">
                  <div className="text-[13px] font-medium text-ink-secondary">
                    Changed Implementation Files ({latestImpl.changed_files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {latestImpl.changed_files.map((f) => (
                      <Badge key={f} tone="info">
                        {f}
                      </Badge>
                    ))}
                  </div>
                  <div className="pt-1 text-[13px] font-medium text-ink-secondary">
                    Feature Test Files ({latestImpl.test_files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {latestImpl.test_files.length === 0 ? (
                      <span className="text-[13px] text-ink-tertiary">None</span>
                    ) : (
                      latestImpl.test_files.map((f) => (
                        <Badge key={f} tone="success">
                          {f}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title={`Review Warnings (${latestImpl.review_warnings.length})`}
                description="Static syntax and security scan findings"
              />
              <div className="space-y-2.5 p-5">
                {latestImpl.review_warnings.length === 0 ? (
                  <p className="text-[14px] text-verified">
                    No static syntax or security warnings detected.
                  </p>
                ) : (
                  latestImpl.review_warnings.map((w, idx) => (
                    <div
                      key={`${w.code}-${idx}`}
                      className="rounded-[8px] border border-border bg-surface-2 p-3 text-[13px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-warning">
                          {w.severity === "error" ? (
                            <ShieldAlert className="h-3.5 w-3.5 text-danger" strokeWidth={1.5} />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-warning" strokeWidth={1.5} />
                          )}
                          {w.code}
                        </span>
                        <Badge tone={w.severity === "error" ? "danger" : "warning"}>
                          {w.severity}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-ink-secondary">{w.message}</p>
                      {w.file_path ? (
                        <p className="mt-1 font-mono text-[11.5px] text-ink-tertiary">
                          {w.file_path}
                        </p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Unified Diff Viewer"
              description="Inspect line-by-line patch changes generated against the pinned snapshot"
              action={
                <div className="flex items-center gap-1 rounded-[8px] border border-border bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setDiffTab("implementation")}
                    className={`rounded-[6px] px-3 py-1 text-[13px] font-medium transition-colors ${
                      diffTab === "implementation"
                        ? "bg-surface-3 text-ember-text"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    Code Patch ({latestImpl.changed_files.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffTab("tests")}
                    className={`rounded-[6px] px-3 py-1 text-[13px] font-medium transition-colors ${
                      diffTab === "tests"
                        ? "bg-surface-3 text-ember-text"
                        : "text-ink-secondary hover:text-ink-primary"
                    }`}
                  >
                    Feature Tests ({latestImpl.test_files.length})
                  </button>
                </div>
              }
            />
            <div className="p-5">
              {diffTab === "implementation" ? (
                <UnifiedDiffViewer
                  diffText={latestImpl.patch_diff}
                  emptyMessage="No code patch diff generated."
                  patchFilename={`taskforge-impl-${selectedTask.id.slice(0, 8)}.patch`}
                />
              ) : (
                <UnifiedDiffViewer
                  diffText={latestImpl.test_patch_diff}
                  emptyMessage="No feature test diff generated."
                  patchFilename={`taskforge-tests-${selectedTask.id.slice(0, 8)}.patch`}
                />
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
