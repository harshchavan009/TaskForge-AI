import { useMemo, useState } from "react";
import { ArrowRight, Network } from "lucide-react";
import type { ModuleGraphEdge, ModuleGraphNode } from "../../types/api";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/EmptyState";

export function ModuleGraphView({
  nodes,
  edges,
}: {
  nodes: ModuleGraphNode[];
  edges: ModuleGraphEdge[];
}) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(nodes[0]?.id ?? null);
  const [filterText, setFilterText] = useState("");
  const [internalOnly, setInternalOnly] = useState(true);

  const visibleNodes = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = q ? nodes.filter((n) => n.path.toLowerCase().includes(q)) : nodes;
    return filtered.slice(0, 24);
  }, [nodes, filterText]);

  const positionedNodes = useMemo(() => {
    const cx = 320;
    const cy = 190;
    const rx = 240;
    const ry = 145;
    return visibleNodes.map((node, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(visibleNodes.length, 1) - Math.PI / 2;
      return {
        ...node,
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      };
    });
  }, [visibleNodes]);

  const posMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    positionedNodes.forEach((n) => map.set(n.id, { x: n.x, y: n.y }));
    return map;
  }, [positionedNodes]);

  const internalEdges = useMemo(
    () =>
      edges.filter(
        (e) => e.is_internal && posMap.has(e.source) && posMap.has(e.target)
      ),
    [edges, posMap]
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

  if (nodes.length === 0) {
    return (
      <EmptyState
        icon={<Network className="h-5 w-5" />}
        title="No source modules detected"
        description="Python, JavaScript, and TypeScript modules will appear here once analyzed."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter modules or imports..."
          className="w-full max-w-xs rounded-md border border-slate-700 bg-canvas px-3 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
        />
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={internalOnly}
              onChange={(e) => setInternalOnly(e.target.checked)}
              className="rounded border-slate-600 bg-canvas text-accent"
            />
            <span>Internal edges only</span>
          </label>
          {selectedNodeId ? (
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              Clear selection
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="rounded-lg border border-border bg-canvas/80 p-3 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Showing {visibleNodes.length} of {nodes.length} module(s) and {internalEdges.length} internal edge(s)
            </span>
            <span className="font-mono">Click a node to inspect</span>
          </div>
          <svg viewBox="0 0 640 380" className="h-80 w-full select-none">
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" fillOpacity="0.65" />
              </marker>
            </defs>

            {internalEdges.map((edge, idx) => {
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
                  stroke="#38BDF8"
                  strokeOpacity={highlighted ? 0.55 : 0.12}
                  strokeWidth={highlighted ? 1.5 : 1}
                  markerEnd="url(#arrow)"
                />
              );
            })}

            {positionedNodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              const label = node.path.split("/").pop() || node.path;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNodeId(isSelected ? null : node.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={node.x - 52}
                    y={node.y - 13}
                    width={104}
                    height={26}
                    rx={5}
                    fill={isSelected ? "#0C4A6E" : "#111827"}
                    stroke={isSelected ? "#38BDF8" : "#334155"}
                    strokeWidth={isSelected ? 1.5 : 1}
                  />
                  <text
                    x={node.x}
                    y={node.y + 4}
                    textAnchor="middle"
                    fill={isSelected ? "#E0F2FE" : "#CBD5E1"}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {label.length > 14 ? `${label.slice(0, 12)}..` : label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="rounded-lg border border-border bg-canvas/80 p-3 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              {selectedNodeId ? `Edges for ${selectedNodeId}` : "Import Edges"}
            </span>
            <Badge tone="info">{filteredEdges.length}</Badge>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {filteredEdges.length === 0 ? (
              <p className="text-xs text-slate-400">No matching import edges.</p>
            ) : (
              filteredEdges.slice(0, 80).map((edge, idx) => (
                <div
                  key={`${edge.source}-${edge.import_name}-${idx}`}
                  className="rounded border border-slate-800 bg-surface px-2.5 py-2 font-mono text-[11px]"
                >
                  <div className="flex items-center gap-1.5 text-slate-200">
                    <span className="truncate">{edge.source}</span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-accent" />
                    <span className="truncate text-sky-300">
                      {edge.is_internal ? edge.target : edge.import_name}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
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
  );
}
