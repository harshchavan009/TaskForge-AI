import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpDown,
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
  Cell,
  LabelList,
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
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Timestamp,
  useToast,
} from "../components/ui";
import { FileTreeView } from "../components/explorer/FileTreeView";
import { ModuleGraphView } from "../components/explorer/ModuleGraphView";
import { useChartPalette } from "../lib/chartTheme";
import { dedupeStringsCaseInsensitive, shortSha } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";

type ExplorerTab = "overview" | "files" | "graph" | "endpoints" | "tests";
const VALID_TABS: ExplorerTab[] = ["overview", "files", "graph", "endpoints", "tests"];

export function ExplorerPage() {
  const { repositoryId } = useParams<{ repositoryId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const palette = useChartPalette();
  const { user } = useAuth();
  const { activeRepoId, setActiveRepoId } = usePreferences();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const tabParam = searchParams.get("tab") as ExplorerTab | null;
  const activeTab: ExplorerTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : "overview";
  const setActiveTab = (nextTab: ExplorerTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  };

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [endpointSearch, setEndpointSearch] = useState(() => searchParams.get("epq") || "");
  const [endpointMethod, setEndpointMethod] = useState(() => searchParams.get("epm") || "ALL");
  const [endpointSortAsc, setEndpointSortAsc] = useState(true);

  const [testSearch, setTestSearch] = useState(() => searchParams.get("tq") || "");
  const [testFrameworkFilter, setTestFrameworkFilter] = useState(
    () => searchParams.get("tfw") || "ALL",
  );
  const [testSortAsc, setTestSortAsc] = useState(true);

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

  const urlRepoParam = searchParams.get("repo") || "";
  const selectedRepoId =
    (repositoryId && readyRepos.some((r) => r.id === repositoryId) ? repositoryId : "") ||
    (urlRepoParam && readyRepos.some((r) => r.id === urlRepoParam) ? urlRepoParam : "") ||
    (activeRepoId && readyRepos.some((r) => r.id === activeRepoId) ? activeRepoId : "") ||
    readyRepos[0]?.id ||
    "";
  const selectedRepo = readyRepos.find((r) => r.id === selectedRepoId) || null;

  useEffect(() => {
    if (repositoryId && readyRepos.some((r) => r.id === repositoryId) && activeRepoId !== repositoryId) {
      setActiveRepoId(repositoryId);
    }
  }, [repositoryId, readyRepos, activeRepoId, setActiveRepoId]);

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
    const entries = Object.entries(analysis.languages).sort(([, a], [, b]) => b - a);
    const total = entries.reduce((sum, [, count]) => sum + count, 0) || 1;
    return entries.slice(0, 8).map(([language, files], idx) => ({
      language,
      files,
      pct: Math.round((files / total) * 100),
      color: palette.series[idx % palette.series.length],
    }));
  }, [analysis, palette.series]);

  const deduplicatedFrameworks = useMemo(() => {
    if (!analysis) return [];
    return dedupeStringsCaseInsensitive([
      ...(analysis.frameworks || []),
      ...(analysis.test_frameworks || []),
    ]);
  }, [analysis]);

  const detectedCommandRows = useMemo(() => {
    if (!analysis) return [];
    const commands = analysis.detected_commands || {};
    const entries = Object.entries(commands).filter(([k]) => k.toLowerCase() !== "test");
    const testCmd = commands.test || commands.TEST || "";
    return [
      ...entries.map(([key, cmd]) => ({ key, cmd, detected: true })),
      {
        key: "test",
        cmd: testCmd || "No test command detected",
        detected: Boolean(testCmd),
      },
    ];
  }, [analysis]);

  const endpointMethods = useMemo(() => {
    const methods = new Set<string>();
    (analysis?.api_endpoints || []).forEach((ep) => methods.add(ep.method.toUpperCase()));
    return [
      { value: "ALL", label: "All methods" },
      ...Array.from(methods)
        .sort()
        .map((m) => ({ value: m, label: m })),
    ];
  }, [analysis]);

  const filteredEndpoints = useMemo(() => {
    const q = endpointSearch.trim().toLowerCase();
    const list = (analysis?.api_endpoints || []).filter((ep) => {
      if (endpointMethod !== "ALL" && ep.method.toUpperCase() !== endpointMethod) return false;
      if (!q) return true;
      return (
        ep.path.toLowerCase().includes(q) ||
        ep.handler.toLowerCase().includes(q) ||
        ep.file_path.toLowerCase().includes(q) ||
        ep.framework.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) =>
      endpointSortAsc ? a.path.localeCompare(b.path) : b.path.localeCompare(a.path),
    );
  }, [analysis, endpointSearch, endpointMethod, endpointSortAsc]);

  const testFrameworks = useMemo(() => {
    const fw = new Set<string>();
    (analysis?.test_inventory || []).forEach((t) => fw.add(t.framework));
    return [
      { value: "ALL", label: "All frameworks" },
      ...Array.from(fw)
        .sort()
        .map((f) => ({ value: f, label: f })),
    ];
  }, [analysis]);

  const filteredTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    const list = (analysis?.test_inventory || []).filter((t) => {
      if (testFrameworkFilter !== "ALL" && t.framework !== testFrameworkFilter) return false;
      if (!q) return true;
      const name = t.test_name || t.file_path || "";
      const pathStr = t.file_path || "";
      const fw = t.framework || "";
      return (
        name.toLowerCase().includes(q) ||
        pathStr.toLowerCase().includes(q) ||
        fw.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const aName = a.test_name || a.file_path || "";
      const bName = b.test_name || b.file_path || "";
      return testSortAsc ? aName.localeCompare(bName) : bName.localeCompare(aName);
    });
  }, [analysis, testSearch, testFrameworkFilter, testSortAsc]);

  const notAnalyzedYet = fetchError instanceof ApiError && fetchError.status === 404;

  const tabs: Array<{ id: ExplorerTab; label: string; icon: typeof Cpu }> = [
    { id: "overview", label: "Architecture & Stack", icon: Cpu },
    { id: "files", label: "File Tree & Code", icon: FolderTree },
    { id: "graph", label: "Module Graph", icon: Network },
    {
      id: "endpoints",
      label: `Public API (${analysis?.api_endpoints.length ?? 0})`,
      icon: RouteIcon,
    },
    {
      id: "tests",
      label: `Test Inventory (${analysis?.test_inventory.length ?? 0})`,
      icon: FlaskConical,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Code Explorer"
        description={
          selectedRepo
            ? `Inspecting immutable snapshot ${selectedRepo.owner_name}/${selectedRepo.repo_name} (${shortSha(selectedRepo.resolved_commit_sha)}) for the selected workspace repository.`
            : "Static source indexing and symbol dependency inspection on immutable snapshots."
        }
        actions={
          canMutate && selectedRepo ? (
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
          ) : null
        }
      />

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
            description="Connect and clone a repository in Repositories before inspecting its architecture."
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
                    {deduplicatedFrameworks.map((fw) => (
                      <Badge key={fw.toLowerCase()} tone="info">
                        {fw}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Language Breakdown"
                    description="Source files sorted by language with tabular counts"
                  />
                  <div className="space-y-4 p-4">
                    {languageChartData.length === 0 ? (
                      <p className="text-[14px] text-ink-secondary">
                        No source language files counted.
                      </p>
                    ) : (
                      <>
                        <div style={{ height: Math.max(180, languageChartData.length * 36) }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={languageChartData}
                              layout="vertical"
                              margin={{ top: 4, right: 38, left: 4, bottom: 4 }}
                            >
                              <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" horizontal={false} />
                              <XAxis
                                type="number"
                                stroke={palette.axisStroke}
                                fontSize={12}
                                allowDecimals={false}
                              />
                              <YAxis
                                type="category"
                                dataKey="language"
                                width={104}
                                interval={0}
                                stroke={palette.axisStroke}
                                fontSize={12}
                                tick={{ fill: palette.axisStroke }}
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
                              <Bar dataKey="files" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                                {languageChartData.map((entry) => (
                                  <Cell key={entry.language} fill={entry.color} />
                                ))}
                                <LabelList
                                  dataKey="files"
                                  position="right"
                                  fill={palette.axisStroke}
                                  fontSize={12}
                                />
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>

                        <div className="overflow-x-auto border-t border-border pt-3">
                          <table
                            aria-label="Source files by language"
                            className="w-full text-left font-mono text-[12px] tabular-nums"
                          >
                            <thead className="text-ink-tertiary">
                              <tr>
                                <th scope="col" className="py-1 pr-3 font-medium">Language</th>
                                <th scope="col" className="py-1 pr-3 text-right font-medium">Files</th>
                                <th scope="col" className="py-1 text-right font-medium">Share</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60 text-ink-primary">
                              {languageChartData.map((row) => (
                                <tr key={row.language}>
                                  <td className="flex items-center gap-2 py-1.5 pr-3">
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                                      style={{ backgroundColor: row.color }}
                                      aria-hidden="true"
                                    />
                                    <span>{row.language}</span>
                                  </td>
                                  <td className="py-1.5 pr-3 text-right">{row.files}</td>
                                  <td className="py-1.5 text-right text-ink-secondary">{row.pct}%</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                </Card>

                <Card>
                  <CardHeader
                    title="Detected Commands"
                    description="Build, install, run, and test commands from manifests"
                  />
                  <div className="space-y-2 p-5">
                    {detectedCommandRows.map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between gap-3 rounded-[8px] border border-border bg-surface-2/65 px-3 py-2 font-mono text-[12.5px]"
                      >
                        <span className="text-ink-secondary">{row.key}</span>
                        <span className={row.detected ? "text-tungsten" : "text-ink-tertiary"}>
                          {row.cmd}
                        </span>
                      </div>
                    ))}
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
                          <th scope="col" className="py-2 pr-4 font-medium">Package</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Version</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Group</th>
                          <th scope="col" className="py-2 font-medium">Manifest</th>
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
                    <pre className="max-h-[520px] overflow-auto rounded-[8px] border border-border bg-surface-2/60 p-4 font-mono text-[12.5px] leading-[20px] text-ink-primary">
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
                description="Built from Python AST and Tree-sitter import statements"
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
                title="Public API Symbols"
                description="Public symbols, module exports, functions, classes, and route bindings indexed from source files"
                action={
                  analysis.api_endpoints.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={endpointSearch}
                        onChange={(e) => setEndpointSearch(e.target.value)}
                        placeholder="Search symbol, handler, file..."
                        aria-label="Filter public API symbols"
                        className="w-48 font-mono text-[12.5px]"
                      />
                      <div className="w-36">
                        <Select
                          aria-label="Filter symbols by kind"
                          value={endpointMethod}
                          onChange={setEndpointMethod}
                          options={endpointMethods}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setEndpointSortAsc((p) => !p)}
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>{endpointSortAsc ? "A-Z" : "Z-A"}</span>
                      </Button>
                    </div>
                  ) : null
                }
              />
              <div className="p-5">
                {analysis.api_endpoints.length === 0 ? (
                  <EmptyState
                    icon={<RouteIcon className="h-5 w-5" strokeWidth={1.5} />}
                    title="No public API symbols indexed"
                    description="Static indexing currently extracts library module graphs and tests; top-level library public symbol extraction is logged in docs/BACKEND_REQUESTS.md. Inspect Architecture & Stack or Module Graph for indexed files and tests."
                  />
                ) : filteredEndpoints.length === 0 ? (
                  <EmptyState
                    icon={<RouteIcon className="h-5 w-5" strokeWidth={1.5} />}
                    title="No matching symbols"
                    description="Clear your search filter or kind selection to view all indexed symbols."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[13px] tabular-nums">
                      <thead className="border-b border-border text-ink-tertiary">
                        <tr>
                          <th scope="col" className="py-2 pr-4 font-medium">Method</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Path</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Handler</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Location</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Framework</th>
                          <th scope="col" className="py-2 text-right font-medium">Copy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink-primary">
                        {filteredEndpoints.map((ep, idx) => (
                          <tr key={`${ep.method}-${ep.path}-${idx}`}>
                            <td className="py-2.5 pr-4">
                              <Badge tone="info">{ep.method}</Badge>
                            </td>
                            <td className="py-2.5 pr-4 text-tungsten">{ep.path}</td>
                            <td className="py-2.5 pr-4">{ep.handler}</td>
                            <td className="py-2.5 pr-4 text-ink-secondary">
                              {ep.file_path}:{ep.line_number}
                            </td>
                            <td className="py-2.5 pr-4 text-ink-tertiary">{ep.framework}</td>
                            <td className="py-2.5 text-right">
                              <CopyButton value={`${ep.method} ${ep.path}`} label="Copy route" />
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

          {activeTab === "tests" ? (
            <Card>
              <CardHeader
                title="Test Inventory"
                description="Test functions, classes, and specs discovered across the snapshot"
                action={
                  analysis.test_inventory.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={testSearch}
                        onChange={(e) => setTestSearch(e.target.value)}
                        placeholder="Search test name or file..."
                        aria-label="Filter discovered tests"
                        className="w-48 font-mono text-[12.5px]"
                      />
                      <div className="w-40">
                        <Select
                          aria-label="Filter tests by framework"
                          value={testFrameworkFilter}
                          onChange={setTestFrameworkFilter}
                          options={testFrameworks}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setTestSortAsc((p) => !p)}
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>{testSortAsc ? "A-Z" : "Z-A"}</span>
                      </Button>
                    </div>
                  ) : null
                }
              />
              <div className="p-5">
                {analysis.test_inventory.length === 0 ? (
                  <EmptyState
                    icon={<FlaskConical className="h-5 w-5" strokeWidth={1.5} />}
                    title="No tests discovered"
                    description="Pytest functions, unittest classes, and Jest/Vitest specs appear here when detected."
                  />
                ) : filteredTests.length === 0 ? (
                  <EmptyState
                    icon={<FlaskConical className="h-5 w-5" strokeWidth={1.5} />}
                    title="No matching tests"
                    description="Adjust your search query or framework filter."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-[13px] tabular-nums">
                      <thead className="border-b border-border text-ink-tertiary">
                        <tr>
                          <th scope="col" className="py-2 pr-4 font-medium">Test Name</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Framework</th>
                          <th scope="col" className="py-2 pr-4 font-medium">Kind</th>
                          <th scope="col" className="py-2 pr-4 font-medium">File Location</th>
                          <th scope="col" className="py-2 text-right font-medium">Copy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink-primary">
                        {filteredTests.map((test, idx) => {
                          const testName = test.test_name || test.file_path || "unnamed";
                          return (
                            <tr key={`${test.file_path}-${testName}-${idx}`}>
                              <td className="py-2.5 pr-4 text-verified">{testName}</td>
                              <td className="py-2.5 pr-4 text-ink-secondary">{test.framework || "pytest"}</td>
                              <td className="py-2.5 pr-4 text-ink-tertiary">{test.kind || "suite"}</td>
                              <td className="py-2.5 pr-4 text-ink-secondary">
                                {test.file_path}
                                {test.line_number ? `:${test.line_number}` : ""}
                              </td>
                              <td className="py-2.5 text-right">
                                <CopyButton
                                  value={test.test_name ? `${test.file_path}::${test.test_name}` : test.file_path}
                                  label="Copy test path"
                                />
                              </td>
                            </tr>
                          );
                        })}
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
