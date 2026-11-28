import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Cpu,
  FileCode2,
  FlaskConical,
  FolderTree,
  Network,
  Play,
  Route as RouteIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, ApiError } from "../lib/api";
import type { RepoAnalysis, RepoFileContent, Repository } from "../types/api";
import { Badge, statusTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { EmptyState, Skeleton } from "../components/ui/EmptyState";
import { FileTreeView } from "../components/explorer/FileTreeView";
import { ModuleGraphView } from "../components/explorer/ModuleGraphView";
import { formatTimestamp, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";

type ExplorerTab = "overview" | "files" | "graph" | "endpoints" | "tests";

export function ExplorerPage() {
  const { repositoryId } = useParams<{ repositoryId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [activeTab, setActiveTab] = useState<ExplorerTab>("overview");
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const { data: repositories, isLoading: reposLoading } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const readyRepos = useMemo(
    () => (repositories || []).filter((r) => r.status === "ready"),
    [repositories]
  );

  const selectedRepoId = repositoryId || readyRepos[0]?.id || "";
  const selectedRepo = readyRepos.find((r) => r.id === selectedRepoId) || null;

  useEffect(() => {
    setSelectedFilePath(null);
    setAnalysisError(null);
  }, [selectedRepoId]);

  const {
    data: analysis,
    isLoading: analysisLoading,
    error: fetchError,
  } = useQuery({
    queryKey: ["repo-analysis", selectedRepoId],
    queryFn: () => apiFetch<RepoAnalysis>(`/repositories/${selectedRepoId}/analysis`),
    enabled: Boolean(selectedRepoId),
    retry: false,
  });

  const { data: fileContent, isLoading: fileLoading } = useQuery({
    queryKey: ["repo-file", selectedRepoId, selectedFilePath],
    queryFn: () =>
      apiFetch<RepoFileContent>(
        `/repositories/${selectedRepoId}/file?path=${encodeURIComponent(selectedFilePath!)}`
      ),
    enabled: Boolean(selectedRepoId && selectedFilePath),
  });

  const analyzeMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiFetch<RepoAnalysis>(`/repositories/${repoId}/analyze`, { method: "POST" }),
    onSuccess: (data) => {
      setAnalysisError(null);
      queryClient.setQueryData(["repo-analysis", data.repository_id], data);
      queryClient.invalidateQueries({ queryKey: ["repositories"] });
    },
    onError: (err) => {
      setAnalysisError(err instanceof ApiError ? err.message : "Failed to run repository analysis");
    },
  });

  const languageChartData = useMemo(() => {
    if (!analysis) return [];
    return Object.entries(analysis.languages)
      .slice(0, 8)
      .map(([language, files]) => ({ language, files }));
  }, [analysis]);

  const notAnalyzedYet =
    fetchError instanceof ApiError && fetchError.status === 404;

  const tabs: Array<{ id: ExplorerTab; label: string; icon: typeof Cpu }> = [
    { id: "overview", label: "Architecture & Stack", icon: Cpu },
    { id: "files", label: "File Tree & Code", icon: FolderTree },
    { id: "graph", label: "Module Graph", icon: Network },
    { id: "endpoints", label: `API Inventory (${analysis?.api_endpoints.length ?? 0})`, icon: RouteIcon },
    { id: "tests", label: `Test Inventory (${analysis?.test_inventory.length ?? 0})`, icon: FlaskConical },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Repository Intelligence Explorer
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Static AST, Tree-sitter, and manifest analysis executed against immutable snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select repository"
            value={selectedRepoId}
            onChange={(e) => navigate(`/app/explorer/${e.target.value}`)}
            disabled={reposLoading || readyRepos.length === 0}
            className="rounded-md border border-slate-700 bg-surface px-3 py-2 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {readyRepos.length === 0 ? (
              <option value="">No ready repositories</option>
            ) : (
              readyRepos.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.owner_name}/{repo.repo_name} ({shortSha(repo.resolved_commit_sha)})
                </option>
              ))
            )}
          </select>

          {canMutate && selectedRepo ? (
            <Button
              onClick={() => analyzeMutation.mutate(selectedRepo.id)}
              disabled={analyzeMutation.isPending}
            >
              <Play className="h-4 w-4" />
              <span>
                {analyzeMutation.isPending
                  ? "Analyzing..."
                  : analysis
                    ? "Re-run Analysis"
                    : "Run Static Analysis"}
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {analysisError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{analysisError}</span>
        </div>
      ) : null}

      {reposLoading || (selectedRepoId && analysisLoading) ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      ) : !selectedRepo ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileCode2 className="h-5 w-5" />}
            title="No ready repositories available"
            description="Connect and clone a repository in Repository Workspace before inspecting its architecture."
            action={
              <Button variant="secondary" size="sm" onClick={() => navigate("/app/repositories")}>
                Go to Repositories
              </Button>
            }
          />
        </Card>
      ) : notAnalyzedYet || !analysis ? (
        <Card className="p-6">
          <EmptyState
            icon={<Cpu className="h-5 w-5" />}
            title="No analysis run yet for this repository"
            description={`Run static analysis on ${selectedRepo.owner_name}/${selectedRepo.repo_name} (${shortSha(selectedRepo.resolved_commit_sha)}) to inspect its file tree, module graph, APIs, and test suite.`}
            action={
              canMutate ? (
                <Button
                  size="sm"
                  onClick={() => analyzeMutation.mutate(selectedRepo.id)}
                  disabled={analyzeMutation.isPending}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{analyzeMutation.isPending ? "Analyzing..." : "Run Static Analysis"}</span>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-sky-700 bg-elevated text-accent"
                      : "border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === "overview" ? (
            <div className="space-y-6">
              <Card>
                <CardHeader
                  title="Architecture Summary"
                  description={`Commit ${analysis.commit_sha.slice(0, 12)} analyzed ${formatTimestamp(analysis.created_at)}`}
                />
                <div className="space-y-4 p-4">
                  <p className="text-sm leading-relaxed text-slate-200">
                    {analysis.architecture_summary}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {analysis.frameworks.map((fw) => (
                      <Badge key={fw} tone="info">
                        {fw}
                      </Badge>
                    ))}
                    {analysis.test_frameworks.map((tf) => (
                      <Badge key={tf} tone="success">
                        {tf}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader title="Language Breakdown" description="Source files grouped by extension" />
                  <div className="h-64 p-4">
                    {languageChartData.length === 0 ? (
                      <p className="text-xs text-slate-400">No source language files counted.</p>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={languageChartData}>
                          <CartesianGrid stroke="#1F2937" strokeDasharray="3 3" />
                          <XAxis dataKey="language" stroke="#94A3B8" fontSize={11} />
                          <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#111827",
                              borderColor: "#334155",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="files" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </Card>

                <Card>
                  <CardHeader
                    title="Detected Commands"
                    description="Commands inferred directly from repository configuration"
                  />
                  <div className="space-y-2 p-4">
                    {Object.keys(analysis.detected_commands).length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No build, lint, or test commands declared in repository manifests.
                      </p>
                    ) : (
                      Object.entries(analysis.detected_commands).map(([key, cmd]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-3 rounded border border-slate-800 bg-canvas px-3 py-2 font-mono text-xs"
                        >
                          <span className="text-slate-400">{key}</span>
                          <span className="text-sky-300">{cmd}</span>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              </div>

              <Card>
                <CardHeader
                  title={`Dependencies (${analysis.dependencies.length})`}
                  description="Parsed from pyproject.toml, requirements.txt, and package.json"
                />
                <div className="max-h-72 overflow-y-auto p-4">
                  {analysis.dependencies.length === 0 ? (
                    <p className="text-xs text-slate-400">No declared dependencies found.</p>
                  ) : (
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Package</th>
                          <th className="py-2 pr-4">Version</th>
                          <th className="py-2 pr-4">Group</th>
                          <th className="py-2">Manifest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-slate-200">
                        {analysis.dependencies.map((dep, idx) => (
                          <tr key={`${dep.name}-${dep.source}-${idx}`}>
                            <td className="py-2 pr-4 font-medium">{dep.name}</td>
                            <td className="py-2 pr-4 text-slate-400">{dep.version_spec}</td>
                            <td className="py-2 pr-4">
                              <Badge tone={statusTone(dep.group)}>{dep.group}</Badge>
                            </td>
                            <td className="py-2 text-slate-400">{dep.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </Card>
            </div>
          ) : null}

          {activeTab === "files" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-1">
                <CardHeader title="Repository Files" description="Read-only snapshot tree" />
                <div className="p-3">
                  <FileTreeView
                    tree={analysis.file_tree}
                    selectedPath={selectedFilePath}
                    onSelectFile={setSelectedFilePath}
                  />
                </div>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader
                  title={selectedFilePath || "File Inspector"}
                  description={
                    fileContent
                      ? `${fileContent.size_bytes} bytes`
                      : "Select a file from the tree to inspect its contents"
                  }
                />
                <div className="p-4">
                  {!selectedFilePath ? (
                    <p className="text-xs text-slate-400">
                      Click any file on the left to read it directly from the immutable snapshot.
                    </p>
                  ) : fileLoading ? (
                    <Skeleton className="h-80 w-full" />
                  ) : fileContent ? (
                    <pre className="max-h-[520px] overflow-auto rounded-md border border-slate-800 bg-canvas p-4 font-mono text-xs leading-relaxed text-slate-200">
                      {fileContent.content}
                    </pre>
                  ) : (
                    <p className="text-xs text-red-300">Unable to load file preview.</p>
                  )}
                </div>
              </Card>
            </div>
          ) : null}

          {activeTab === "graph" ? (
            <Card>
              <CardHeader
                title="Module Dependency Graph"
                description="Built from real Python AST and Tree-sitter import statements"
              />
              <div className="p-4">
                <ModuleGraphView
                  nodes={analysis.module_graph.nodes || []}
                  edges={analysis.module_graph.edges || []}
                />
              </div>
            </Card>
          ) : null}

          {activeTab === "endpoints" ? (
            <Card>
              <CardHeader
                title="API Endpoint Inventory"
                description="HTTP routes extracted from decorators and router calls"
              />
              <div className="p-4">
                {analysis.api_endpoints.length === 0 ? (
                  <EmptyState
                    icon={<RouteIcon className="h-5 w-5" />}
                    title="No HTTP endpoints detected"
                    description="FastAPI, Flask, Express, and Fastify routes appear here when present in source files."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Method</th>
                          <th className="py-2 pr-4">Path</th>
                          <th className="py-2 pr-4">Handler</th>
                          <th className="py-2 pr-4">Location</th>
                          <th className="py-2">Framework</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-slate-200">
                        {analysis.api_endpoints.map((ep, idx) => (
                          <tr key={`${ep.method}-${ep.path}-${idx}`}>
                            <td className="py-2 pr-4">
                              <Badge tone="info">{ep.method}</Badge>
                            </td>
                            <td className="py-2 pr-4 text-sky-300">{ep.path}</td>
                            <td className="py-2 pr-4">{ep.handler}</td>
                            <td className="py-2 pr-4 text-slate-400">
                              {ep.file_path}:{ep.line_number}
                            </td>
                            <td className="py-2 text-slate-400">{ep.framework}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </Card>
          ) : null}

          {activeTab === "tests" ? (
            <Card>
              <CardHeader
                title="Test Inventory"
                description="Test functions, classes, and specs discovered across the snapshot"
              />
              <div className="p-4">
                {analysis.test_inventory.length === 0 ? (
                  <EmptyState
                    icon={<FlaskConical className="h-5 w-5" />}
                    title="No tests discovered"
                    description="Pytest functions, unittest classes, and Jest/Vitest specs appear here when detected."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Test Name</th>
                          <th className="py-2 pr-4">Framework</th>
                          <th className="py-2 pr-4">Kind</th>
                          <th className="py-2">File Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-slate-200">
                        {analysis.test_inventory.map((test, idx) => (
                          <tr key={`${test.file_path}-${test.test_name}-${idx}`}>
                            <td className="py-2 pr-4 text-emerald-300">{test.test_name}</td>
                            <td className="py-2 pr-4 text-slate-300">{test.framework}</td>
                            <td className="py-2 pr-4 text-slate-400">{test.kind}</td>
                            <td className="py-2 text-slate-400">
                              {test.file_path}:{test.line_number}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
