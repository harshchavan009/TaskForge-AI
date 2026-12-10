import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileArchive,
  FileMinus,
  FolderTree,
  PackageCheck,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import {
  apiFetch,
  getStoredToken,
  humanizeApiError,
  notifyUnauthorized,
  refreshAccessToken,
} from "../lib/api";
import type {
  ExportFilePreview,
  ExportPreview,
  TaskExportRecord,
  TaskRecord,
  TaskSetRecord,
} from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CopyButton,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { formatBytes, shortSha } from "../lib/utils";
import { buildHarborCliCommand } from "../lib/track1";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

const HARBOR_COMPONENTS: Array<{
  key: string;
  label: string;
  requiredPaths: string[];
}> = [
  { key: "instruction", label: "instruction.md (agent-visible specification)", requiredPaths: ["instruction.md"] },
  {
    key: "solution",
    label: "solution/ (reference patch and solve script)",
    requiredPaths: ["solution/patch.diff", "solution/solve.sh"],
  },
  {
    key: "tests",
    label: "tests/ (feature tests, fail_to_pass.json, pass_to_pass.json)",
    requiredPaths: [
      "tests/test.sh",
      "tests/feature.patch",
      "tests/regression_tests.json",
      "tests/fail_to_pass.json",
      "tests/pass_to_pass.json",
    ],
  },
  {
    key: "environment",
    label: "environment/Dockerfile (pinned base commit build)",
    requiredPaths: ["environment/Dockerfile"],
  },
  { key: "task_toml", label: "task.toml (Harbor 0.25.x metadata & base_commit)", requiredPaths: ["task.toml"] },
];

export function ExportPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const { activeRepoId } = usePreferences();
  const repoQuery = searchParams.get("repo") || activeRepoId;
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedFile, setSelectedFile] = useState<string>("task.toml");
  const [exportError, setExportError] = useState<string | null>(null);
  const [setBundleManifest, setSetBundleManifest] = useState<Record<string, unknown> | null>(null);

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

  const selectedTaskId = taskId || searchParams.get("task") || eligibleTasks[0]?.id || "";
  const selectedTask = eligibleTasks.find((t) => t.id === selectedTaskId) || null;

  const taskSetsQuery = useQuery({
    queryKey: ["task-sets", repoQuery],
    queryFn: () =>
      apiFetch<TaskSetRecord[]>(
        repoQuery ? `/task-sets?repository_id=${encodeURIComponent(repoQuery)}` : "/task-sets",
      ),
  });

  const activeTaskSet = useMemo(() => {
    const sets = taskSetsQuery.data || [];
    if (selectedTask?.task_set_id) {
      return sets.find((s) => s.id === selectedTask.task_set_id) || sets[0] || null;
    }
    return sets[0] || null;
  }, [taskSetsQuery.data, selectedTask?.task_set_id]);

  const {
    data: preview,
    isLoading: previewLoading,
    isError: previewIsError,
    error: previewError,
    refetch: refetchPreview,
    isFetching: previewFetching,
  } = useQuery({
    queryKey: ["export-preview", selectedTaskId],
    queryFn: () => apiFetch<ExportPreview>(`/tasks/${selectedTaskId}/export-preview`),
    enabled: Boolean(selectedTaskId),
  });

  const {
    data: history,
    isLoading: historyLoading,
    isError: historyIsError,
    error: historyError,
    refetch: refetchHistory,
    isFetching: historyFetching,
  } = useQuery({
    queryKey: ["exports-history"],
    queryFn: () => apiFetch<TaskExportRecord[]>("/exports"),
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      apiFetch<TaskExportRecord>(`/tasks/${selectedTaskId}/export`, {
        method: "POST",
        body: JSON.stringify({
          validation_run_id: preview?.validation_run_id ?? null,
        }),
      }),
    onSuccess: (created) => {
      setExportError(null);
      queryClient.invalidateQueries({ queryKey: ["exports-history"] });
      queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      toast.success("Harbor task exported", `Package ${created.id.slice(0, 8)} ready for ZIP download.`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Export failed");
      setExportError(msg);
      toast.error("Export failed", msg);
    },
  });

  const exportSetBundleMutation = useMutation({
    mutationFn: (setId: string) =>
      apiFetch<Record<string, unknown>>(`/task-sets/${setId}/export-evidence`, {
        method: "POST",
      }),
    onSuccess: (manifest) => {
      setSetBundleManifest(manifest);
      toast.success(
        "Validated set bundle built",
        "Harbor folders, evidence, manifest, and technical explanation generated.",
      );
      queryClient.invalidateQueries({ queryKey: ["task-sets"] });
    },
    onError: (err) => {
      toast.error("Set bundle export failed", humanizeApiError(err));
    },
  });

  const handleDownloadZip = async (exportId: string) => {
    setExportError(null);
    try {
      const token = getStoredToken();
      let response = await fetch(`/api/v1/exports/${exportId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "same-origin",
      });
      if (response.status === 401) {
        const refreshed = await refreshAccessToken();
        if (refreshed?.access_token) {
          response = await fetch(`/api/v1/exports/${exportId}/download`, {
            headers: { Authorization: `Bearer ${refreshed.access_token}` },
            credentials: "same-origin",
          });
        }
      }
      if (response.status === 401) {
        notifyUnauthorized();
        return;
      }
      if (!response.ok) {
        throw new Error(`Download failed (${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `harbor-task-${exportId.slice(0, 8)}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Archive downloaded", `harbor-task-${exportId.slice(0, 8)}.zip`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to download ZIP archive";
      setExportError(msg);
      toast.error("Download failed", msg);
    }
  };

  const handleDownloadSetManifestJson = () => {
    if (!setBundleManifest) return;
    const blob = new Blob([JSON.stringify(setBundleManifest, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `task-set-manifest-${String(activeTaskSet?.id || "bundle").slice(0, 8)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const previewFilesByPath = useMemo(() => {
    const map: Record<string, ExportFilePreview> = {};
    for (const f of preview?.files || []) {
      map[f.path] = f;
    }
    return map;
  }, [preview]);

  const activePreviewFile = useMemo(() => {
    if (!preview?.files?.length) return null;
    return preview.files.find((f) => f.path === selectedFile) || preview.files[0];
  }, [preview, selectedFile]);

  const formattedPreviewContent = useMemo(() => {
    const raw = activePreviewFile?.content_preview || "";
    if (!raw) return "";
    if (activePreviewFile?.path.endsWith(".json")) {
      try {
        return JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        return raw;
      }
    }
    return raw;
  }, [activePreviewFile]);

  const taskSlug = selectedTask
    ? `${selectedTask.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42)}-${selectedTask.id.slice(0, 8)}`
    : "<task_dir>";

  const taskOptions = eligibleTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 44),
    hint: shortSha(t.starting_commit_sha),
  }));

  const unmetGates = useMemo(() => {
    const items: string[] = [];
    if (preview?.missing_fields?.length) {
      items.push(...preview.missing_fields);
    }
    if (selectedTask?.quality_gate_status === "failed") {
      items.push("Quality gates reported unresolved violations");
    }
    return items;
  }, [preview?.missing_fields, selectedTask?.quality_gate_status]);

  const latestExportForTask = useMemo(
    () => (history || []).find((h) => h.task_id === selectedTaskId) || null,
    [history, selectedTaskId],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Harbor 0.25.x Export Center"
        description="Inspect the five-component Harbor task package structure, review export gates, download single-task ZIPs, or bundle the validated set."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-72">
              <Select
                aria-label="Select task"
                value={selectedTaskId}
                onChange={(val) =>
                  navigate(
                    repoQuery
                      ? `/app/exports/${val}?repo=${encodeURIComponent(repoQuery)}&task=${encodeURIComponent(val)}`
                      : `/app/exports/${val}?task=${encodeURIComponent(val)}`,
                  )
                }
                options={taskOptions}
                disabled={tasksLoading || eligibleTasks.length === 0}
                placeholder="No tasks available"
              />
            </div>

            {canMutate && selectedTask ? (
              <Button
                variant="primary"
                onClick={() => exportMutation.mutate()}
                disabled={exportMutation.isPending || !preview?.package_valid || unmetGates.length > 0}
                title={
                  unmetGates.length > 0
                    ? `Export blocked: ${unmetGates[0]}`
                    : undefined
                }
              >
                <PackageCheck className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {exportMutation.isPending
                    ? "Packaging Harbor ZIP..."
                    : preview?.package_valid && unmetGates.length === 0
                      ? "Export Task Package"
                      : "Export Blocked"}
                </span>
              </Button>
            ) : null}

            {canMutate && activeTaskSet ? (
              <Button
                variant="secondary"
                loading={exportSetBundleMutation.isPending}
                onClick={() => exportSetBundleMutation.mutate(activeTaskSet.id)}
              >
                <FolderTree className="h-4 w-4" strokeWidth={1.5} />
                <span>Build Validated Set Bundle</span>
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Harbor 0.25.x Banner (no placeholder copy) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border-strong bg-surface-2/85 p-3.5 text-[13px]">
        <div className="flex items-center gap-2.5">
          <Badge tone="ember">Harbor 0.25.x task package</Badge>
          <span className="text-ink-primary">
            Standardized five-component deliverable containing instruction.md, solution/, tests/, environment/Dockerfile, and task.toml.
          </span>
        </div>
        {latestExportForTask ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => handleDownloadZip(latestExportForTask.id)}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Latest ZIP</span>
          </Button>
        ) : null}
      </div>

      {setBundleManifest ? (
        <Card>
          <CardHeader
            title="Validated Set Bundle & Evidence Manifest"
            description="Generated Harbor task folders, evidence logs, manifest, and draft Technical Explanation."
            action={
              <Button size="sm" variant="secondary" onClick={handleDownloadSetManifestJson}>
                <Download className="h-3.5 w-3.5" />
                <span>Download Set Manifest JSON</span>
              </Button>
            }
          />
          <div className="space-y-2 p-4 text-[13px] text-ink-secondary">
            <div>
              Task set outputs written with {Array.isArray(setBundleManifest.tasks) ? setBundleManifest.tasks.length : 0} Harbor folder(s) and per-task evidence folders. Use per-task Download ZIP for individual browser ZIP downloads.
            </div>
          </div>
        </Card>
      ) : null}

      {exportError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
          <span>{exportError}</span>
        </div>
      ) : null}

      {tasksLoading || (selectedTaskId && previewLoading) ? (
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
            icon={<FileArchive className="h-5 w-5" strokeWidth={1.5} />}
            title="No tasks available yet"
            description="Generate, implement, and validate a task before building a Harbor 0.25.x export package."
          />
        </Card>
      ) : previewIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load Harbor package preview"
            message={humanizeApiError(previewError, "Failed to inspect Harbor package")}
            onRetry={() => refetchPreview()}
            retrying={previewFetching}
          />
        </Card>
      ) : preview ? (
        <div className="space-y-6">
          {/* Unmet Gates Checklist */}
          <Card>
            <CardHeader
              title="Export Readiness Gate Checklist"
              description={`Package format: Harbor ${preview.adapter_version}`}
              action={
                <Badge tone={unmetGates.length === 0 && preview.package_valid ? "success" : "danger"}>
                  {unmetGates.length === 0 && preview.package_valid ? "READY FOR EXPORT" : "BLOCKED"}
                </Badge>
              }
            />
            <div className="p-5 text-[14px]">
              {unmetGates.length === 0 && preview.package_valid ? (
                <div className="flex items-center gap-2 text-verified">
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>
                    All five Harbor package components, real test lists, and PASSED validation gates are satisfied.
                  </span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-danger">
                    <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>Export is blocked until the following unmet gates are resolved:</span>
                  </div>
                  <ul className="space-y-1.5 pl-1 font-mono text-[12px] text-warning">
                    {unmetGates.map((gate) => (
                      <li key={gate} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-[2px] bg-warning" />
                        <span>{gate}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>

          {/* Reproduce This Task Commands */}
          <Card>
            <CardHeader
              title="Reproduce This Task"
              description="Copy the official Harbor 0.25.x baseline (nop) and reference (oracle) Docker validation commands."
            />
            <div className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-2">
              {(["nop", "oracle"] as const).map((agent) => {
                const cmd = buildHarborCliCommand(taskSlug, agent);
                return (
                  <div
                    key={agent}
                    className="rounded-[8px] border border-border bg-canvas p-3.5"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                        <Terminal className="h-3.5 w-3.5 text-ember-text" />
                        <span>
                          {agent === "nop"
                            ? "Baseline (expected reward 0.0)"
                            : "Oracle (expected reward 1.0)"}
                        </span>
                      </span>
                      <CopyButton value={cmd} label={`Copy ${agent}`} />
                    </div>
                    <code className="block break-all font-mono text-[12px] text-ink-primary">
                      {cmd}
                    </code>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Five-Component Tree + File Preview */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader
                title="Five-Component Harbor Tree"
                description="Real file sizes inside the task package"
              />
              <div className="space-y-4 p-4">
                {HARBOR_COMPONENTS.map((comp) => (
                  <div key={comp.key} className="space-y-1">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {comp.label}
                    </div>
                    {comp.requiredPaths.map((p) => {
                      const entry = previewFilesByPath[p];
                      const missing = !entry || entry.size_bytes === 0;
                      const active = activePreviewFile?.path === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSelectedFile(p)}
                          className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left font-mono text-[12px] transition-colors ${
                            active
                              ? "bg-surface-3 text-ember-text"
                              : "text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                          }`}
                        >
                          <span className="truncate">{p}</span>
                          {missing ? (
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-tertiary">
                              <FileMinus className="h-3 w-3" strokeWidth={1.5} />
                              <span>Not generated yet</span>
                            </span>
                          ) : (
                            <span className="shrink-0 text-[11px] tabular-nums text-ink-tertiary">
                              {formatBytes(entry.size_bytes)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title={activePreviewFile?.path || selectedFile}
                description={
                  activePreviewFile && activePreviewFile.size_bytes > 0
                    ? formatBytes(activePreviewFile.size_bytes)
                    : "Not generated yet"
                }
                action={
                  formattedPreviewContent ? (
                    <CopyButton value={formattedPreviewContent} label="Copy" />
                  ) : undefined
                }
              />
              <div className="p-4">
                <pre
                  tabIndex={0}
                  aria-label="Selected Harbor package file preview"
                  className="max-h-[460px] overflow-auto rounded-[8px] border border-border bg-surface-2/60 p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary"
                >
                  {formattedPreviewContent ||
                    "Not generated yet. Complete earlier pipeline steps to populate this Harbor artifact."}
                </pre>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Export History"
          description="Immutable SHA-256 verified per-task ZIP archives"
        />
        <div className="p-5">
          {historyLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : historyIsError ? (
            <ErrorState
              title="Unable to load export history"
              message={humanizeApiError(historyError, "Failed to load export records")}
              onRetry={() => refetchHistory()}
              retrying={historyFetching}
            />
          ) : !history || history.length === 0 ? (
            <EmptyState
              icon={<FileArchive className="h-5 w-5" strokeWidth={1.5} />}
              title="No task packages exported yet"
              description="Once a task passes Harbor validation and quality gates, export it above to download the Harbor ZIP archive."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[13px] tabular-nums">
                <thead className="border-b border-border text-ink-tertiary">
                  <tr>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Export ID</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Package Format</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Checksum (SHA-256)</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Status</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Created</th>
                    <th scope="col" className="py-2.5 font-medium">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-ink-primary">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4">{item.id.slice(0, 8)}</td>
                      <td className="py-2.5 pr-4 text-ink-secondary">
                        Harbor {item.adapter_version}
                      </td>
                      <td className="py-2.5 pr-4 text-ink-tertiary">
                        {item.checksum_sha256 ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span>{`${item.checksum_sha256.slice(0, 16)}...`}</span>
                            <CopyButton value={item.checksum_sha256} label="Copy SHA-256" />
                          </div>
                        ) : (
                          "N/A"
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusChip status={item.package_valid ? "ready" : "failed"} />
                      </td>
                      <td className="py-2.5 pr-4 text-ink-secondary">
                        <Timestamp value={item.created_at} />
                      </td>
                      <td className="py-2.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleDownloadZip(item.id)}
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>ZIP</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
