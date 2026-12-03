import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FileMinus,
  Info,
  PackageCheck,
  ShieldAlert,
} from "lucide-react";
import {
  apiFetch,
  getStoredToken,
  humanizeApiError,
  notifyUnauthorized,
  refreshAccessToken,
} from "../lib/api";
import type { ExportPreview, TaskExportRecord, TaskRecord } from "../types/api";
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
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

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

  const [selectedFile, setSelectedFile] = useState<string>("manifest.json");
  const [adapterTechOpen, setAdapterTechOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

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
      toast.success("Export sealed", `Bundle ${created.id.slice(0, 8)} verified cleanly.`);
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Export failed");
      setExportError(msg);
      toast.error("Export failed", msg);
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
      anchor.download = `taskforge-export-${exportId.slice(0, 8)}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Archive downloaded", `taskforge-export-${exportId.slice(0, 8)}.zip`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to download ZIP archive";
      setExportError(msg);
      toast.error("Download failed", msg);
    }
  };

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

  const taskOptions = eligibleTasks.map((t) => ({
    value: t.id,
    label: t.title.slice(0, 44),
    hint: shortSha(t.starting_commit_sha),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Export Center"
        description="Inspect package contents, verify adapter completeness, and download SHA-256 verified ZIP archives."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-72">
              <Select
                aria-label="Select task"
                value={selectedTaskId}
                onChange={(val) =>
                  navigate(
                    repoQuery
                      ? `/app/exports/${val}?repo=${encodeURIComponent(repoQuery)}`
                      : `/app/exports/${val}`,
                  )
                }
                options={taskOptions}
                disabled={tasksLoading || eligibleTasks.length === 0}
                placeholder="No tasks available"
              />
            </div>

            {canMutate && selectedTask ? (
              <Button
                onClick={() => exportMutation.mutate()}
                disabled={exportMutation.isPending || !preview?.package_valid}
              >
                <PackageCheck className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {exportMutation.isPending
                    ? "Packaging ZIP..."
                    : preview?.package_valid
                      ? "Export Verified Package"
                      : "Export Blocked"}
                </span>
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Calm Adapter Notice with collapsible schema details */}
      <div className="rounded-[10px] border border-border-strong bg-surface-2/85 p-3.5 text-[13px] leading-[20px] text-ink-secondary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-ink-primary">
            <Info className="h-4 w-4 shrink-0 text-tungsten" strokeWidth={1.5} />
            <span>
              Exporting through the local reference{" "}
              <code className="rounded-[4px] bg-surface-3 px-1.5 py-0.5 font-mono text-[12px] text-ink-primary">
                TaskExportAdapter
              </code>{" "}
              format. Custom benchmark schemas can be swapped cleanly in the backend adapter layer.
            </span>
          </span>
          <button
            type="button"
            onClick={() => setAdapterTechOpen((p) => !p)}
            aria-expanded={adapterTechOpen}
            className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 font-mono text-[11.5px] text-ink-tertiary hover:bg-surface-3 hover:text-ink-primary"
          >
            {adapterTechOpen ? (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            <span>Schema details</span>
          </button>
        </div>
        {adapterTechOpen ? (
          <div className="mt-2.5 border-t border-border pt-2 font-mono text-[12px] text-ink-tertiary">
            Adapter: {preview?.adapter_name || "innodata-placeholder-adapter"} | Schema status:{" "}
            {preview?.schema_status || "UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED"}
          </div>
        ) : null}
      </div>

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
            description="Generate, implement, and validate a task before building an export package."
          />
        </Card>
      ) : previewIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load export preview"
            message={humanizeApiError(previewError, "Failed to inspect export package")}
            onRetry={() => refetchPreview()}
            retrying={previewFetching}
          />
        </Card>
      ) : preview ? (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Adapter Validation Gate"
              description={`Adapter ${preview.adapter_name} v${preview.adapter_version}`}
              action={
                <Badge tone={preview.package_valid ? "success" : "danger"}>
                  {preview.package_valid ? "READY FOR EXPORT" : "BLOCKED / INCOMPLETE"}
                </Badge>
              }
            />
            <div className="p-5 text-[14px]">
              {preview.package_valid ? (
                <div className="flex items-center gap-2 text-verified">
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>
                    All required task specification, reference diff, feature test diff, and PASSED
                    sandbox validation artifacts are present.
                  </span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-danger">
                    <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>
                      Export is blocked until all missing or failing requirements are resolved:
                    </span>
                  </div>
                  <ul className="list-disc space-y-1 pl-6 font-mono text-[12.5px] text-warning">
                    {preview.missing_fields.map((field) => (
                      <li key={field}>{field}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader title="Package Files" description="Files included in ZIP archive" />
              <div className="space-y-1 p-3">
                {preview.files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedFile(f.path)}
                    className={`flex w-full items-center justify-between rounded-[6px] px-3 py-2 text-left font-mono text-[12.5px] transition-colors duration-150 ${
                      activePreviewFile?.path === f.path
                        ? "bg-surface-3 text-ember-text"
                        : "text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                    }`}
                  >
                    <span className="truncate">{f.path}</span>
                    {f.size_bytes === 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-tertiary">
                        <FileMinus className="h-3 w-3" strokeWidth={1.5} />
                        <span>Not generated yet</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] tabular-nums text-ink-tertiary">
                        {formatBytes(f.size_bytes)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title={activePreviewFile?.path || "File Preview"}
                description={
                  activePreviewFile
                    ? activePreviewFile.size_bytes === 0
                      ? "Not generated yet"
                      : formatBytes(activePreviewFile.size_bytes)
                    : "Select a file"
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
                  aria-label="Selected package file preview"
                  className="max-h-96 overflow-auto rounded-[8px] border border-border bg-surface-2/60 p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
                >
                  {formattedPreviewContent || "Not generated yet. Complete earlier pipeline steps to populate this artifact."}
                </pre>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Export History"
          description="Immutable SHA-256 verified task packages exported from verified runs"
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
              description="Once a task passes isolated validation, export it above to produce a downloadable ZIP package."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[13px] tabular-nums">
                <thead className="border-b border-border text-ink-tertiary">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Export ID</th>
                    <th className="py-2.5 pr-4 font-medium">Adapter</th>
                    <th className="py-2.5 pr-4 font-medium">Checksum (SHA-256)</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Created</th>
                    <th className="py-2.5 font-medium">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-ink-primary">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4">{item.id.slice(0, 8)}</td>
                      <td className="py-2.5 pr-4 text-ink-secondary">
                        {item.adapter_name} ({item.adapter_version})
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
