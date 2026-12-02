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
          className="flex w-full items-center gap-1.5 rounded-[6px] px-2 py-1.5 text-left text-[13px] text-ink-secondary transition-colors hover:bg-surface-2 hover:text-ink-primary"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" strokeWidth={1.5} />
          )}
          {expanded ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-tungsten" strokeWidth={1.5} />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-tungsten" strokeWidth={1.5} />
          )}
          <span className="truncate font-mono text-[12.5px]">{node.name}</span>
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
      className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] transition-colors ${
        isSelected
          ? "bg-surface-3 text-ember-text"
          : "text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
      }`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <FileCode className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" strokeWidth={1.5} />
        <span className="truncate font-mono text-[12.5px]">{node.name}</span>
      </span>
      {typeof node.size_bytes === "number" ? (
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-tertiary">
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
    return <p className="text-[14px] text-ink-secondary">No files discovered in snapshot.</p>;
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
