import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitCommitHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { apiFetch, ApiError } from "../lib/api";
import type { Repository } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatBytes, formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function RepositoriesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [githubUrl, setGithubUrl] = useState("");
  const [requestedRef, setRequestedRef] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const { data: repositories, isLoading, isError, error } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const ingestMutation = useMutation({
    mutationFn: (payload: { github_url: string; requested_ref: string | null }) =>
      apiFetch<Repository>("/repositories", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setGithubUrl("");
      setRequestedRef("");
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Failed to ingest repository");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiFetch<void>(`/repositories/${repoId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const handleIngest = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    ingestMutation.mutate({
      github_url: githubUrl.trim(),
      requested_ref: requestedRef.trim() ? requestedRef.trim() : null,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          Repository Workspace
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Connect public HTTPS GitHub repositories. TaskForge clones into an immutable snapshot and pins the exact commit SHA.
        </p>
      </div>

      {canMutate ? (
        <Card>
          <CardHeader
            title="Connect GitHub Repository"
            description="Only public https://github.com/<owner>/<repo> URLs are permitted."
          />
          <form onSubmit={handleIngest} className="space-y-4 p-4">
            {formError ? (
              <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label htmlFor="github-url" className="mb-1.5 block text-xs font-medium text-slate-300">
                  GitHub HTTPS URL
                </label>
                <input
                  id="github-url"
                  type="url"
                  required
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/pallets/flask"
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="git-ref" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Branch or Commit SHA (Optional)
                </label>
                <input
                  id="git-ref"
                  type="text"
                  value={requestedRef}
                  onChange={(e) => setRequestedRef(e.target.value)}
                  placeholder="main"
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end">
              <Button type="submit" disabled={ingestMutation.isPending}>
                <Plus className="h-4 w-4" />
                <span>{ingestMutation.isPending ? "Cloning Snapshot..." : "Clone and Capture SHA"}</span>
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Ingested Repositories"
          description="Immutable snapshots stored for downstream analysis and isolated task execution"
        />
        <div className="p-4">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : isError ? (
            <div className="flex items-center gap-2 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 text-red-400" />
              <span>{error instanceof Error ? error.message : "Failed to load repositories"}</span>
            </div>
          ) : !repositories || repositories.length === 0 ? (
            <EmptyState
              icon={<FolderGit2 className="h-5 w-5" />}
              title="No repositories connected yet"
              description="Submit a public GitHub repository URL above to create an immutable snapshot and inspect metadata."
            />
          ) : (
            <div className="space-y-3">
              {repositories.map((repo) => {
                const topLanguages = Object.entries(repo.languages).slice(0, 4);
                const manifests = repo.detected_metadata?.manifests || [];
                return (
                  <div
                    key={repo.id}
                    className="rounded-lg border border-border bg-canvas/70 p-4 transition-colors hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-semibold text-slate-100">
                            {repo.owner_name}/{repo.repo_name}
                          </span>
                          <Badge tone={statusTone(repo.status)}>{repo.status}</Badge>
                          <a
                            href={repo.github_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-accent"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>GitHub</span>
                          </a>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <GitCommitHorizontal className="h-3.5 w-3.5 text-accent" />
                            SHA: {repo.resolved_commit_sha ? shortSha(repo.resolved_commit_sha) : "unresolved"}
                          </span>
                          {repo.default_branch ? <span>Branch: {repo.default_branch}</span> : null}
                          <span>{repo.file_count} files</span>
                          <span>{formatBytes(repo.size_bytes)}</span>
                          <span>Added {formatTimestamp(repo.created_at)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {repo.status === "ready" ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => navigate(`/app/explorer/${repo.id}`)}
                          >
                            <FileCode2 className="h-3.5 w-3.5" />
                            <span>Explore</span>
                          </Button>
                        ) : null}
                        {canMutate ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteMutation.mutate(repo.id)}
                            disabled={deleteMutation.isPending}
                            aria-label={`Delete ${repo.owner_name}/${repo.repo_name}`}
                          >
                            <Trash2 className="h-4 w-4 text-slate-400 hover:text-red-400" />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {repo.error_message ? (
                      <div className="mt-3 flex items-start gap-2 rounded border border-red-900/70 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                        <span>{repo.error_message}</span>
                      </div>
                    ) : null}

                    {topLanguages.length > 0 || manifests.length > 0 || (repo.detected_metadata?.frameworks?.length ?? 0) > 0 ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                        {topLanguages.map(([lang, count]) => (
                          <span
                            key={lang}
                            className="rounded border border-slate-800 bg-surface px-2 py-0.5 font-mono text-[11px] text-slate-300"
                          >
                            {lang}: {count}
                          </span>
                        ))}
                        {(repo.detected_metadata?.frameworks || []).map((fw) => (
                          <span
                            key={fw}
                            className="rounded border border-emerald-900/60 bg-emerald-950/30 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
                          >
                            {fw}
                          </span>
                        ))}
                        {manifests.map((manifest) => (
                          <span
                            key={manifest}
                            className="rounded border border-sky-900/60 bg-sky-950/30 px-2 py-0.5 font-mono text-[11px] text-sky-300"
                          >
                            {manifest}
                          </span>
                        ))}
                        {typeof repo.detected_metadata?.dependencies_count === "number" ? (
                          <span className="rounded border border-slate-800 bg-surface px-2 py-0.5 font-mono text-[11px] text-slate-400">
                            deps: {repo.detected_metadata.dependencies_count}
                          </span>
                        ) : null}
                        {typeof repo.detected_metadata?.tests_count === "number" ? (
                          <span className="rounded border border-slate-800 bg-surface px-2 py-0.5 font-mono text-[11px] text-slate-400">
                            tests: {repo.detected_metadata.tests_count}
                          </span>
                        ) : null}
                        {repo.detected_metadata?.detected_commands?.test ? (
                          <span className="rounded border border-slate-800 bg-surface px-2 py-0.5 font-mono text-[11px] text-amber-300">
                            cmd: {repo.detected_metadata.detected_commands.test}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
