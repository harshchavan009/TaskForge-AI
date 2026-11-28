import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileArchive,
  Info,
  PackageCheck,
  ShieldAlert,
} from "lucide-react";
import { apiFetch, ApiError, getStoredToken } from "../lib/api";
import type { ExportPreview, TaskExportRecord, TaskRecord } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { formatBytes, formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

export function ExportPage() {
  const { taskId } = useParams<{ taskId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [selectedFile, setSelectedFile] = useState<string>("manifest.json");
  const [exportError, setExportError] = useState<string | null>(null);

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

  const { data: preview, isLoading: previewLoading } = useQuery({
    queryKey: ["export-preview", selectedTaskId],
    queryFn: () => apiFetch<ExportPreview>(`/tasks/${selectedTaskId}/export-preview`),
    enabled: Boolean(selectedTaskId),
  });

  const { data: history, isLoading: historyLoading } = useQuery({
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
    onSuccess: () => {
      setExportError(null);
      queryClient.invalidateQueries({ queryKey: ["exports-history"] });
      queryClient.invalidateQueries({ queryKey: ["tasks-all"] });
    },
    onError: (err) => {
      setExportError(err instanceof ApiError ? err.message : "Export failed");
    },
  });

  const handleDownloadZip = async (exportId: string) => {
    setExportError(null);
    try {
      const token = getStoredToken();
      const response = await fetch(`/api/v1/exports/${exportId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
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
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to download ZIP archive");
    }
  };

  const activePreviewFile = useMemo(() => {
    if (!preview?.files?.length) return null;
    return preview.files.find((f) => f.path === selectedFile) || preview.files[0];
  }, [preview, selectedFile]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Task Export Center
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Inspect package contents, validate completeness against the task interface adapter, and download reproducible ZIP archives.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select task"
            value={selectedTaskId}
            onChange={(e) => navigate(`/app/exports/${e.target.value}`)}
            disabled={tasksLoading || eligibleTasks.length === 0}
            className="max-w-xs rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {eligibleTasks.length === 0 ? (
              <option value="">No tasks available</option>
            ) : (
              eligibleTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title.slice(0, 44)} ({shortSha(t.starting_commit_sha)})
                </option>
              ))
            )}
          </select>

          {canMutate && selectedTask ? (
            <Button
              onClick={() => exportMutation.mutate()}
              disabled={exportMutation.isPending || !preview?.package_valid}
            >
              <PackageCheck className="h-4 w-4" />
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
      </div>

      <div className="flex items-start gap-2.5 rounded-md border border-sky-900/70 bg-sky-950/30 p-3 text-xs text-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <span>
          Adapter Notice: Using isolated placeholder adapter{" "}
          <code className="font-mono text-sky-300">
            {preview?.adapter_name || "innodata-placeholder-adapter"}
          </code>{" "}
          ({preview?.schema_status || "UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED"}).
          Official Innodata task interface schema can be plugged directly into{" "}
          <code className="font-mono text-sky-300">TaskExportAdapter</code> without modifying validation evidence.
        </span>
      </div>

      {exportError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{exportError}</span>
        </div>
      ) : null}

      {tasksLoading || (selectedTaskId && previewLoading) ? (
        <Skeleton className="h-72 w-full" />
      ) : !selectedTask ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileArchive className="h-5 w-5" />}
            title="No tasks available yet"
            description="Generate, implement, and validate a task before building an export package."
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
            <div className="p-4 text-xs">
              {preview.package_valid ? (
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    All required task specification, reference diff, feature test diff, and PASSED sandbox validation artifacts are present.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-red-300">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      Export is blocked until all missing or failing requirements are resolved:
                    </span>
                  </div>
                  <ul className="list-disc space-y-1 pl-6 font-mono text-[11px] text-amber-300">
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
                    className={`flex w-full items-center justify-between rounded px-3 py-2 text-left font-mono text-xs transition-colors ${
                      activePreviewFile?.path === f.path
                        ? "bg-elevated text-accent"
                        : "text-slate-300 hover:bg-slate-800/60"
                    }`}
                  >
                    <span className="truncate">{f.path}</span>
                    <span className="text-[10px] text-slate-500">{formatBytes(f.size_bytes)}</span>
                  </button>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader
                title={activePreviewFile?.path || "File Preview"}
                description={
                  activePreviewFile ? `${formatBytes(activePreviewFile.size_bytes)}` : "Select a file"
                }
              />
              <div className="p-4">
                <pre className="max-h-96 overflow-auto rounded-md border border-slate-800 bg-canvas p-4 font-mono text-xs text-slate-200">
                  {activePreviewFile?.content_preview || "(Empty file)"}
                </pre>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Export History"
          description="Immutable SHA-256 verified task packages exported from database records"
        />
        <div className="p-4">
          {historyLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !history || history.length === 0 ? (
            <EmptyState
              icon={<FileArchive className="h-5 w-5" />}
              title="No task packages exported yet"
              description="Once a task passes isolated validation, export it above to produce a downloadable ZIP package."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-border text-slate-400">
                  <tr>
                    <th className="py-2 pr-4">Export ID</th>
                    <th className="py-2 pr-4">Adapter</th>
                    <th className="py-2 pr-4">Checksum (SHA-256)</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Created</th>
                    <th className="py-2">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-slate-200">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-4">{item.id.slice(0, 8)}</td>
                      <td className="py-2 pr-4 text-slate-300">
                        {item.adapter_name} ({item.adapter_version})
                      </td>
                      <td className="py-2 pr-4 text-slate-400">
                        {item.checksum_sha256 ? `${item.checksum_sha256.slice(0, 16)}...` : "N/A"}
                      </td>
                      <td className="py-2 pr-4">
                        <Badge tone={statusTone(item.package_valid ? "ready" : "failed")}>
                          {item.package_valid ? "valid" : "invalid"}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4 text-slate-400">{formatTimestamp(item.created_at)}</td>
                      <td className="py-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleDownloadZip(item.id)}
                        >
                          <Download className="h-3.5 w-3.5" />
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
