import { useMemo, useState } from "react";
import { Diff, Hunk, parseDiff, type ViewType } from "react-diff-view";
import { FileDiff } from "lucide-react";

export function UnifiedDiffViewer({
  diffText,
  emptyMessage = "No diff content recorded.",
}: {
  diffText: string;
  emptyMessage?: string;
}) {
  const [viewType, setViewType] = useState<ViewType>("unified");

  const files = useMemo(() => {
    if (!diffText.trim()) return [];
    try {
      return parseDiff(diffText, { nearbySequences: "zip" });
    } catch {
      return [];
    }
  }, [diffText]);

  if (!diffText.trim()) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-dashed border-slate-800 bg-canvas/50 p-4 text-xs text-slate-400">
        <FileDiff className="h-4 w-4 shrink-0" />
        <span>{emptyMessage}</span>
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <pre className="overflow-x-auto rounded-md border border-slate-800 bg-canvas p-4 font-mono text-xs text-slate-200">
        {diffText}
      </pre>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-slate-400">
          {files.length} file(s) in unified diff
        </span>
        <div className="flex items-center gap-1 rounded-md border border-border bg-canvas p-1">
          <button
            type="button"
            onClick={() => setViewType("unified")}
            className={`rounded px-2.5 py-1 text-xs ${
              viewType === "unified" ? "bg-elevated text-slate-100" : "text-slate-400"
            }`}
          >
            Unified
          </button>
          <button
            type="button"
            onClick={() => setViewType("split")}
            className={`rounded px-2.5 py-1 text-xs ${
              viewType === "split" ? "bg-elevated text-slate-100" : "text-slate-400"
            }`}
          >
            Split
          </button>
        </div>
      </div>

      {files.map((file, idx) => {
        const displayPath = file.newPath !== "/dev/null" ? file.newPath : file.oldPath;
        return (
          <div
            key={`${displayPath}-${idx}`}
            className="overflow-hidden rounded-lg border border-border bg-canvas"
          >
            <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-2 font-mono text-xs text-slate-200">
              <span>{displayPath}</span>
              <span className="text-[11px] uppercase text-slate-400">{file.type}</span>
            </div>
            <div className="overflow-x-auto">
              <Diff viewType={viewType} diffType={file.type} hunks={file.hunks}>
                {(hunks) => hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)}
              </Diff>
            </div>
          </div>
        );
      })}
    </div>
  );
}
