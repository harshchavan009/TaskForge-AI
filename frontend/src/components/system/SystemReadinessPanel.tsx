import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  FileArchive,
  HelpCircle,
  RefreshCw,
  Server,
  ShieldAlert,
} from "lucide-react";
import { useLiveHealth } from "../../lib/health";
import { Badge, Button, Card, CardHeader } from "../ui";

interface ReadinessCheckItem {
  id: string;
  label: string;
  statusLabel: string;
  tone: "success" | "danger" | "warning" | "neutral";
  summary: string;
  howToFix?: string[];
  actionLabel?: string;
  actionTo?: string;
  icon: typeof Server;
}

export function SystemReadinessPanel({
  defaultExpanded,
  compact = false,
  adapterStatusLabel,
  hasMissingLlmEvidence = false,
  activeTaskId,
  activeRepoId,
}: {
  defaultExpanded?: boolean;
  compact?: boolean;
  adapterStatusLabel?: string;
  hasMissingLlmEvidence?: boolean;
  activeTaskId?: string | null;
  activeRepoId?: string | null;
}) {
  const { state: healthState, health, latencyMs, refresh } = useLiveHealth(10000);
  const [openFixMap, setOpenFixMap] = useState<Record<string, boolean>>({});
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);

  const apiOk = healthState === "online" || healthState === "degraded";
  const dbOk = Boolean(health?.database_ok);
  const sandboxKnown = typeof health?.sandbox_available === "boolean";
  const sandboxOk = health?.sandbox_available === true;
  const allCoreHealthy = apiOk && dbOk && sandboxOk && !hasMissingLlmEvidence;

  const [manualExpanded, setManualExpanded] = useState<boolean | undefined>(defaultExpanded);
  const isExpanded = manualExpanded !== undefined ? manualExpanded : !allCoreHealthy;

  const manualEditRoute = (() => {
    const base = activeTaskId ? `/app/implementations/${activeTaskId}` : "/app/implementations";
    return activeRepoId ? `${base}?repo=${encodeURIComponent(activeRepoId)}` : base;
  })();

  const checks: ReadinessCheckItem[] = [
    {
      id: "api",
      label: "Backend Service",
      icon: Server,
      statusLabel:
        healthState === "checking"
          ? "Checking"
          : apiOk
            ? `Online (${latencyMs ?? "--"} ms)`
            : "Unreachable",
      tone:
        healthState === "checking" ? "neutral" : apiOk ? "success" : "danger",
      summary: apiOk
        ? "Workspace API server is responding normally."
        : "Cannot reach the workspace service.",
      howToFix: !apiOk
        ? [
            "Confirm the TaskForge service process is running.",
            "Reload this page or click Refresh readiness after the service restarts.",
          ]
        : undefined,
    },
    {
      id: "database",
      label: "Workspace Database",
      icon: Database,
      statusLabel: health ? (dbOk ? "Connected" : "Unavailable") : "Unknown",
      tone: !health ? "neutral" : dbOk ? "success" : "danger",
      summary: !health
        ? "Waiting for service status report."
        : dbOk
          ? "Primary storage engine is ready for workspace queries."
          : "Storage service failed its health check.",
      howToFix:
        health && !dbOk
          ? [
              "Verify the database file or server connection is online and writable.",
              "Restart the workspace service and refresh readiness.",
            ]
          : undefined,
    },
    {
      id: "sandbox",
      label: "Container Sandbox",
      icon: ShieldAlert,
      statusLabel: !sandboxKnown
        ? "Unknown"
        : sandboxOk
          ? "Isolated Runtime Ready"
          : "Unavailable",
      tone: !sandboxKnown ? "neutral" : sandboxOk ? "success" : "danger",
      summary: !sandboxKnown
        ? "Container status was not included in the health check."
        : sandboxOk
          ? "Isolated execution runtime is active for patch validation and benchmarks."
          : "Container runtime is offline, so sandbox validation and agent benchmarks cannot execute.",
      howToFix:
        sandboxKnown && !sandboxOk
          ? [
              "Start Docker Desktop or the local Docker daemon on the server host.",
              "Confirm the service user can access the container runtime socket.",
              "Click Refresh status below; validation buttons unlock automatically when online.",
            ]
          : undefined,
    },
    {
      id: "llm",
      label: "Model Provider Keys",
      icon: Cpu,
      statusLabel: hasMissingLlmEvidence ? "Not Configured" : "Unknown",
      tone: hasMissingLlmEvidence ? "danger" : "warning",
      summary: hasMissingLlmEvidence
        ? "Recent pipeline runs failed because no server-side model key was found for automated generation."
        : "Server key status is verified when an automated run starts. Keys are never entered in the browser.",
      howToFix: [
        "Configure an API key for OpenAI, Anthropic, or Gemini in the server environment configuration.",
        "Restart the backend server so the new configuration loads.",
        "Or skip automated generation and write your patch directly with Manual Edit.",
      ],
      actionLabel: "Manual Edit in Implementation",
      actionTo: manualEditRoute,
    },
    {
      id: "adapter",
      label: "Export Schema Adapter",
      icon: FileArchive,
      statusLabel: adapterStatusLabel || "Placeholder Active",
      tone: "warning",
      summary:
        "Local reference bundle schema is active while the final target benchmark schema awaits verification.",
      actionLabel: "Open Export Center",
      actionTo: activeTaskId
        ? `/app/exports/${activeTaskId}${activeRepoId ? `?repo=${encodeURIComponent(activeRepoId)}` : ""}`
        : activeRepoId
          ? `/app/exports?repo=${encodeURIComponent(activeRepoId)}`
          : "/app/exports",
    },
  ];

  const attentionCount = checks.filter((c) => c.tone === "danger" || c.tone === "warning").length;

  return (
    <Card>
      <CardHeader
        title="System Readiness"
        description={
          attentionCount > 0
            ? `${attentionCount} service precondition${attentionCount === 1 ? "" : "s"} need attention or remain unverified`
            : "All execution, storage, and container sandbox preconditions are verified"
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={allCoreHealthy ? "success" : "warning"}>
              {allCoreHealthy ? "All Ready" : `${attentionCount} Notice${attentionCount === 1 ? "" : "s"}`}
            </Badge>
            <Button type="button" variant="secondary" size="sm" onClick={refresh}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setManualExpanded(!isExpanded)}
              aria-expanded={isExpanded}
            >
              {isExpanded ? (
                <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
              )}
              <span>{isExpanded ? "Collapse" : "Details"}</span>
            </Button>
          </div>
        }
      />

      {isExpanded ? (
        <div className="space-y-4 p-5">
          <div
            className={`grid grid-cols-1 gap-3 ${
              compact ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-5"
            }`}
          >
            {checks.map((item) => {
              const Icon = item.icon;
              const fixOpen = Boolean(openFixMap[item.id]);
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between gap-2.5 rounded-[8px] border p-3.5 ${
                    item.tone === "danger"
                      ? "border-danger/45 bg-danger-soft/35"
                      : item.tone === "warning"
                        ? "border-warning/35 bg-warning-soft/30"
                        : item.tone === "success"
                          ? "border-verified/35 bg-surface-2/80"
                          : "border-border bg-surface-2/70"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-primary">
                        <Icon
                          className={`h-3.5 w-3.5 ${
                            item.tone === "success"
                              ? "text-verified"
                              : item.tone === "danger"
                                ? "text-danger"
                                : item.tone === "warning"
                                  ? "text-warning"
                                  : "text-ink-tertiary"
                          }`}
                          strokeWidth={1.6}
                        />
                        <span>{item.label}</span>
                      </span>
                      {item.tone === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" strokeWidth={1.75} />
                      ) : item.tone === "danger" ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-danger" strokeWidth={1.75} />
                      ) : (
                        <HelpCircle className="h-3.5 w-3.5 shrink-0 text-warning" strokeWidth={1.5} />
                      )}
                    </div>

                    <div>
                      <Badge tone={item.tone}>{item.statusLabel}</Badge>
                    </div>

                    <p className="text-[12.5px] leading-[18px] text-ink-secondary">{item.summary}</p>
                  </div>

                  <div className="space-y-2 pt-1">
                    {item.howToFix && item.howToFix.length > 0 ? (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenFixMap((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          aria-expanded={fixOpen}
                          className="inline-flex items-center gap-1 font-mono text-[11.5px] text-ember-text hover:underline"
                        >
                          {fixOpen ? (
                            <ChevronDown className="h-3 w-3" strokeWidth={1.5} />
                          ) : (
                            <ChevronRight className="h-3 w-3" strokeWidth={1.5} />
                          )}
                          <span>How to fix</span>
                        </button>
                        {fixOpen ? (
                          <ol className="mt-2 list-decimal space-y-1 rounded-[6px] border border-border bg-surface-1/90 p-2.5 pl-6 text-[12px] leading-[18px] text-ink-primary">
                            {item.howToFix.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                        ) : null}
                      </div>
                    ) : null}

                    {item.actionTo && item.actionLabel ? (
                      <Link
                        to={item.actionTo}
                        className="inline-block font-mono text-[11.5px] text-link hover:underline"
                      >
                        {item.actionLabel} →
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Technical probe metadata tucked behind accessible disclosure */}
          <div className="border-t border-border pt-2.5">
            <button
              type="button"
              onClick={() => setTechDetailsOpen((p) => !p)}
              aria-expanded={techDetailsOpen}
              className="inline-flex items-center gap-1 font-mono text-[11.5px] text-ink-tertiary hover:text-ink-primary"
            >
              {techDetailsOpen ? (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              <span>Technical probe details</span>
            </button>
            {techDetailsOpen ? (
              <div className="mt-2 rounded-[8px] border border-border bg-canvas/85 p-3 font-mono text-[12px] text-ink-secondary">
                Environment: {health?.environment || "unknown"} | Version:{" "}
                {health?.version || "unknown"} | Isolation mode:{" "}
                {health?.sandbox_isolation || "unknown"} | Snapshot read-only:{" "}
                {health?.snapshot_mode_verified ? "verified" : "unverified"}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
