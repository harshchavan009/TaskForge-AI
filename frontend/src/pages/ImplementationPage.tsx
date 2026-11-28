import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  FileDiff,
  Play,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { apiFetch, ApiError } from "../lib/api";
import type { ReferenceImplementation, TaskRecord } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { UnifiedDiffViewer } from "../components/diff/UnifiedDiffViewer";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function ImplementationPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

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

  const { data: tasks, isLoading: tasksLoading } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => apiFetch<TaskRecord[]>("/tasks"),
  });

  const eligibleTasks = useMemo(
    () => (tasks || []).filter((t) => t.status !== "rejected"),
    [tasks]
  );

  const selectedTaskId = taskId || eligibleTasks[0]?.id || "";
  const selectedTask = eligibleTasks.find((t) => t.id === selectedTaskId) || null;

  const { data: implementations, isLoading: implLoading } = useQuery({
    queryKey: ["implementations", selectedTaskId],
    queryFn: () => apiFetch<ReferenceImplementation[]>(`/tasks/${selectedTaskId}/implementations`),
    enabled: Boolean(selectedTaskId),
  });

  const latestImpl = implementations?.[0] || null;

  const implementMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<ReferenceImplementation>(`/tasks/${selectedTaskId}/implement`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrorBanner(null);
      setShowManualForm(false);
      queryClient.invalidateQueries({ queryKey: ["implementations", selectedTaskId] });
    },
    onError: (err) => {
      setErrorBanner(err instanceof ApiError ? err.message : "Implementation failed");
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
    setErrorBanner(null);
    implementMutation.mutate({
      generate_tests: false,
      manual_edits: [{ file_path: manualFilePath.trim(), content: manualFileContent }],
      manual_test_edits: manualTestPath.trim()
        ? [{ file_path: manualTestPath.trim(), content: manualTestContent }]
        : null,
      manual_summary: manualSummary.trim() || "Manual patch applied against isolated working copy.",
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Reference Implementation Workspace
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Generate or apply reference code and feature tests in isolated working copies, inspect unified diffs, and review static warnings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select task"
            value={selectedTaskId}
            onChange={(e) => navigate(`/app/implementations/${e.target.value}`)}
            disabled={tasksLoading || eligibleTasks.length === 0}
            className="max-w-xs rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {eligibleTasks.length === 0 ? (
              <option value="">No tasks available</option>
            ) : (
              eligibleTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title.slice(0, 48)} ({shortSha(t.starting_commit_sha)})
                </option>
              ))
            )}
          </select>

          {canMutate && selectedTask ? (
            <>
              <select
                aria-label="Select LLM provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as "openai" | "anthropic" | "gemini")}
                className="rounded-md border border-slate-700 bg-surface px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
              >
                <option value="openai">openai</option>
                <option value="anthropic">anthropic</option>
                <option value="gemini">gemini</option>
              </select>

              <Button onClick={handleRunAgent} disabled={implementMutation.isPending}>
                <Play className="h-4 w-4" />
                <span>{implementMutation.isPending ? "Implementing..." : "Run Implementation Agent"}</span>
              </Button>

              <Button
                variant="secondary"
                onClick={() => setShowManualForm((prev) => !prev)}
              >
                <Wrench className="h-4 w-4" />
                <span>Manual Edit</span>
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {canMutate && selectedTask ? (
        <label className="inline-flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={generateTests}
            onChange={(e) => setGenerateTests(e.target.checked)}
          />
          <span>Invoke Test Engineer Agent to author feature tests</span>
        </label>
      ) : null}

      {errorBanner ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{errorBanner}</span>
        </div>
      ) : null}

      {showManualForm && selectedTask ? (
        <Card>
          <CardHeader
            title="Apply Isolated Working-Copy File Edits"
            description="Creates a real unified diff against the pinned snapshot without modifying the original repository"
          />
          <form onSubmit={handleManualSubmit} className="space-y-4 p-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Target Source File Path
                </label>
                <input
                  type="text"
                  required
                  value={manualFilePath}
                  onChange={(e) => setManualFilePath(e.target.value)}
                  placeholder="src/module.py"
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Feature Test File Path (Optional)
                </label>
                <input
                  type="text"
                  value={manualTestPath}
                  onChange={(e) => setManualTestPath(e.target.value)}
                  placeholder="tests/test_feature.py"
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Updated Source File Contents
                </label>
                <textarea
                  rows={8}
                  required
                  value={manualFileContent}
                  onChange={(e) => setManualFileContent(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Feature Test File Contents (Optional)
                </label>
                <textarea
                  rows={8}
                  value={manualTestContent}
                  onChange={(e) => setManualTestContent(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Implementation Summary
              </label>
              <input
                type="text"
                value={manualSummary}
                onChange={(e) => setManualSummary(e.target.value)}
                placeholder="Describe changes made in this reference implementation"
                className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowManualForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={implementMutation.isPending}>
                {implementMutation.isPending ? "Generating Diff..." : "Apply and Compute Unified Diff"}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {tasksLoading || (selectedTaskId && implLoading) ? (
        <Skeleton className="h-72 w-full" />
      ) : !selectedTask ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileDiff className="h-5 w-5" />}
            title="No tasks available yet"
            description="Generate and approve a task in Task Studio before building a reference implementation."
          />
        </Card>
      ) : !latestImpl ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileDiff className="h-5 w-5" />}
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
                description={`Pinned commit ${shortSha(selectedTask.starting_commit_sha)} | Created ${formatTimestamp(latestImpl.created_at)}`}
                action={<Badge tone={statusTone(selectedTask.status)}>{selectedTask.status}</Badge>}
              />
              <div className="space-y-4 p-4">
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                  {latestImpl.implementation_summary}
                </p>

                <div className="space-y-2 border-t border-border pt-3">
                  <div className="text-xs font-medium text-slate-300">
                    Changed Implementation Files ({latestImpl.changed_files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {latestImpl.changed_files.map((f) => (
                      <span
                        key={f}
                        className="rounded border border-slate-800 bg-canvas px-2 py-0.5 font-mono text-[11px] text-sky-300"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="pt-1 text-xs font-medium text-slate-300">
                    Feature Test Files ({latestImpl.test_files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {latestImpl.test_files.length === 0 ? (
                      <span className="text-xs text-slate-500">None</span>
                    ) : (
                      latestImpl.test_files.map((f) => (
                        <span
                          key={f}
                          className="rounded border border-emerald-900/60 bg-emerald-950/30 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
                        >
                          {f}
                        </span>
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
              <div className="space-y-2 p-4">
                {latestImpl.review_warnings.length === 0 ? (
                  <p className="text-xs text-emerald-300">
                    No static syntax or security warnings detected.
                  </p>
                ) : (
                  latestImpl.review_warnings.map((w, idx) => (
                    <div
                      key={`${w.code}-${idx}`}
                      className="rounded border border-slate-800 bg-canvas p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-300">
                          {w.severity === "error" ? (
                            <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                          )}
                          {w.code}
                        </span>
                        <Badge tone={w.severity === "error" ? "danger" : "warning"}>
                          {w.severity}
                        </Badge>
                      </div>
                      <p className="mt-1 text-slate-300">{w.message}</p>
                      {w.file_path ? (
                        <p className="mt-1 font-mono text-[10px] text-slate-500">{w.file_path}</p>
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
                <div className="flex items-center gap-1 rounded-md border border-border bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setDiffTab("implementation")}
                    className={`rounded px-2.5 py-1 text-xs ${
                      diffTab === "implementation" ? "bg-elevated text-accent" : "text-slate-400"
                    }`}
                  >
                    Code Patch ({latestImpl.changed_files.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffTab("tests")}
                    className={`rounded px-2.5 py-1 text-xs ${
                      diffTab === "tests" ? "bg-elevated text-accent" : "text-slate-400"
                    }`}
                  >
                    Feature Tests ({latestImpl.test_files.length})
                  </button>
                </div>
              }
            />
            <div className="p-4">
              {diffTab === "implementation" ? (
                <UnifiedDiffViewer
                  diffText={latestImpl.patch_diff}
                  emptyMessage="No code patch diff generated."
                />
              ) : (
                <UnifiedDiffViewer
                  diffText={latestImpl.test_patch_diff}
                  emptyMessage="No feature test diff generated."
                />
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
