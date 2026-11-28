import { useState } from "react";
import { ChevronDown, ChevronRight, FileCode, Folder, FolderOpen } from "lucide-react";
import type { FileTreeNode } from "../../types/api";
import { formatBytes } from "../../lib/utils";

function TreeNode({
  node,
  depth,
  selectedPath,
  onSelectFile,
}: {
  node: FileTreeNode;
  depth: number;
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 1);

  if (node.type === "dir") {
    return (
      <div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-slate-300 hover:bg-slate-800/70"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          )}
          {expanded ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          )}
          <span className="truncate font-mono">{node.name}</span>
        </button>
        {expanded && node.children ? (
          <div>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const isSelected = selectedPath === node.path;
  return (
    <button
      type="button"
      onClick={() => onSelectFile(node.path)}
      style={{ paddingLeft: `${depth * 14 + 26}px` }}
      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs transition-colors ${
        isSelected
          ? "bg-elevated text-accent"
          : "text-slate-300 hover:bg-slate-800/60 hover:text-slate-100"
      }`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <FileCode className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <span className="truncate font-mono">{node.name}</span>
      </span>
      {typeof node.size_bytes === "number" ? (
        <span className="shrink-0 font-mono text-[10px] text-slate-500">
          {formatBytes(node.size_bytes)}
        </span>
      ) : null}
    </button>
  );
}

export function FileTreeView({
  tree,
  selectedPath,
  onSelectFile,
}: {
  tree: FileTreeNode[];
  selectedPath: string | null;
  onSelectFile: (path: string) => void;
}) {
  if (tree.length === 0) {
    return <p className="text-xs text-slate-400">No files discovered in snapshot.</p>;
  }

  return (
    <div className="max-h-[540px] overflow-y-auto pr-1">
      {tree.map((node) => (
        <TreeNode
          key={node.path}
          node={node}
          depth={0}
          selectedPath={selectedPath}
          onSelectFile={onSelectFile}
        />
      ))}
    </div>
  );
}
