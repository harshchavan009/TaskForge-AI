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
import { apiFetch, humanizeApiError } from "../lib/api";
import { useVisibleRefetchInterval } from "../lib/live";
import type { Repository } from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { useChartPalette } from "../lib/chartTheme";
import {
  dedupeStringsCaseInsensitive,
  formatBytes,
  safeExternalHttpsUrl,
  shortSha,
} from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

function validateGithubHttpsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Enter a valid URL starting with https://github.com/<owner>/<repo>.";
  }
  if (parsed.protocol !== "https:") {
    return "Only HTTPS URLs are accepted (no ssh:// or http://).";
  }
  if (parsed.username || parsed.password) {
    return "Embedded credentials in repository URLs are not allowed.";
  }
  if (parsed.hostname.toLowerCase() !== "github.com") {
    return "Host must be public github.com.";
  }
  if (parsed.search || parsed.hash) {
    return "Remove query parameters or URL fragments from the repository URL.";
  }
  const parts = parsed.pathname.replace(/\.git$/i, "").split("/").filter(Boolean);
  if (parts.length !== 2 || !/^[A-Za-z0-9_.-]+$/.test(parts[0]) || !/^[A-Za-z0-9_.-]+$/.test(parts[1])) {
    return "Use exact format https://github.com/<owner>/<repo>.";
  }
  return null;
}

export function RepositoriesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const palette = useChartPalette();
  const barColors = [
    palette.ember,
    palette.tungsten,
    palette.verified,
    palette.brass,
    palette.rust,
    palette.sand,
  ];
  const { setActiveRepoId } = usePreferences();
  const [githubUrl, setGithubUrl] = useState("");
  const [requestedRef, setRequestedRef] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteRepo, setConfirmDeleteRepo] = useState<Repository | null>(null);

  const canMutate = user?.role === "admin" || user?.role === "engineer";
  const pollInterval = useVisibleRefetchInterval(5000);

  const {
    data: repositories,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
    refetchInterval: pollInterval,
  });

  const ingestMutation = useMutation({
    mutationFn: (payload: { github_url: string; requested_ref: string | null }) =>
      apiFetch<Repository>("/repositories", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      setGithubUrl("");
      setRequestedRef("");
      setFormError(null);
      setActiveRepoId(created.id);
      toast.success(
        "Repository snapshot connected",
        `${created.owner_name}/${created.repo_name} (${created.status})`,
      );
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to ingest repository");
      setFormError(msg);
      toast.error("Repository ingest failed", msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiFetch<void>(`/repositories/${repoId}`, { method: "DELETE" }),
    onSuccess: () => {
      setConfirmDeleteRepo(null);
      toast.success("Repository removed");
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      setConfirmDeleteRepo(null);
      toast.error("Delete failed", humanizeApiError(err, "Failed to remove repository"));
    },
  });

  const inlineUrlError = validateGithubHttpsUrl(githubUrl);

  const handleIngest = (event: React.FormEvent) => {
    event.preventDefault();
    if (inlineUrlError) {
      setFormError(inlineUrlError);
      return;
    }
    setFormError(null);
    ingestMutation.mutate({
      github_url: githubUrl.trim(),
      requested_ref: requestedRef.trim() ? requestedRef.trim() : null,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Repositories"
        description="Connect public HTTPS GitHub repositories. TaskForge clones into an immutable snapshot and pins the exact commit SHA."
      />

      {canMutate ? (
        <Card>
          <CardHeader
            title="Connect GitHub Repository"
            description="Only public https://github.com/<owner>/<repo> URLs are permitted."
          />
          <form onSubmit={handleIngest} className="space-y-4 p-5">
            {formError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label
                  htmlFor="github-url"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  GitHub HTTPS URL
                </label>
                <Input
                  id="github-url"
                  type="url"
                  required
                  value={githubUrl}
                  onChange={(e) => {
                    setGithubUrl(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="https://github.com/pallets/flask"
                  className="font-mono"
                  aria-invalid={Boolean(inlineUrlError)}
                />
                {inlineUrlError ? (
                  <p role="status" className="mt-1.5 font-mono text-[11.5px] text-danger">
                    {inlineUrlError}
                  </p>
                ) : (
                  <p className="mt-1.5 font-mono text-[11.5px] text-ink-tertiary">
                    Format: https://github.com/&lt;owner&gt;/&lt;repo&gt;
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="git-ref"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Branch or Commit SHA (Optional)
                </label>
                <Input
                  id="git-ref"
                  type="text"
                  value={requestedRef}
                  onChange={(e) => setRequestedRef(e.target.value)}
                  placeholder="main"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end">
              <Button
                type="submit"
                disabled={ingestMutation.isPending || Boolean(inlineUrlError) || !githubUrl.trim()}
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {ingestMutation.isPending ? "Cloning Snapshot..." : "Clone and Capture SHA"}
                </span>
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
        <div className="p-5">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : isError ? (
            <ErrorState
              title="Unable to load repositories"
              message={humanizeApiError(error, "Failed to load repositories")}
              onRetry={() => refetch()}
              retrying={isFetching}
            />
          ) : !repositories || repositories.length === 0 ? (
            <EmptyState
              icon={<FolderGit2 className="h-5 w-5" strokeWidth={1.5} />}
              title="No repositories connected yet"
              description="Submit a public GitHub repository URL above to create an immutable snapshot and inspect metadata."
            />
          ) : (
            <div className="space-y-3">
              {repositories.map((repo) => {
                const langEntries = Object.entries(repo.languages || {}).sort((a, b) => b[1] - a[1]);
                const totalLangFiles = langEntries.reduce((sum, [, count]) => sum + count, 0);
                const topLanguages = langEntries.slice(0, 5);
                const frameworks = dedupeStringsCaseInsensitive(
                  repo.detected_metadata?.frameworks || [],
                );
                const manifests = repo.detected_metadata?.manifests || [];
                const isCloning = repo.status === "pending" || repo.status === "cloning";
                const safeRepoHref = safeExternalHttpsUrl(repo.github_url);
                return (
                  <div
                    key={repo.id}
                    className="rounded-[8px] border border-border bg-surface-2/80 p-4 transition-colors duration-150 hover:border-border-strong"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-[15px] font-semibold text-ink-primary">
                            {repo.owner_name}/{repo.repo_name}
                          </span>
                          <StatusChip status={repo.status} />
                          {safeRepoHref ? (
                            <a
                              href={safeRepoHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[13px] text-tungsten hover:underline"
                            >
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>GitHub</span>
                            </a>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 font-mono text-[12px] tabular-nums text-ink-secondary">
                          <span className="inline-flex items-center gap-1.5">
                            <GitCommitHorizontal className="h-3.5 w-3.5 text-ember-text" strokeWidth={1.5} />
                            <span>
                              SHA: {repo.resolved_commit_sha ? shortSha(repo.resolved_commit_sha) : "resolving"}
                            </span>
                            {repo.resolved_commit_sha ? (
                              <CopyButton value={repo.resolved_commit_sha} label="Copy SHA" />
                            ) : null}
                          </span>
                          {repo.default_branch ? <span>Branch: {repo.default_branch}</span> : null}
                          <span>{repo.file_count} files</span>
                          <span>{formatBytes(repo.size_bytes)}</span>
                          <Timestamp value={repo.created_at} prefix="Added " />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {repo.status === "ready" ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setActiveRepoId(repo.id);
                              navigate(`/app/explorer/${repo.id}?repo=${encodeURIComponent(repo.id)}`);
                            }}
                          >
                            <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Explore</span>
                          </Button>
                        ) : null}
                        {canMutate ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteRepo(repo)}
                            disabled={deleteMutation.isPending}
                            aria-label={`Delete ${repo.owner_name}/${repo.repo_name}`}
                          >
                            <Trash2 className="h-4 w-4 text-ink-tertiary hover:text-danger" strokeWidth={1.5} />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {isCloning ? (
                      <div className="mt-3 space-y-1.5 rounded-[6px] border border-ember/35 bg-ember-soft/35 p-3">
                        <div className="flex items-center justify-between font-mono text-[11.5px] text-ember-text">
                          <span>
                            {repo.status === "pending"
                              ? "Queued for snapshot ingestion..."
                              : "Cloning repository and pinning immutable commit SHA..."}
                          </span>
                          <span className="uppercase">{repo.status}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-canvas">
                          <div className="h-full w-1/2 bg-ember animate-forge-pulse" />
                        </div>
                      </div>
                    ) : null}

                    {repo.error_message ? (
                      <div className="mt-3 flex items-start gap-2 rounded-[6px] border border-danger/40 bg-danger-soft px-3 py-2 text-[13px] text-ink-primary">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" strokeWidth={1.5} />
                        <span>{repo.error_message}</span>
                      </div>
                    ) : null}

                    {topLanguages.length > 0 && totalLangFiles > 0 ? (
                      <div className="mt-3 space-y-2 border-t border-border pt-3">
                        <div
                          className="flex h-2 w-full overflow-hidden rounded-[4px] bg-canvas"
                          aria-label="Language breakdown bar"
                        >
                          {topLanguages.map(([lang, count], idx) => (
                            <div
                              key={lang}
                              style={{
                                width: `${Math.max(3, (count / totalLangFiles) * 100)}%`,
                                backgroundColor: barColors[idx % barColors.length],
                              }}
                              title={`${lang}: ${((count / totalLangFiles) * 100).toFixed(1)}% (${count} files)`}
                            />
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {topLanguages.length > 0 || manifests.length > 0 || frameworks.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {topLanguages.map(([lang, count], idx) => {
                          const pct = totalLangFiles > 0 ? Math.round((count / totalLangFiles) * 100) : 0;
                          return (
                            <Badge key={lang} tone="neutral">
                              <span
                                className="mr-1.5 inline-block h-2 w-2 rounded-[2px]"
                                style={{
                                  backgroundColor: barColors[idx % barColors.length],
                                }}
                                aria-hidden="true"
                              />
                              {lang}: {count} ({pct}%)
                            </Badge>
                          );
                        })}
                        {frameworks.map((fw) => (
                          <Badge key={fw.toLowerCase()} tone="success">
                            {fw}
                          </Badge>
                        ))}
                        {manifests.map((manifest) => (
                          <Badge key={manifest} tone="info">
                            {manifest}
                          </Badge>
                        ))}
                        {typeof repo.detected_metadata?.dependencies_count === "number" ? (
                          <Badge tone="neutral">
                            deps: {repo.detected_metadata.dependencies_count}
                          </Badge>
                        ) : null}
                        {typeof repo.detected_metadata?.tests_count === "number" ? (
                          <Badge tone="neutral">tests: {repo.detected_metadata.tests_count}</Badge>
                        ) : null}
                        {repo.detected_metadata?.detected_commands?.test ? (
                          <Badge tone="warning">
                            cmd: {repo.detected_metadata.detected_commands.test}
                          </Badge>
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

      <ConfirmDialog
        open={Boolean(confirmDeleteRepo)}
        title={
          confirmDeleteRepo
            ? `Delete ${confirmDeleteRepo.owner_name}/${confirmDeleteRepo.repo_name}?`
            : "Delete repository?"
        }
        description="This permanently removes the repository record and local clone snapshot from this workspace."
        consequences={[
          "Deletes all AST & module graph analyses for this snapshot.",
          "Deletes generated tasks, reference implementations, validation runs, and exports linked to this repository.",
          "Cannot be undone without re-cloning from GitHub.",
        ]}
        confirmLabel="Delete repository"
        danger
        busy={deleteMutation.isPending}
        onConfirm={() => {
          if (confirmDeleteRepo) {
            deleteMutation.mutate(confirmDeleteRepo.id);
          }
        }}
        onCancel={() => setConfirmDeleteRepo(null)}
      />
    </div>
  );
}
