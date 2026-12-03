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
import { apiFetch, ApiError, humanizeApiError } from "../lib/api";
import type { RepoAnalysis, RepoFileContent, Repository } from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CopyButton,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { FileTreeView } from "../components/explorer/FileTreeView";
import { ModuleGraphView } from "../components/explorer/ModuleGraphView";
import { useChartPalette } from "../lib/chartTheme";
import { shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

type ExplorerTab = "overview" | "files" | "graph" | "endpoints" | "tests";

export function ExplorerPage() {
  const { repositoryId } = useParams<{ repositoryId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const palette = useChartPalette();
  const { user } = useAuth();
  const { activeRepoId, setActiveRepoId } = usePreferences();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const [activeTab, setActiveTab] = useState<ExplorerTab>("overview");
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const {
    data: repositories,
    isLoading: reposLoading,
    isError: reposIsError,
    error: reposError,
    refetch: refetchRepos,
    isFetching: reposFetching,
  } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const readyRepos = useMemo(
    () => (repositories || []).filter((r) => r.status === "ready"),
    [repositories],
  );

  const selectedRepoId =
    repositoryId ||
    (activeRepoId && readyRepos.some((r) => r.id === activeRepoId) ? activeRepoId : "") ||
    readyRepos[0]?.id ||
    "";
  const selectedRepo = readyRepos.find((r) => r.id === selectedRepoId) || null;

  useEffect(() => {
    setSelectedFilePath(null);
    setAnalysisError(null);
  }, [selectedRepoId]);

  const {
    data: analysis,
    isLoading: analysisLoading,
    isError: analysisIsError,
    error: fetchError,
    refetch: refetchAnalysis,
    isFetching: analysisFetching,
  } = useQuery({
    queryKey: ["repo-analysis", selectedRepoId],
    queryFn: () => apiFetch<RepoAnalysis>(`/repositories/${selectedRepoId}/analysis`),
    enabled: Boolean(selectedRepoId),
    retry: false,
  });

  const {
    data: fileContent,
    isLoading: fileLoading,
    isError: fileIsError,
    error: fileError,
    refetch: refetchFile,
    isFetching: fileFetching,
  } = useQuery({
    queryKey: ["repo-file", selectedRepoId, selectedFilePath],
    queryFn: () =>
      apiFetch<RepoFileContent>(
        `/repositories/${selectedRepoId}/file?path=${encodeURIComponent(selectedFilePath!)}`,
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
      toast.success(
        "Static analysis complete",
        `${data.module_graph.nodes.length} modules indexed across ${Object.keys(data.languages).length} languages.`,
      );
    },
    onError: (err) => {
      const msg = humanizeApiError(err, "Failed to run repository analysis");
      setAnalysisError(msg);
      toast.error("Analysis failed", msg);
    },
  });

  const languageChartData = useMemo(() => {
    if (!analysis) return [];
    return Object.entries(analysis.languages)
      .slice(0, 8)
      .map(([language, files]) => ({ language, files }));
  }, [analysis]);

  const notAnalyzedYet = fetchError instanceof ApiError && fetchError.status === 404;

  const tabs: Array<{ id: ExplorerTab; label: string; icon: typeof Cpu }> = [
    { id: "overview", label: "Architecture & Stack", icon: Cpu },
    { id: "files", label: "File Tree & Code", icon: FolderTree },
    { id: "graph", label: "Module Graph", icon: Network },
    {
      id: "endpoints",
      label: `API Inventory (${analysis?.api_endpoints.length ?? 0})`,
      icon: RouteIcon,
    },
    {
      id: "tests",
      label: `Test Inventory (${analysis?.test_inventory.length ?? 0})`,
      icon: FlaskConical,
    },
  ];

  const repoOptions = readyRepos.map((repo) => ({
    value: repo.id,
    label: `${repo.owner_name}/${repo.repo_name}`,
    hint: shortSha(repo.resolved_commit_sha),
  }));

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
            Repository Intelligence Explorer
          </h1>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-secondary">
            Static AST, Tree-sitter, and manifest analysis executed against immutable snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="w-64">
            <Select
              aria-label="Select repository"
              value={selectedRepoId}
              onChange={(val) => {
                setActiveRepoId(val);
                navigate(`/app/explorer/${val}`);
              }}
              options={repoOptions}
              disabled={reposLoading || readyRepos.length === 0}
              placeholder="No ready repositories"
            />
          </div>

          {canMutate && selectedRepo ? (
            <Button
              onClick={() => analyzeMutation.mutate(selectedRepo.id)}
              disabled={analyzeMutation.isPending}
            >
              <Play className="h-4 w-4" strokeWidth={1.5} />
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
      </Card>

      {analysisError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
          <span>{analysisError}</span>
        </div>
      ) : null}

      {reposLoading || (selectedRepoId && analysisLoading) ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      ) : reposIsError ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load repositories"
            message={humanizeApiError(reposError, "Failed to load repositories")}
            onRetry={() => refetchRepos()}
            retrying={reposFetching}
          />
        </Card>
      ) : !selectedRepo ? (
        <Card className="p-6">
          <EmptyState
            icon={<FileCode2 className="h-5 w-5" strokeWidth={1.5} />}
            title="No ready repositories available"
            description="Connect and clone a repository in Repository Workspace before inspecting its architecture."
            action={
              <Button variant="secondary" size="sm" onClick={() => navigate("/app/repositories")}>
                Go to Repositories
              </Button>
            }
          />
        </Card>
      ) : analysisIsError && !notAnalyzedYet ? (
        <Card className="p-6">
          <ErrorState
            title="Unable to load repository analysis"
            message={humanizeApiError(fetchError, "Failed to load static analysis")}
            onRetry={() => refetchAnalysis()}
            retrying={analysisFetching}
          />
        </Card>
      ) : notAnalyzedYet || !analysis ? (
        <Card className="p-6">
          <EmptyState
            icon={<Cpu className="h-5 w-5" strokeWidth={1.5} />}
            title="No analysis run yet for this repository"
            description={`Run static analysis on ${selectedRepo.owner_name}/${selectedRepo.repo_name} (${shortSha(selectedRepo.resolved_commit_sha)}) to inspect its file tree, module graph, APIs, and test suite.`}
            action={
              canMutate ? (
                <Button
                  size="sm"
                  onClick={() => analyzeMutation.mutate(selectedRepo.id)}
                  disabled={analyzeMutation.isPending}
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{analyzeMutation.isPending ? "Analyzing..." : "Run Static Analysis"}</span>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border pb-3"
            role="tablist"
            aria-label="Explorer sections"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-[8px] border px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "border-ember/50 bg-surface-3 text-ember-text"
                      : "border-transparent text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={1.5} />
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
                  description={
                    <>
                      Commit {analysis.commit_sha.slice(0, 12)} analyzed{" "}
                      <Timestamp value={analysis.created_at} />
                    </>
                  }
                />
                <div className="space-y-4 p-5">
                  <p className="text-[14px] leading-[22px] text-ink-primary">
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
                  <CardHeader
                    title="Language Breakdown"
                    description="Source files grouped by extension"
                  />
                  <div className="h-64 p-4">
                    {languageChartData.length === 0 ? (
                      <p className="text-[14px] text-ink-secondary">
                        No source language files counted.
                      </p>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={languageChartData}>
                          <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                          <XAxis dataKey="language" stroke={palette.axisStroke} fontSize={12} />
                          <YAxis
                            stroke={palette.axisStroke}
                            fontSize={12}
                            allowDecimals={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: palette.tooltipBg,
                              borderColor: palette.tooltipBorder,
                              color: palette.tooltipText,
                              borderRadius: "8px",
                              fontSize: "12.5px",
                            }}
                          />
                          <Bar dataKey="files" fill={palette.ember} radius={[4, 4, 0, 0]} />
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
                  <div className="space-y-2 p-5">
                    {Object.keys(analysis.detected_commands).length === 0 ? (
                      <p className="text-[14px] text-ink-secondary">
                        No build, lint, or test commands declared in repository manifests.
                      </p>
                    ) : (
                      Object.entries(analysis.detected_commands).map(([key, cmd]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-3 rounded-[6px] border border-border bg-canvas px-3 py-2 font-mono text-[12.5px]"
                        >
                          <span className="text-ink-secondary">{key}</span>
                          <span className="text-tungsten">{cmd}</span>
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
                <div className="max-h-72 overflow-y-auto p-5">
                  {analysis.dependencies.length === 0 ? (
                    <p className="text-[14px] text-ink-secondary">No declared dependencies found.</p>
                  ) : (
                    <table className="w-full text-left font-mono text-[13px]">
                      <thead className="border-b border-border text-ink-tertiary">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Package</th>
                          <th className="py-2 pr-4 font-medium">Version</th>
                          <th className="py-2 pr-4 font-medium">Group</th>
                          <th className="py-2 font-medium">Manifest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink-primary">
                        {analysis.dependencies.map((dep, idx) => (
                          <tr key={`${dep.name}-${dep.source}-${idx}`}>
                            <td className="py-2 pr-4 font-medium">{dep.name}</td>
                            <td className="py-2 pr-4 text-ink-secondary">{dep.version_spec}</td>
                            <td className="py-2 pr-4">
                              <StatusChip status={dep.group} />
                            </td>
                            <td className="py-2 text-ink-tertiary">{dep.source}</td>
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
                  action={
                    fileContent?.content ? (
                      <CopyButton value={fileContent.content} label="Copy File" />
                    ) : undefined
                  }
                />
                <div className="p-5">
                  {!selectedFilePath ? (
                    <p className="text-[14px] text-ink-secondary">
                      Click any file on the left to read it directly from the immutable snapshot.
                    </p>
                  ) : fileLoading ? (
                    <Skeleton className="h-80 w-full" />
                  ) : fileIsError ? (
                    <ErrorState
                      title="Unable to load file preview"
                      message={humanizeApiError(fileError, "Failed to read repository file")}
                      onRetry={() => refetchFile()}
                      retrying={fileFetching}
                    />
                  ) : fileContent ? (
                    <pre className="max-h-[520px] overflow-auto rounded-[8px] border border-border bg-canvas p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary">
                      {fileContent.content}
                    </pre>
                  ) : (
                    <EmptyState
                      icon={<FileCode2 className="h-5 w-5" strokeWidth={1.5} />}
                      title="Empty file response"
                      description="The file returned no inspectable text content."
                    />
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
              <div className="p-5">
                <ModuleGraphView
                  nodes={analysis.module_graph.nodes || []}
                  edges={analysis.module_graph.edges || []}
                  apiEndpoints={analysis.api_endpoints}
                  testInventory={analysis.test_inventory}
                  fileTree={analysis.file_tree}
                  onInspectFile={(filePath) => {
                    setSelectedFilePath(filePath);
                    setActiveTab("files");
                  }}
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
              <div className="p-5">
                {analysis.api_endpoints.length === 0 ? (
                  <EmptyState
                    icon={<RouteIcon className="h-5 w-5" strokeWidth={1.5} />}
                    title="No HTTP endpoints detected"
                    description="FastAPI, Flask, Express, and Fastify routes appear here when present in source files."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[13px] tabular-nums">
                      <thead className="border-b border-border text-ink-tertiary">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Method</th>
                          <th className="py-2 pr-4 font-medium">Path</th>
                          <th className="py-2 pr-4 font-medium">Handler</th>
                          <th className="py-2 pr-4 font-medium">Location</th>
                          <th className="py-2 font-medium">Framework</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink-primary">
                        {analysis.api_endpoints.map((ep, idx) => (
                          <tr key={`${ep.method}-${ep.path}-${idx}`}>
                            <td className="py-2.5 pr-4">
                              <Badge tone="info">{ep.method}</Badge>
                            </td>
                            <td className="py-2.5 pr-4 text-tungsten">{ep.path}</td>
                            <td className="py-2.5 pr-4">{ep.handler}</td>
                            <td className="py-2.5 pr-4 text-ink-secondary">
                              {ep.file_path}:{ep.line_number}
                            </td>
                            <td className="py-2.5 text-ink-tertiary">{ep.framework}</td>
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
              <div className="p-5">
                {analysis.test_inventory.length === 0 ? (
                  <EmptyState
                    icon={<FlaskConical className="h-5 w-5" strokeWidth={1.5} />}
                    title="No tests discovered"
                    description="Pytest functions, unittest classes, and Jest/Vitest specs appear here when detected."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[13px] tabular-nums">
                      <thead className="border-b border-border text-ink-tertiary">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Test Name</th>
                          <th className="py-2 pr-4 font-medium">Framework</th>
                          <th className="py-2 pr-4 font-medium">Kind</th>
                          <th className="py-2 font-medium">File Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink-primary">
                        {analysis.test_inventory.map((test, idx) => (
                          <tr key={`${test.file_path}-${test.test_name}-${idx}`}>
                            <td className="py-2.5 pr-4 text-verified">{test.test_name}</td>
                            <td className="py-2.5 pr-4 text-ink-secondary">{test.framework}</td>
                            <td className="py-2.5 pr-4 text-ink-tertiary">{test.kind}</td>
                            <td className="py-2.5 text-ink-secondary">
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
