import { useMemo, useState } from "react";
import { Diff, Hunk, parseDiff, tokenize, type HunkData, type ViewType } from "react-diff-view";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileDiff,
  FolderTree,
} from "lucide-react";
import { Badge, Button, CopyButton, EmptyState } from "../ui";

const CODE_KEYWORDS =
  /\b(async|await|class|const|def|elif|else|export|finally|for|from|function|if|import|in|interface|let|return|raise|try|type|var|while|with|yield|None|True|False|true|false|null|undefined)\b/;

function highlightLineTokens(text: string): React.ReactNode {
  if (!text) return text;
  const trimmed = text.trimStart();
  if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
    return <span className="text-ink-tertiary italic">{text}</span>;
  }

  // Lightweight lexical tokenizer (keywords & quoted strings) without mutating diff text
  const pattern = /("[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|\b(?:async|await|class|const|def|elif|else|export|finally|for|from|function|if|import|in|interface|let|return|raise|try|type|var|while|with|yield|None|True|False|true|false|null|undefined)\b)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('"') || token.startsWith("'")) {
      parts.push(
        <span key={`${match.index}-str`} className="text-verified">
          {token}
        </span>,
      );
    } else if (CODE_KEYWORDS.test(token)) {
      parts.push(
        <span key={`${match.index}-kw`} className="text-ember-text font-medium">
          {token}
        </span>,
      );
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
}

function renderDiffToken(
  token: unknown,
  renderDefault: (t: never, i: number) => React.ReactNode,
  index: number,
): React.ReactNode {
  if (typeof token === "string") {
    return <span key={index}>{highlightLineTokens(token)}</span>;
  }
  if (token && typeof token === "object" && "value" in token) {
    const val = (token as { value?: unknown }).value;
    if (typeof val === "string") {
      return <span key={index}>{highlightLineTokens(val)}</span>;
    }
  }
  return renderDefault(token as never, index);
}

function summarizeFileStats(hunks: HunkData[]) {
  let additions = 0;
  let deletions = 0;
  for (const hunk of hunks) {
    for (const change of hunk.changes) {
      if (change.type === "insert") additions += 1;
      else if (change.type === "delete") deletions += 1;
    }
  }
  return { additions, deletions };
}

export interface UnifiedDiffViewerProps {
  diffText: string;
  emptyMessage?: string;
  patchFilename?: string;
}

export function UnifiedDiffViewer({
  diffText,
  emptyMessage = "No diff content recorded.",
  patchFilename = "taskforge-reference.patch",
}: UnifiedDiffViewerProps) {
  const [viewType, setViewType] = useState<ViewType>("unified");
  const [selectedFileKey, setSelectedFileKey] = useState<string>("__all__");
  const [collapsedHunks, setCollapsedHunks] = useState<Record<string, boolean>>({});

  const files = useMemo(() => {
    if (!diffText.trim()) return [];
    try {
      return parseDiff(diffText, { nearbySequences: "zip" });
    } catch {
      return [];
    }
  }, [diffText]);

  const fileEntries = useMemo(() => {
    return files.map((file, idx) => {
      const displayPath = file.newPath !== "/dev/null" ? file.newPath : file.oldPath;
      const stats = summarizeFileStats(file.hunks);
      return {
        key: `${displayPath}-${idx}`,
        displayPath,
        file,
        ...stats,
      };
    });
  }, [files]);

  const totalStats = useMemo(
    () =>
      fileEntries.reduce(
        (acc, f) => ({
          additions: acc.additions + f.additions,
          deletions: acc.deletions + f.deletions,
        }),
        { additions: 0, deletions: 0 },
      ),
    [fileEntries],
  );

  const visibleEntries = useMemo(() => {
    if (selectedFileKey === "__all__") return fileEntries;
    const match = fileEntries.filter((e) => e.key === selectedFileKey);
    return match.length > 0 ? match : fileEntries;
  }, [fileEntries, selectedFileKey]);

  const allHunkKeys = useMemo(() => {
    const keys: string[] = [];
    for (const entry of visibleEntries) {
      entry.file.hunks.forEach((hunk, hIdx) => {
        keys.push(`${entry.key}:${hIdx}:${hunk.content}`);
      });
    }
    return keys;
  }, [visibleEntries]);

  const allCollapsed =
    allHunkKeys.length > 0 && allHunkKeys.every((k) => Boolean(collapsedHunks[k]));

  const toggleAllHunks = () => {
    const nextState = !allCollapsed;
    setCollapsedHunks((prev) => {
      const copy = { ...prev };
      for (const k of allHunkKeys) {
        copy[k] = nextState;
      }
      return copy;
    });
  };

  const toggleHunk = (key: string) => {
    setCollapsedHunks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDownloadPatch = () => {
    const blob = new Blob([diffText], { type: "text/x-diff;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = patchFilename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  if (!diffText.trim()) {
    return (
      <EmptyState
        icon={<FileDiff className="h-5 w-5" strokeWidth={1.5} />}
        title="No patch diff recorded"
        description={emptyMessage}
      />
    );
  }

  if (files.length === 0) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <CopyButton value={diffText} label="Copy Patch" />
          <Button variant="secondary" size="sm" onClick={handleDownloadPatch}>
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Download .patch</span>
          </Button>
        </div>
        <pre className="overflow-x-auto rounded-[8px] border border-border-strong bg-canvas p-4 font-mono text-[13px] leading-[20px] text-ink-primary">
          {diffText}
        </pre>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-surface-2 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[12.5px] tabular-nums">
          <span className="text-ink-primary">{files.length} changed file(s)</span>
          <span className="text-verified">+{totalStats.additions}</span>
          <span className="text-danger">-{totalStats.deletions}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={toggleAllHunks}>
            {allCollapsed ? "Expand all hunks" : "Collapse all hunks"}
          </Button>
          <CopyButton value={diffText} label="Copy Patch" />
          <Button variant="secondary" size="sm" onClick={handleDownloadPatch}>
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Download .patch</span>
          </Button>
          <div className="flex items-center gap-1 rounded-[8px] border border-border bg-canvas p-1">
            <button
              type="button"
              onClick={() => setViewType("unified")}
              className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                viewType === "unified"
                  ? "bg-surface-3 text-ink-primary"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              Unified
            </button>
            <button
              type="button"
              onClick={() => setViewType("split")}
              className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                viewType === "split"
                  ? "bg-surface-3 text-ink-primary"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              Split
            </button>
          </div>
        </div>
      </div>

      {/* File tree + diff panels */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="rounded-[8px] border border-border bg-surface-2 p-2.5">
            <div className="mb-2 flex items-center gap-2 px-2 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              <FolderTree className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Changed Files</span>
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedFileKey("__all__")}
                className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left font-mono text-[12px] transition-colors ${
                  selectedFileKey === "__all__"
                    ? "bg-surface-3 text-ember-text"
                    : "text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
                }`}
              >
                <span>All files ({fileEntries.length})</span>
              </button>

              {fileEntries.map((entry) => {
                const active = selectedFileKey === entry.key;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setSelectedFileKey(entry.key)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-left font-mono text-[12px] transition-colors ${
                      active
                        ? "bg-surface-3 text-ember-text"
                        : "text-ink-secondary hover:bg-surface-1 hover:text-ink-primary"
                    }`}
                    title={entry.displayPath}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                      <span className="truncate">{entry.displayPath}</span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums">
                      <span className="text-verified">+{entry.additions}</span>{" "}
                      <span className="text-danger">-{entry.deletions}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="space-y-4 lg:col-span-9">
          {visibleEntries.map((entry) => (
            <div
              key={entry.key}
              className="overflow-hidden rounded-[8px] border border-border-strong bg-canvas"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-3.5 py-2.5 font-mono text-[12.5px]">
                <span className="text-ink-primary">{entry.displayPath}</span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="text-[11.5px] text-verified">+{entry.additions}</span>
                  <span className="text-[11.5px] text-danger">-{entry.deletions}</span>
                  <Badge tone="neutral">{entry.file.type}</Badge>
                </div>
              </div>

              <div className="divide-y divide-border">
                {entry.file.hunks.map((hunk, hIdx) => {
                  const hunkKey = `${entry.key}:${hIdx}:${hunk.content}`;
                  const isCollapsed = Boolean(collapsedHunks[hunkKey]);

                  return (
                    <div key={hunkKey}>
                      <button
                        type="button"
                        onClick={() => toggleHunk(hunkKey)}
                        aria-expanded={!isCollapsed}
                        className="flex w-full items-center justify-between bg-surface-1/70 px-3 py-1.5 text-left font-mono text-[11.5px] text-ink-secondary transition-colors hover:bg-surface-2 hover:text-ink-primary"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          )}
                          <span className="truncate">{hunk.content}</span>
                        </span>
                        <span className="shrink-0 pl-2 text-[11px] text-ink-tertiary">
                          {isCollapsed ? "Expand hunk" : "Collapse"}
                        </span>
                      </button>

                      {!isCollapsed ? (
                        <div className="overflow-x-auto text-[12.5px]">
                          <Diff
                            viewType={viewType}
                            diffType={entry.file.type}
                            hunks={[hunk]}
                            tokens={tokenize([hunk])}
                            renderToken={renderDiffToken}
                          >
                            {(hunks) => hunks.map((h) => <Hunk key={h.content} hunk={h} />)}
                          </Diff>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
