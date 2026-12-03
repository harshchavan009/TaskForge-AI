import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronRight, RefreshCw, Wrench } from "lucide-react";
import { classifyWorkflowError } from "../../lib/workflowErrors";
import { Button } from "../ui";

export function StructuredErrorCard({
  error,
  taskId,
  repoId,
  workflowRoute = "/app/workflows",
  onRerun,
  rerunVariant = "secondary",
  rerunning = false,
  compact = false,
}: {
  error: string | null | undefined;
  taskId?: string | null;
  repoId?: string | null;
  workflowRoute?: string;
  onRerun?: () => void;
  rerunVariant?: "primary" | "secondary";
  rerunning?: boolean;
  compact?: boolean;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const classified = classifyWorkflowError(error);
  if (!classified) return null;

  const manualEditUrl = (() => {
    const base = taskId ? `/app/implementations/${taskId}` : "/app/implementations";
    return repoId ? `${base}?repo=${encodeURIComponent(repoId)}` : base;
  })();

  return (
    <div
      role="alert"
      className="rounded-[10px] border border-danger/45 bg-danger-soft/90 p-4 text-left"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.75} />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <h3 className="text-[14.5px] font-semibold text-ink-primary">{classified.title}</h3>
            <p className="mt-0.5 text-[13px] leading-5 text-ink-secondary">{classified.summary}</p>
          </div>

          {!compact ? (
            <div className="space-y-1">
              <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                How to fix
              </div>
              <ol className="list-decimal space-y-1 pl-4 text-[13px] leading-5 text-ink-primary">
                {classified.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {onRerun ? (
              <Button size="sm" variant={rerunVariant} disabled={rerunning} onClick={onRerun}>
                <RefreshCw
                  className={`h-3.5 w-3.5 ${rerunning ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                />
                <span>{rerunning ? "Re-running..." : "Re-run workflow"}</span>
              </Button>
            ) : (
              <Link to={workflowRoute}>
                <Button size="sm" variant="secondary">
                  <span>Open Workflow Studio</span>
                </Button>
              </Link>
            )}

            {classified.showManualEdit ? (
              <Link to={manualEditUrl}>
                <Button size="sm" variant="secondary">
                  <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Manual Edit in Implementation</span>
                </Button>
              </Link>
            ) : null}

            <button
              type="button"
              onClick={() => setDetailsOpen((prev) => !prev)}
              aria-expanded={detailsOpen}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] px-2 font-mono text-[12px] text-ink-secondary transition-colors hover:bg-surface-2 hover:text-ink-primary"
            >
              {detailsOpen ? (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              <span>{detailsOpen ? "Hide technical detail" : "Backend detail"}</span>
            </button>
          </div>

          {detailsOpen ? (
            <pre className="overflow-x-auto rounded-[8px] border border-border-strong bg-surface-1/90 p-3 font-mono text-[12px] leading-5 text-danger">
              {classified.rawMessage}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}
