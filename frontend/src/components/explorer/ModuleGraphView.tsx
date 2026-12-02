import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArrowRight, Box, FileCode2, FlaskConical, Network, Route as RouteIcon } from "lucide-react";
import type {
  ApiEndpointItem,
  FileTreeNode,
  ModuleGraphEdge,
  ModuleGraphNode,
  TestInventoryItem,
} from "../../types/api";
import { Badge, Button, Checkbox, EmptyState, Input, Skeleton } from "../ui";
import { useWebGLCapability } from "../../lib/webgl";
import { formatBytes } from "../../lib/utils";

const ModuleGraph3D = lazy(() => import("./ModuleGraph3D"));

function collectFileSizes(nodes: FileTreeNode[], out = new Map<string, number>()) {
  for (const node of nodes) {
    if (node.type === "file" && typeof node.size_bytes === "number") {
      out.set(node.path, node.size_bytes);
    }
    if (node.children?.length) {
      collectFileSizes(node.children, out);
    }
  }
  return out;
}

export interface ModuleGraphViewProps {
  nodes: ModuleGraphNode[];
  edges: ModuleGraphEdge[];
  apiEndpoints?: ApiEndpointItem[];
  testInventory?: TestInventoryItem[];
  fileTree?: FileTreeNode[];
  onInspectFile?: (filePath: string) => void;
}

export function ModuleGraphView({
  nodes,
  edges,
  apiEndpoints = [],
  testInventory = [],
  fileTree = [],
  onInspectFile,
}: ModuleGraphViewProps) {
  const { canRender3D, maxDpr } = useWebGLCapability();
  const [viewMode, setViewMode] = useState<"3d" | "2d">(() =>
    canRender3D && nodes.length <= 120 ? "3d" : "2d",
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(nodes[0]?.id ?? null);
  const [filterText, setFilterText] = useState("");
  const [internalOnly, setInternalOnly] = useState(true);

  useEffect(() => {
    if (!canRender3D && viewMode === "3d") {
      setViewMode("2d");
    }
  }, [canRender3D, viewMode]);

  const fileSizes = useMemo(() => collectFileSizes(fileTree), [fileTree]);

  const filteredNodes = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return q ? nodes.filter((n) => n.path.toLowerCase().includes(q)) : nodes;
  }, [nodes, filterText]);

  const capped2DNodes = useMemo(() => filteredNodes.slice(0, 24), [filteredNodes]);

  const positioned2DNodes = useMemo(() => {
    const cx = 320;
    const cy = 190;
    const rx = 240;
    const ry = 145;
    return capped2DNodes.map((node, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(capped2DNodes.length, 1) - Math.PI / 2;
      return {
        ...node,
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      };
    });
  }, [capped2DNodes]);

  const posMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    positioned2DNodes.forEach((n) => map.set(n.id, { x: n.x, y: n.y }));
    return map;
  }, [positioned2DNodes]);

  const internalEdges2D = useMemo(
    () => edges.filter((e) => e.is_internal && posMap.has(e.source) && posMap.has(e.target)),
    [edges, posMap],
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId],
  );

  const filteredEdges = useMemo(() => {
    return edges.filter((e) => {
      if (internalOnly && !e.is_internal) return false;
      if (selectedNodeId && e.source !== selectedNodeId && e.target !== selectedNodeId) {
        return false;
      }
      if (filterText.trim()) {
        const q = filterText.trim().toLowerCase();
        return (
          e.source.toLowerCase().includes(q) ||
          e.target.toLowerCase().includes(q) ||
          e.import_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [edges, internalOnly, selectedNodeId, filterText]);

  const selectedNodeEndpoints = useMemo(() => {
    if (!selectedNode) return [];
    return apiEndpoints.filter((ep) => ep.file_path === selectedNode.path);
  }, [apiEndpoints, selectedNode]);

  const selectedNodeTests = useMemo(() => {
    if (!selectedNode) return [];
    const stem = (selectedNode.path.split("/").pop() || "").replace(/\.[^.]+$/, "").toLowerCase();
    return testInventory.filter(
      (t) =>
        t.file_path === selectedNode.path ||
        (stem.length >= 3 &&
          (t.file_path.toLowerCase().includes(stem) || t.test_name.toLowerCase().includes(stem))),
    );
  }, [testInventory, selectedNode]);

  if (nodes.length === 0) {
    return (
      <EmptyState
        icon={<Network className="h-5 w-5" strokeWidth={1.5} />}
        title="No source modules detected"
        description="Python, JavaScript, and TypeScript modules will appear here once analyzed."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full max-w-xs">
          <Input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter modules or imports..."
            className="font-mono"
            aria-label="Filter modules or imports"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Checkbox
            checked={internalOnly}
            onChange={setInternalOnly}
            label="Internal edges only"
          />

          <div className="flex items-center gap-1 rounded-[8px] border border-border bg-canvas p-1">
            {canRender3D ? (
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  viewMode === "3d"
                    ? "bg-surface-3 text-ember-text"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <Box className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>3D Graph</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setViewMode("2d")}
              className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                viewMode === "2d"
                  ? "bg-surface-3 text-ember-text"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              <Network className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>2D List & Graph</span>
            </button>
          </div>

          {selectedNodeId ? (
            <Button variant="ghost" size="sm" onClick={() => setSelectedNodeId(null)}>
              Clear selection
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Graph Canvas (3D WebGL or 2D Accessible SVG) */}
        <div className="lg:col-span-7">
          {viewMode === "3d" && canRender3D ? (
            <Suspense fallback={<Skeleton className="h-[400px] w-full" />}>
              <ModuleGraph3D
                nodes={filteredNodes}
                edges={edges}
                fileSizes={fileSizes}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
                internalOnly={internalOnly}
                maxDpr={maxDpr}
              />
            </Suspense>
          ) : (
            <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
              <div className="mb-2 flex items-center justify-between text-[12px] text-ink-secondary">
                <span>
                  2D Map: {capped2DNodes.length} of {filteredNodes.length} module(s) |{" "}
                  {internalEdges2D.length} internal edge(s)
                </span>
                <span className="font-mono text-[11.5px]">Click node to inspect</span>
              </div>
              <svg
                viewBox="0 0 640 380"
                className="h-[340px] w-full select-none rounded-[6px] bg-canvas"
                role="img"
                aria-label="2D module dependency graph"
              >
                <defs>
                  <marker
                    id="forge-arrow"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#E8863A" fillOpacity="0.7" />
                  </marker>
                </defs>

                {internalEdges2D.map((edge, idx) => {
                  const s = posMap.get(edge.source)!;
                  const t = posMap.get(edge.target)!;
                  const highlighted =
                    !selectedNodeId ||
                    edge.source === selectedNodeId ||
                    edge.target === selectedNodeId;
                  return (
                    <line
                      key={`${edge.source}-${edge.target}-${idx}`}
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={highlighted ? "#E8863A" : "#8FA3B8"}
                      strokeOpacity={highlighted ? 0.65 : 0.16}
                      strokeWidth={highlighted ? 1.5 : 1}
                      markerEnd="url(#forge-arrow)"
                    />
                  );
                })}

                {positioned2DNodes.map((node) => {
                  const isSelected = node.id === selectedNodeId;
                  const label = node.path.split("/").pop() || node.path;
                  return (
                    <g
                      key={node.id}
                      onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={node.x - 54}
                        y={node.y - 14}
                        width={108}
                        height={28}
                        rx={6}
                        fill={isSelected ? "#20262C" : "#12161A"}
                        stroke={isSelected ? "#E8863A" : "rgba(236,228,214,0.22)"}
                        strokeWidth={isSelected ? 1.75 : 1}
                      />
                      <text
                        x={node.x}
                        y={node.y + 4}
                        textAnchor="middle"
                        fill={isSelected ? "#ECE6DA" : "#A39E93"}
                        fontSize="10"
                        fontFamily="Geist Mono, ui-monospace, monospace"
                      >
                        {label.length > 14 ? `${label.slice(0, 12)}..` : label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Right Module Detail & Real Edges Inspector */}
        <div className="space-y-4 lg:col-span-5">
          {selectedNode ? (
            <div className="rounded-[8px] border border-border-strong bg-surface-2 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ember-text">
                    Selected Module
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[13px] font-semibold text-ink-primary">
                    {selectedNode.path}
                  </div>
                </div>
                <Badge tone="info">{selectedNode.language}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-[12px] tabular-nums">
                <div className="rounded-[6px] border border-border bg-canvas px-2.5 py-2">
                  <span className="block text-[10.5px] text-ink-tertiary">File Size</span>
                  <span className="font-semibold text-ink-primary">
                    {fileSizes.has(selectedNode.path)
                      ? formatBytes(fileSizes.get(selectedNode.path)!)
                      : "N/A"}
                  </span>
                </div>
                <div className="rounded-[6px] border border-border bg-canvas px-2.5 py-2">
                  <span className="block text-[10.5px] text-ink-tertiary">Symbols</span>
                  <span className="font-semibold text-ink-primary">
                    {selectedNode.symbol_count}
                  </span>
                </div>
                <div className="rounded-[6px] border border-border bg-canvas px-2.5 py-2">
                  <span className="block text-[10.5px] text-ink-tertiary">Imports</span>
                  <span className="font-semibold text-ink-primary">
                    {selectedNode.imports_count}
                  </span>
                </div>
              </div>

              {onInspectFile ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => onInspectFile(selectedNode.path)}
                >
                  <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Open File in Inspector</span>
                </Button>
              ) : null}

              {selectedNodeEndpoints.length > 0 ? (
                <div className="space-y-1.5 border-t border-border pt-2.5">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    <RouteIcon className="h-3.5 w-3.5 text-ember-text" strokeWidth={1.5} />
                    <span>API Endpoints ({selectedNodeEndpoints.length})</span>
                  </div>
                  <div className="space-y-1">
                    {selectedNodeEndpoints.slice(0, 5).map((ep, idx) => (
                      <div
                        key={`${ep.method}-${ep.path}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-[6px] bg-canvas px-2.5 py-1.5 font-mono text-[11.5px]"
                      >
                        <span className="truncate text-tungsten">
                          {ep.method} {ep.path}
                        </span>
                        <span className="shrink-0 text-ink-tertiary">:{ep.line_number}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {selectedNodeTests.length > 0 ? (
                <div className="space-y-1.5 border-t border-border pt-2.5">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    <FlaskConical className="h-3.5 w-3.5 text-verified" strokeWidth={1.5} />
                    <span>Related Tests ({selectedNodeTests.length})</span>
                  </div>
                  <div className="space-y-1">
                    {selectedNodeTests.slice(0, 5).map((test, idx) => (
                      <div
                        key={`${test.file_path}-${test.test_name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-[6px] bg-canvas px-2.5 py-1.5 font-mono text-[11.5px]"
                      >
                        <span className="truncate text-verified">{test.test_name}</span>
                        <span className="shrink-0 text-ink-tertiary">:{test.line_number}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink-primary">
                {selectedNodeId ? `Import Edges` : "All Matching Edges"}
              </span>
              <Badge tone="info">{filteredEdges.length}</Badge>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {filteredEdges.length === 0 ? (
                <p className="text-[13px] text-ink-secondary">No matching import edges.</p>
              ) : (
                filteredEdges.slice(0, 80).map((edge, idx) => (
                  <div
                    key={`${edge.source}-${edge.import_name}-${idx}`}
                    className="rounded-[6px] border border-border bg-canvas px-2.5 py-2 font-mono text-[11.5px]"
                  >
                    <div className="flex items-center gap-1.5 text-ink-primary">
                      <span className="truncate">{edge.source}</span>
                      <ArrowRight className="h-3 w-3 shrink-0 text-ember-text" strokeWidth={1.5} />
                      <span className="truncate text-tungsten">
                        {edge.is_internal ? edge.target : edge.import_name}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] text-ink-tertiary">
                      <span>import: {edge.import_name}</span>
                      <span>{edge.is_internal ? "internal" : "external"}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
