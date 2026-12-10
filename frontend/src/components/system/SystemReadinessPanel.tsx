import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Cpu,
  GitBranch,
  HelpCircle,
  PackageCheck,
  RefreshCw,
  Server,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { useLiveHealth } from "../../lib/health";
import type { Repository } from "../../types/api";
import { Badge, Button, Card, CardHeader } from "../ui";

interface ReadinessCheckItem {
  id: string;
  label: string;
  statusLabel: "Ready" | "Not ready" | "Unknown";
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
  hasMissingLlmEvidence = false,
  activeTaskId,
  activeRepo,
  activeRepoId,
}: {
  defaultExpanded?: boolean;
  compact?: boolean;
  hasMissingLlmEvidence?: boolean;
  activeTaskId?: string | null;
  activeRepo?: Repository | null;
  activeRepoId?: string | null;
}) {
  const { state: healthState, health, latencyMs, refresh } = useLiveHealth(10000);
  const [openFixMap, setOpenFixMap] = useState<Record<string, boolean>>({});
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);

  const apiOk = healthState === "online" || healthState === "slow" || healthState === "degraded";
  const harborKnown = health !== null && health.harbor_version !== undefined;
  const harborReady = Boolean(health?.harbor_compatible && health?.harbor_version?.startsWith("0.25."));
  const gitKnown = health !== null && health.git_status !== undefined;
  const gitReady = health?.git_status === "available";
  const dockerKnown = typeof health?.sandbox_available === "boolean";
  const dockerReady = health?.sandbox_available === true;

  const toolchainReady = Boolean(activeRepo?.baseline_verified);
  const toolchainKnown = Boolean(activeRepo);

  const allCoreHealthy = apiOk && harborReady && gitReady && dockerReady && !hasMissingLlmEvidence;

  const [manualExpanded, setManualExpanded] = useState<boolean | undefined>(defaultExpanded);
  const isExpanded = manualExpanded !== undefined ? manualExpanded : !allCoreHealthy;

  const resolvedRepoId = activeRepo?.id || activeRepoId || "";

  const manualEditRoute = (() => {
    const base = activeTaskId ? `/app/implementations/${activeTaskId}` : "/app/implementations";
    return resolvedRepoId ? `${base}?repo=${encodeURIComponent(resolvedRepoId)}` : base;
  })();

  const checks: ReadinessCheckItem[] = [
    {
      id: "harbor",
      label: "Harbor CLI (0.25.x)",
      icon: PackageCheck,
      statusLabel: !harborKnown ? "Unknown" : harborReady ? "Ready" : "Not ready",
      tone: !harborKnown ? "neutral" : harborReady ? "success" : "danger",
      summary: harborReady
        ? `Harbor ${health?.harbor_version} verified for packaging and trial execution.`
        : `Harbor 0.25.x is required (detected: ${health?.harbor_version || "not installed"}).`,
      howToFix: !harborReady
        ? [
            "Install Harbor 0.25.x inside the backend virtual environment.",
            "Restart the workspace service and click Refresh above.",
          ]
        : undefined,
    },
    {
      id: "git",
      label: "Git",
      icon: GitBranch,
      statusLabel: !gitKnown ? "Unknown" : gitReady ? "Ready" : "Not ready",
      tone: !gitKnown ? "neutral" : gitReady ? "success" : "danger",
      summary: gitReady
        ? `${health?.git_version || "Git CLI"} ready for snapshot clones and commit resolution.`
        : "Git CLI is unavailable on the server host.",
      howToFix: !gitReady
        ? [
            "Install Git on the backend host and confirm git is on PATH.",
            "Restart the service and click Refresh.",
          ]
        : undefined,
    },
    {
      id: "docker",
      label: "Docker",
      icon: ShieldAlert,
      statusLabel: !dockerKnown ? "Unknown" : dockerReady ? "Ready" : "Not ready",
      tone: !dockerKnown ? "neutral" : dockerReady ? "success" : "danger",
      summary: dockerReady
        ? "Docker daemon is active for baseline builds, Harbor runs, and mutation testing."
        : health?.docker_reason || "Docker daemon is unavailable, so container execution is blocked.",
      howToFix:
        dockerKnown && !dockerReady
          ? [
              "Install and start Docker Desktop or the Docker daemon on the backend host.",
              "Verify the backend process can connect to the container socket.",
              "Click Refresh to unlock baseline verification, Harbor runs, and mutation testing.",
            ]
          : undefined,
    },
    {
      id: "llm",
      label: "LLM Provider",
      icon: Cpu,
      statusLabel: hasMissingLlmEvidence ? "Not ready" : "Unknown",
      tone: hasMissingLlmEvidence ? "danger" : "warning",
      summary: hasMissingLlmEvidence
        ? "No model provider key is configured on the server; automated generation cannot run."
        : "Server key availability cannot be queried from health telemetry without a live run.",
      howToFix: [
        "Set a server-side key for OpenAI, Anthropic, or Gemini in environment configuration.",
        "Or author reference patches and tests directly using Manual Edit.",
      ],
      actionLabel: "Open Manual Edit",
      actionTo: manualEditRoute,
    },
    {
      id: "toolchain",
      label: "Repo Toolchain",
      icon: Wrench,
      statusLabel: !toolchainKnown ? "Unknown" : toolchainReady ? "Ready" : "Not ready",
      tone: !toolchainKnown ? "neutral" : toolchainReady ? "success" : "warning",
      summary: !activeRepo
        ? "Connect a starter repository to inspect native setup and test runner readiness."
        : toolchainReady
          ? `${activeRepo.owner_name}/${activeRepo.repo_name} baseline passed inside Docker.`
          : `${activeRepo.owner_name}/${activeRepo.repo_name} baseline has not been verified in Docker yet.`,
      howToFix:
        !toolchainReady
          ? [
              "Ensure Docker is running and open the Repositories page.",
              "Select a 40-character commit and run Verify baseline.",
            ]
          : undefined,
      actionLabel: activeRepo ? "Verify Baseline" : "Select Starter Repo",
      actionTo: activeRepo
        ? `/app/repositories?repo=${encodeURIComponent(activeRepo.id)}`
        : "/app/repositories",
    },
  ];

  const attentionCount = checks.filter(
    (c) => c.statusLabel !== "Ready" && !(c.id === "llm" && !hasMissingLlmEvidence),
  ).length;

  return (
    <Card>
      <CardHeader
        title="System Readiness"
        description={
          attentionCount > 0
            ? `${attentionCount} precondition${attentionCount === 1 ? "" : "s"} require setup or remain unverified (${apiOk ? `API ${latencyMs ?? "--"} ms` : "API offline"})`
            : `Harbor 0.25.x, Git, Docker${toolchainReady ? ", and repository toolchain" : ""} ready (${apiOk ? `API ${latencyMs ?? "--"} ms` : "API offline"})`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={allCoreHealthy && attentionCount === 0 ? "success" : "warning"}>
              {allCoreHealthy && attentionCount === 0 ? "All Ready" : `${attentionCount} Attention`}
            </Badge>
            <Button type="button" variant="secondary" size="sm" onClick={() => refresh(true)}>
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
              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <span>{isExpanded ? "Collapse" : "Details"}</span>
            </Button>
          </div>
        }
      />

      {isExpanded ? (
        <div className="space-y-4 p-5">
          {dockerKnown && !dockerReady ? (
            <div
              role="status"
              className="flex flex-wrap items-start justify-between gap-3 rounded-[8px] border border-ember/40 bg-ember-soft/45 p-3.5 text-[13px] text-ink-primary"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge tone="ember">Showcase Mode (Read-Only Evidence)</Badge>
                  <span className="font-semibold text-ink-primary">
                    Hosted backend has no Docker daemon
                  </span>
                </div>
                <p className="text-ink-secondary">
                  Live container builds, baseline verification, Harbor nop/oracle trials, and AST mutation runs require Docker Engine and fail closed on hosts without Docker. Workspace views below display verified evidence loaded directly from committed{" "}
                  <code className="font-mono text-[12px] text-tungsten">artifacts/click_release/</code>{" "}
                  records rather than mock data.
                </p>
              </div>
              <Link to="/docs#reproduce" className="shrink-0">
                <Button size="sm" variant="secondary">
                  <span>Run locally with Docker</span>
                </Button>
              </Link>
            </div>
          ) : null}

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
                          ? "border-verified/35 bg-verified-soft/20"
                          : "border-border bg-surface-2/60"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-primary">
                        <Icon className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.6} />
                        <span>{item.label}</span>
                      </span>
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
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-ember-text hover:underline"
                        >
                          <HelpCircle className="h-3 w-3" />
                          <span>{fixOpen ? "Hide fix" : "How to fix"}</span>
                        </button>
                        {fixOpen ? (
                          <ol className="mt-2 list-decimal space-y-1 border-t border-border pt-2 pl-4 text-[12px] leading-[17px] text-ink-primary">
                            {item.howToFix.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                        ) : null}
                      </div>
                    ) : null}

                    {item.actionLabel && item.actionTo ? (
                      <Link
                        to={item.actionTo}
                        className="inline-block font-mono text-[11.5px] font-medium text-tungsten hover:underline"
                      >
                        {item.actionLabel}
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setTechDetailsOpen((p) => !p)}
              aria-expanded={techDetailsOpen}
              className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink-tertiary hover:text-ink-primary"
            >
              {techDetailsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              <span>Environment runtime summary</span>
            </button>
            {techDetailsOpen ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-4 rounded-[8px] border border-border bg-canvas/80 px-3.5 py-2.5 font-mono text-[12px] text-ink-secondary">
                <span>Harbor: {health?.harbor_version || "Unknown"}</span>
                <span>Git: {health?.git_version || "Unknown"}</span>
                <span>Sandbox isolation: {health?.sandbox_isolation || "Unknown"}</span>
                <span>Environment mode: {health?.environment || "Unknown"}</span>
              </div>
            ) : null}
          </div>

          {!allCoreHealthy ? (
            <div className="flex items-start gap-2 rounded-[8px] border border-border bg-surface-2/80 px-3.5 py-2.5 text-[12.5px] text-ink-secondary">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
              <span>
                Actions that depend on Docker or verified baselines are gated honestly until preconditions report Ready.
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
