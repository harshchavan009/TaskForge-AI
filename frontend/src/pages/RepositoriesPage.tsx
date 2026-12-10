import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitCommitHorizontal,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useLiveHealth } from "../lib/health";
import { useVisibleRefetchInterval } from "../lib/live";
import { usePreferences } from "../lib/preferences";
import { isFullSha40, useUrlSelectionState } from "../lib/track1";
import type {
  BaselineVerificationRun,
  Repository,
  RepositoryRefsResponse,
  StarterRepoConfig,
} from "../types/api";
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
import { safeExternalHttpsUrl } from "../lib/utils";

export function RepositoriesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { activeRepoId, setActiveRepoId } = usePreferences();
  const { repo: urlRepoId, commit: urlCommit, updateSelection } = useUrlSelectionState();
  const { health } = useLiveHealth(10000);

  const canMutate = user?.role === "admin" || user?.role === "engineer";
  const dockerAvailable = health?.sandbox_available === true;
  const pollInterval = useVisibleRefetchInterval(5000);

  const [pendingStarterKey, setPendingStarterKey] = useState<string | null>(null);
  const [starterRefInputs, setStarterRefInputs] = useState<Record<string, string>>({});
  const [selectedCommitSha, setSelectedCommitSha] = useState<string>(urlCommit || "");
  const [pastedShaInput, setPastedShaInput] = useState<string>("");
  const [confirmDeleteRepo, setConfirmDeleteRepo] = useState<Repository | null>(null);
  const [openLogRunId, setOpenLogRunId] = useState<string | null>(null);

  const starterReposQuery = useQuery({
    queryKey: ["starter-repos"],
    queryFn: () => apiFetch<StarterRepoConfig[]>("/repositories/starter-repos"),
  });

  const repositoriesQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
    refetchInterval: pollInterval,
  });

  const allRepos = repositoriesQuery.data || [];
  const eligibleRepos = useMemo(
    () => allRepos.filter((r) => r.eligibility_status !== "ineligible"),
    [allRepos],
  );
  const ineligibleRepos = useMemo(
    () => allRepos.filter((r) => r.eligibility_status === "ineligible"),
    [allRepos],
  );

  const selectedRepo = useMemo(
    () =>
      eligibleRepos.find((r) => r.id === (urlRepoId || activeRepoId)) ||
      eligibleRepos.find((r) => r.status === "ready") ||
      eligibleRepos[0] ||
      null,
    [eligibleRepos, urlRepoId, activeRepoId],
  );

  useEffect(() => {
    if (!selectedRepo) return;
    if (activeRepoId !== selectedRepo.id) {
      setActiveRepoId(selectedRepo.id);
    }
    const targetCommit =
      (urlCommit && isFullSha40(urlCommit) ? urlCommit : "") ||
      selectedRepo.baseline_commit_sha ||
      selectedRepo.resolved_commit_sha ||
      "";
    if (targetCommit && targetCommit !== selectedCommitSha) {
      setSelectedCommitSha(targetCommit);
    }
  }, [selectedRepo, urlCommit, activeRepoId, setActiveRepoId, selectedCommitSha]);

  const refsQuery = useQuery({
    queryKey: ["repository-refs", selectedRepo?.id],
    queryFn: () => apiFetch<RepositoryRefsResponse>(`/repositories/${selectedRepo!.id}/refs?limit=25`),
    enabled: Boolean(selectedRepo && selectedRepo.status === "ready"),
  });

  const baselineRunsQuery = useQuery({
    queryKey: ["baseline-runs", selectedRepo?.id],
    queryFn: () => apiFetch<BaselineVerificationRun[]>(`/repositories/${selectedRepo!.id}/baseline-runs`),
    enabled: Boolean(selectedRepo),
    refetchInterval: pollInterval,
  });

  const connectStarterMutation = useMutation({
    mutationFn: (payload: { key: string; github_url: string; requested_ref: string | null }) => {
      setPendingStarterKey(payload.key);
      return apiFetch<Repository>("/repositories", {
        method: "POST",
        body: JSON.stringify({
          github_url: payload.github_url,
          requested_ref: payload.requested_ref,
        }),
      });
    },
    onSuccess: (created) => {
      setPendingStarterKey(null);
      setActiveRepoId(created.id);
      updateSelection({
        repo: created.id,
        commit: created.resolved_commit_sha || "",
      });
      toast.success(
        "Starter snapshot connected",
        `${created.owner_name}/${created.repo_name} (${created.status})`,
      );
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      setPendingStarterKey(null);
      toast.error("Starter connection failed", humanizeApiError(err, "Unable to clone starter repository"));
    },
  });

  const verifyBaselineMutation = useMutation({
    mutationFn: (payload: { repoId: string; commit_sha: string }) =>
      apiFetch<BaselineVerificationRun>(`/repositories/${payload.repoId}/baseline-verify`, {
        method: "POST",
        body: JSON.stringify({ commit_sha: payload.commit_sha }),
      }),
    onSuccess: (run) => {
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
      queryClient.invalidateQueries({ queryKey: ["baseline-runs", run.repository_id] });
      if (run.status === "passed") {
        toast.success("Baseline verified in Docker", `${run.passed_count} tests passed in ${run.duration_seconds}s.`);
      } else if (run.status === "blocked") {
        toast.error("Baseline verification blocked", run.blocked_reason || "Docker daemon is unavailable.");
      } else {
        toast.error("Baseline tests failed", "See build and test logs below.");
      }
    },
    onError: (err) => {
      toast.error("Baseline verification error", humanizeApiError(err, "Failed to verify baseline"));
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

  const activeCommitSha =
    selectedCommitSha ||
    selectedRepo?.baseline_commit_sha ||
    selectedRepo?.resolved_commit_sha ||
    "";

  const shaFormatValid = isFullSha40(pastedShaInput);
  const pasteError =
    pastedShaInput.trim().length > 0 && !shaFormatValid
      ? "Enter a full 40-character hexadecimal Git commit SHA."
      : null;

  const isSelectedCommitVerified = Boolean(
    selectedRepo?.baseline_verified &&
      selectedRepo.baseline_commit_sha &&
      activeCommitSha &&
      selectedRepo.baseline_commit_sha.toLowerCase() === activeCommitSha.toLowerCase(),
  );

  const chooseCommit = (sha: string) => {
    setSelectedCommitSha(sha);
    updateSelection({ repo: selectedRepo?.id || "", commit: sha });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Starter Repositories & Baseline"
        description="Connect one of the three official starter repositories, pin a stable 40-character commit SHA, and verify Docker build plus existing tests before generating tasks."
      />

      {/* Official 3 Starter Cards */}
      <Card>
        <CardHeader
          title="Official Starter Repositories"
          description="Track 1 supports only these three upstream repositories with native build and test commands."
        />
        <div className="p-5">
          {starterReposQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Skeleton className="h-48 w-full" />
              <Skeleton className="h-48 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : starterReposQuery.isError ? (
            <ErrorState
              title="Unable to load starter repository catalog"
              message={humanizeApiError(starterReposQuery.error, "Failed to fetch starter repositories")}
              onRetry={() => starterReposQuery.refetch()}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {(starterReposQuery.data || []).map((starter) => {
                const connectedRepo = eligibleRepos.find(
                  (r) =>
                    r.starter_key === starter.key ||
                    (r.owner_name.toLowerCase() === starter.owner_name.toLowerCase() &&
                      r.repo_name.toLowerCase() === starter.repo_name.toLowerCase()),
                );
                const DEFAULT_RELEASE_TAGS: Record<string, string> = {
                  click: "8.5.1",
                  zod: "v3.24.2",
                  jsoncpp: "1.9.6",
                };
                const isSelected = Boolean(connectedRepo && selectedRepo?.id === connectedRepo.id);
                const refVal =
                  starterRefInputs[starter.key] ?? DEFAULT_RELEASE_TAGS[starter.key] ?? "";
                const safeHref = safeExternalHttpsUrl(starter.github_url);
                const busy =
                  connectStarterMutation.isPending && pendingStarterKey === starter.key;

                return (
                  <div
                    key={starter.id}
                    className={`flex flex-col justify-between rounded-[8px] border p-4 transition-colors ${
                      isSelected
                        ? "border-ember bg-surface-2 shadow-card"
                        : "border-border bg-surface-2/60 hover:border-border-strong"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-[15px] font-semibold text-ink-primary">
                              {starter.owner_name}/{starter.repo_name}
                            </h3>
                            {isSelected ? <Badge tone="ember">Selected</Badge> : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone="info">{starter.language}</Badge>
                            <Badge tone="neutral">{starter.test_runner}</Badge>
                            <Badge tone="neutral">{starter.default_license}</Badge>
                          </div>
                        </div>
                        {safeHref ? (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[12px] text-tungsten hover:underline"
                          >
                            <span>GitHub</span>
                            <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                          </a>
                        ) : null}
                      </div>

                      <div className="space-y-1.5 rounded-[6px] border border-border bg-canvas/70 p-2.5 font-mono text-[11.5px] text-ink-secondary">
                        <div>
                          <span className="text-ink-tertiary">Setup: </span>
                          <span className="text-ink-primary">{starter.setup_command}</span>
                        </div>
                        <div>
                          <span className="text-ink-tertiary">Tests: </span>
                          <span className="text-ink-primary">{starter.test_command}</span>
                        </div>
                        <div>
                          <span className="text-ink-tertiary">Image: </span>
                          <span className="text-ink-primary">{starter.docker_base_image}</span>
                        </div>
                      </div>

                      {connectedRepo ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <StatusChip status={connectedRepo.status} />
                          {connectedRepo.baseline_verified ? (
                            <Badge tone="success">Baseline passed</Badge>
                          ) : (
                            <Badge tone="warning">Unverified baseline</Badge>
                          )}
                        </div>
                      ) : null}

                      {canMutate ? (
                        <div>
                          <label
                            htmlFor={`starter-ref-${starter.key}`}
                            className="mb-1 block text-[11.5px] text-ink-tertiary"
                          >
                            Default latest release tag (or enter commit SHA)
                          </label>
                          <Input
                            id={`starter-ref-${starter.key}`}
                            value={refVal}
                            onChange={(e) =>
                              setStarterRefInputs((prev) => ({
                                ...prev,
                                [starter.key]: e.target.value,
                              }))
                            }
                            placeholder={DEFAULT_RELEASE_TAGS[starter.key] || "Latest release tag"}
                            className="font-mono text-[12px]"
                          />
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {connectedRepo ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActiveRepoId(connectedRepo.id);
                            updateSelection({
                              repo: connectedRepo.id,
                              commit:
                                connectedRepo.baseline_commit_sha ||
                                connectedRepo.resolved_commit_sha ||
                                "",
                            });
                          }}
                        >
                          <span>{isSelected ? "Active Starter" : "Select Starter"}</span>
                        </Button>
                      ) : canMutate ? (
                        <Button
                          variant={!selectedRepo && starter.key === "click" ? "primary" : "secondary"}
                          size="sm"
                          loading={busy}
                          disabled={connectStarterMutation.isPending}
                          onClick={() =>
                            connectStarterMutation.mutate({
                              key: starter.key,
                              github_url: starter.github_url,
                              requested_ref: refVal.trim() || null,
                            })
                          }
                        >
                          <span>{busy ? "Cloning..." : "Connect Starter"}</span>
                        </Button>
                      ) : null}

                      {connectedRepo && canMutate ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={busy}
                          disabled={connectStarterMutation.isPending}
                          onClick={() =>
                            connectStarterMutation.mutate({
                              key: starter.key,
                              github_url: starter.github_url,
                              requested_ref: refVal.trim() || null,
                            })
                          }
                        >
                          <span>Clone Fresh Ref</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* Commit Picker & Baseline Verification */}
      {selectedRepo ? (
        <Card>
          <CardHeader
            title={`Commit Picker & Baseline Verification - ${selectedRepo.owner_name}/${selectedRepo.repo_name}`}
            description="Select a release tag, pick a recent commit, or paste a 40-character SHA, then verify build and test execution inside Docker."
            action={
              isSelectedCommitVerified ? (
                <Badge tone="success">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Baseline Verified - Commit Usable</span>
                </Badge>
              ) : (
                <Badge tone="warning">
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Unverified - Task Generation Blocked</span>
                </Badge>
              )
            }
          />
          <div className="space-y-5 p-5">
            {/* Active 40-char Commit Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border-strong bg-surface-2 p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  <span>Pinned 40-Character Base Commit (base_commit)</span>
                  {selectedRepo.requested_ref ? (
                    <Badge tone="info">Tag / Ref: {selectedRepo.requested_ref}</Badge>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[13px] text-ink-primary">
                  <GitCommitHorizontal className="h-4 w-4 text-ember-text" strokeWidth={1.6} />
                  <span data-testid="resolved-full-sha" className="break-all">
                    {activeCommitSha || "No commit resolved yet"}
                  </span>
                  {activeCommitSha ? (
                    <CopyButton value={activeCommitSha} label="Copy 40-char SHA" />
                  ) : null}
                </div>
                <p className="text-[12px] text-ink-secondary">
                  Stable commit rule: default to the latest release tag rather than branch HEAD, and confirm build + existing tests pass cleanly inside Docker before generating tasks.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  loading={verifyBaselineMutation.isPending}
                  disabled={!canMutate || !dockerAvailable || !isFullSha40(activeCommitSha)}
                  title={
                    !dockerAvailable
                      ? "Docker is not available on this host"
                      : !isFullSha40(activeCommitSha)
                        ? "Resolve or paste a full 40-character SHA first"
                        : undefined
                  }
                  onClick={() =>
                    verifyBaselineMutation.mutate({
                      repoId: selectedRepo.id,
                      commit_sha: activeCommitSha,
                    })
                  }
                >
                  <Terminal className="h-4 w-4" strokeWidth={1.6} />
                  <span>Verify baseline</span>
                </Button>

                {selectedRepo.status === "ready" ? (
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={!isSelectedCommitVerified}
                    title={
                      !isSelectedCommitVerified
                        ? "Commit baseline not verified yet"
                        : "Open Task Set view for this commit"
                    }
                    onClick={() =>
                      navigate(
                        `/app/task-sets?repo=${encodeURIComponent(selectedRepo.id)}&commit=${encodeURIComponent(activeCommitSha)}`,
                      )
                    }
                  >
                    <span>Open Task Set</span>
                  </Button>
                ) : null}
              </div>
            </div>

            {!dockerAvailable ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[8px] border border-warning/40 bg-warning-soft/50 p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.6} />
                <div>
                  <span className="font-medium">Docker is not available.</span>{" "}
                  <span className="text-ink-secondary">
                    Baseline build and existing-test verification runs strictly inside Docker containers. Start Docker on the host to verify this commit.
                  </span>
                </div>
              </div>
            ) : null}

            {/* Commit Picker: Release Tags, Recent Commits, Paste 40-char SHA */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Release tags first */}
              <div className="rounded-[8px] border border-border bg-surface-2/50 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Release Tags
                  </h4>
                  <Badge tone="neutral">{refsQuery.data?.release_tags.length ?? 0}</Badge>
                </div>
                {refsQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : !refsQuery.data?.release_tags.length ? (
                  <p className="text-[12.5px] text-ink-tertiary">
                    No release tags found on this snapshot. Select a recent commit or paste a 40-character SHA.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {refsQuery.data.release_tags.map((tag) => {
                      const active = activeCommitSha.toLowerCase() === tag.sha.toLowerCase();
                      return (
                        <button
                          key={tag.ref}
                          type="button"
                          onClick={() => chooseCommit(tag.sha)}
                          className={`flex w-full items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 text-left text-[12px] transition-colors ${
                            active
                              ? "border-ember bg-ember-soft text-ink-primary"
                              : "border-border bg-canvas/50 text-ink-secondary hover:border-border-strong"
                          }`}
                        >
                          <span className="font-mono font-medium">{tag.name}</span>
                          <span className="font-mono text-[11px] text-ink-tertiary">
                            {tag.sha.slice(0, 12)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent commits */}
              <div className="rounded-[8px] border border-border bg-surface-2/50 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Recent Commits
                  </h4>
                  <Badge tone="neutral">{refsQuery.data?.recent_commits.length ?? 0}</Badge>
                </div>
                {refsQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : !refsQuery.data?.recent_commits.length ? (
                  <p className="text-[12.5px] text-ink-tertiary">
                    No recent commits returned for this snapshot.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {refsQuery.data.recent_commits.map((c) => {
                      const active = activeCommitSha.toLowerCase() === c.sha.toLowerCase();
                      return (
                        <button
                          key={c.sha}
                          type="button"
                          onClick={() => chooseCommit(c.sha)}
                          className={`w-full rounded-[6px] border px-2.5 py-2 text-left text-[12px] transition-colors ${
                            active
                              ? "border-ember bg-ember-soft text-ink-primary"
                              : "border-border bg-canvas/50 text-ink-secondary hover:border-border-strong"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-ink-primary">{c.sha.slice(0, 12)}</span>
                            {c.committed_at ? <Timestamp value={c.committed_at} /> : null}
                          </div>
                          {c.summary ? (
                            <p className="mt-0.5 truncate text-[11.5px] text-ink-tertiary">
                              {c.summary}
                            </p>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Paste SHA */}
              <div className="rounded-[8px] border border-border bg-surface-2/50 p-3.5">
                <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  Paste 40-Character SHA
                </h4>
                <div className="space-y-2.5">
                  <Input
                    value={pastedShaInput}
                    onChange={(e) => setPastedShaInput(e.target.value)}
                    placeholder="40-char hex commit hash"
                    className="font-mono text-[12px]"
                    aria-label="Paste 40-character commit SHA"
                  />
                  {pasteError ? (
                    <p className="font-mono text-[11.5px] text-danger">{pasteError}</p>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!shaFormatValid}
                    onClick={() => {
                      const normalized = pastedShaInput.trim().toLowerCase();
                      chooseCommit(normalized);
                      setPastedShaInput("");
                      toast.success("Commit SHA selected", normalized);
                    }}
                  >
                    <span>Use Pasted SHA</span>
                  </Button>
                </div>
              </div>
            </div>

            {/* Baseline Verification Runs */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  Baseline Verification History
                </h4>
                <span className="font-mono text-[11.5px] text-ink-tertiary">
                  {(baselineRunsQuery.data || []).length} run(s)
                </span>
              </div>

              {!baselineRunsQuery.data?.length ? (
                <div className="rounded-[8px] border border-border bg-surface-2/40 p-3.5 text-[13px] text-ink-secondary">
                  No Docker baseline verification run has been executed for this repository yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {baselineRunsQuery.data.map((run) => {
                    const expanded = openLogRunId === run.id;
                    return (
                      <div
                        key={run.id}
                        className="rounded-[8px] border border-border bg-surface-2/70 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusChip status={run.status} />
                            <span className="font-mono text-[12px] text-ink-primary">
                              {run.commit_sha}
                            </span>
                            <Badge tone="neutral">
                              passed: {run.passed_count} / failed: {run.failed_count} / skipped: {run.skipped_count}
                            </Badge>
                            <Badge tone="neutral">{run.duration_seconds}s</Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <Timestamp value={run.created_at} />
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setOpenLogRunId(expanded ? null : run.id)}
                            >
                              {expanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              <span>Logs</span>
                            </Button>
                          </div>
                        </div>
                        {run.blocked_reason ? (
                          <p className="mt-2 text-[12.5px] text-warning">{run.blocked_reason}</p>
                        ) : null}
                        {expanded ? (
                          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                            <div>
                              <div className="mb-1 font-mono text-[11px] uppercase text-ink-tertiary">
                                Docker Build Output
                              </div>
                              <pre className="max-h-48 overflow-auto rounded-[6px] border border-border bg-canvas p-2.5 font-mono text-[11.5px] text-ink-secondary">
                                {run.build_log || "No build output captured."}
                              </pre>
                            </div>
                            <div>
                              <div className="mb-1 font-mono text-[11px] uppercase text-ink-tertiary">
                                Baseline Test Output
                              </div>
                              <pre className="max-h-48 overflow-auto rounded-[6px] border border-border bg-canvas p-2.5 font-mono text-[11.5px] text-ink-secondary">
                                {run.test_log || "No test output captured."}
                              </pre>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Connected Eligible Repositories List */}
      <Card>
        <CardHeader
          title="Connected Starter Snapshots"
          description="Eligible snapshots available across Code Explorer, Task Set, Validation Center, and Export Center."
        />
        <div className="p-5">
          {repositoriesQuery.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : eligibleRepos.length === 0 ? (
            <EmptyState
              icon={<FolderGit2 className="h-5 w-5" strokeWidth={1.5} />}
              title="No starter repository connected"
              description="Use one of the three starter repository cards above to clone an immutable snapshot."
            />
          ) : (
            <div className="space-y-3">
              {eligibleRepos.map((repo) => (
                <div
                  key={repo.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-surface-2/70 p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-ink-primary">
                        {repo.owner_name}/{repo.repo_name}
                      </span>
                      <StatusChip status={repo.status} />
                      {repo.baseline_verified ? (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3" strokeWidth={1.6} />
                          <span>Verified</span>
                        </Badge>
                      ) : (
                        <Badge tone="warning">Baseline pending</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[12px] text-ink-secondary">
                      <span>SHA: {repo.resolved_commit_sha || "pending"}</span>
                      {repo.resolved_commit_sha ? (
                        <CopyButton value={repo.resolved_commit_sha} label="Copy SHA" />
                      ) : null}
                      <Timestamp value={repo.created_at} prefix="Added " />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setActiveRepoId(repo.id);
                        updateSelection({
                          repo: repo.id,
                          commit: repo.baseline_commit_sha || repo.resolved_commit_sha || "",
                        });
                      }}
                    >
                      <span>Inspect Commits</span>
                    </Button>
                    {repo.status === "ready" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setActiveRepoId(repo.id);
                          navigate(`/app/explorer/${repo.id}?repo=${encodeURIComponent(repo.id)}`);
                        }}
                      >
                        <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Explorer</span>
                      </Button>
                    ) : null}
                    {canMutate ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteRepo(repo)}
                        aria-label={`Delete ${repo.owner_name}/${repo.repo_name}`}
                      >
                        <Trash2 className="h-4 w-4 text-ink-tertiary hover:text-danger" strokeWidth={1.5} />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Pre-existing Ineligible Repositories (preserved read-only with explanation) */}
      {ineligibleRepos.length > 0 ? (
        <Card>
          <CardHeader
            title="Legacy Repositories Outside Starter Allowlist"
            description="Existing repositories preserved for audit history. They are excluded from workspace selectors and cannot generate Track 1 tasks."
          />
          <div className="space-y-3 p-5">
            {ineligibleRepos.map((repo) => (
              <div
                key={repo.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-surface-2/40 p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-medium text-ink-secondary">
                      {repo.owner_name}/{repo.repo_name}
                    </span>
                    <Badge tone="danger">Ineligible starter</Badge>
                  </div>
                  <p className="text-[12.5px] text-ink-tertiary">
                    Track 1 allows only pallets/click, colinhacks/zod, and open-source-parsers/jsoncpp.
                  </p>
                </div>
                {canMutate ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDeleteRepo(repo)}
                    aria-label={`Delete ${repo.owner_name}/${repo.repo_name}`}
                  >
                    <Trash2 className="h-4 w-4 text-ink-tertiary hover:text-danger" strokeWidth={1.5} />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmDeleteRepo)}
        title={
          confirmDeleteRepo
            ? `Delete ${confirmDeleteRepo.owner_name}/${confirmDeleteRepo.repo_name}?`
            : "Delete repository?"
        }
        description="This permanently removes the repository record and local clone snapshot from this workspace."
        consequences={[
          "Deletes all analyses for this snapshot.",
          "Deletes generated tasks, reference implementations, validation runs, and exports linked to this repository.",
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
