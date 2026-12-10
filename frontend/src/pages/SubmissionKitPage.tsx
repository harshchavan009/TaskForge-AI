import { Link } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { usePreferences } from "../lib/preferences";
import {
  loadManualSubmissionMeta,
  saveManualSubmissionMeta,
  useUrlSelectionState,
} from "../lib/track1";
import { safeExternalHttpsUrl, shortSha } from "../lib/utils";
import type {
  BaselineVerificationRun,
  Repository,
  TaskSetDeclarations,
  TaskSetRecord,
  TaskSetWithTasks,
} from "../types/api";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  CopyButton,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  Timestamp,
  useToast,
} from "../components/ui";

export function SubmissionKitPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { activeRepoId, setActiveRepoId } = usePreferences();
  const { repo: urlRepoId, set: urlSetId, updateSelection } = useUrlSelectionState();
  const canMutate = user?.role === "admin" || user?.role === "engineer";

  const reposQuery = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
  });

  const eligibleRepos = useMemo(
    () =>
      (reposQuery.data || []).filter(
        (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
      ),
    [reposQuery.data],
  );

  const selectedRepoId =
    (urlRepoId && eligibleRepos.some((r) => r.id === urlRepoId) ? urlRepoId : "") ||
    (activeRepoId && eligibleRepos.some((r) => r.id === activeRepoId) ? activeRepoId : "") ||
    eligibleRepos[0]?.id ||
    "";
  const selectedRepo = eligibleRepos.find((r) => r.id === selectedRepoId) || null;

  const taskSetsQuery = useQuery({
    queryKey: ["task-sets", selectedRepoId],
    queryFn: () =>
      apiFetch<TaskSetRecord[]>(
        selectedRepoId
          ? `/task-sets?repository_id=${encodeURIComponent(selectedRepoId)}`
          : "/task-sets",
      ),
    enabled: Boolean(selectedRepoId),
  });

  const taskSets = taskSetsQuery.data || [];
  const activeSetSummary = taskSets.find((s) => s.id === urlSetId) || taskSets[0] || null;

  const taskSetDetailQuery = useQuery({
    queryKey: ["task-set-detail", activeSetSummary?.id],
    queryFn: () => apiFetch<TaskSetWithTasks>(`/task-sets/${activeSetSummary!.id}`),
    enabled: Boolean(activeSetSummary?.id),
  });

  const declarationsQuery = useQuery({
    queryKey: ["task-set-declarations", activeSetSummary?.id],
    queryFn: () => apiFetch<TaskSetDeclarations>(`/task-sets/${activeSetSummary!.id}/declarations`),
    enabled: Boolean(activeSetSummary?.id),
  });

  const baselineRunsQuery = useQuery({
    queryKey: ["baseline-runs", selectedRepoId],
    queryFn: () =>
      apiFetch<BaselineVerificationRun[]>(`/repositories/${selectedRepoId}/baseline-runs`),
    enabled: Boolean(selectedRepoId),
  });

  const setKey = activeSetSummary?.id || selectedRepoId || "default";
  const [walkthroughUrl, setWalkthroughUrl] = useState("");
  const [runnableConfirmed, setRunnableConfirmed] = useState(false);
  const [techDraft, setTechDraft] = useState("");

  const setTasks = taskSetDetailQuery.data?.tasks || [];
  const validatedTasks = setTasks.filter(
    (t) => t.status === "validated" || t.status === "exported",
  );
  const declarations = declarationsQuery.data;

  const computedDefaultDraft = useMemo(() => {
    const repoName = selectedRepo
      ? `${selectedRepo.owner_name}/${selectedRepo.repo_name}`
      : "No starter selected";
    const baseSha =
      activeSetSummary?.base_commit_sha ||
      selectedRepo?.baseline_commit_sha ||
      selectedRepo?.resolved_commit_sha ||
      "Unresolved";
    const autoRate =
      declarations && typeof declarations.automation_rate === "number"
        ? `${(declarations.automation_rate * 100).toFixed(1)}%`
        : "Unknown";

    return [
      "# Technical Explanation - Innodata Track 1 Coding Task Factory",
      "",
      "## Starter Repository & Commit",
      `- Repository: ${repoName}`,
      `- Base Commit: ${baseSha}`,
      `- Run Config Hash: ${activeSetSummary?.run_config_hash || "Not generated yet"}`,
      "",
      "## Architecture & Design Decisions",
      "- Immutable Git snapshot storage with isolated Docker verification (non-root, network disabled).",
      "- VariationMatrixPlanner enforces 5 orthogonal feature and behavior-change tasks per starter repo without surface rewording.",
      "- Harbor 0.25.x packager outputs instruction.md, solution/, tests/, environment/Dockerfile, and task.toml.",
      "",
      "## Validation & Automation Metrics",
      `- Tasks Generated: ${setTasks.length}`,
      `- Tasks Validated (nop=0.0, oracle=1.0): ${validatedTasks.length}`,
      `- Manual Fixes Recorded: ${declarations?.manual_fix_count ?? 0}`,
      `- Automation Rate: ${autoRate}`,
      "",
      "## Declared Models & Tools",
      ...(declarations?.model_usage?.length
        ? declarations.model_usage.map(
            (m) => `- ${m.provider}/${m.model}: ${m.calls} calls (${m.total_tokens} tokens)`,
          )
        : ["- Deterministic static pipeline (no live LLM calls recorded for this set)."]),
    ].join("\n");
  }, [selectedRepo, activeSetSummary, setTasks.length, validatedTasks.length, declarations]);

  useEffect(() => {
    const loaded = loadManualSubmissionMeta(setKey);
    setWalkthroughUrl(loaded.walkthroughVideoUrl);
    setRunnableConfirmed(loaded.runnableConfirmed);
    setTechDraft(loaded.technicalExplanationDraft || computedDefaultDraft);
  }, [setKey, computedDefaultDraft]);

  const persistManualMeta = (next: {
    walkthroughVideoUrl?: string;
    runnableConfirmed?: boolean;
    technicalExplanationDraft?: string;
  }) => {
    const merged = {
      walkthroughVideoUrl: next.walkthroughVideoUrl ?? walkthroughUrl,
      runnableConfirmed: next.runnableConfirmed ?? runnableConfirmed,
      technicalExplanationDraft: next.technicalExplanationDraft ?? techDraft,
    };
    saveManualSubmissionMeta(setKey, merged);
  };

  const regenerateBundleMutation = useMutation({
    mutationFn: () =>
      apiFetch<Record<string, unknown>>(
        `/task-sets/${activeSetSummary!.id}/export-evidence`,
        { method: "POST" },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-sets"] });
      setTechDraft(computedDefaultDraft);
      persistManualMeta({ technicalExplanationDraft: computedDefaultDraft });
      toast.success("Submission evidence bundle refreshed");
    },
    onError: (err) => {
      toast.error("Failed to refresh evidence", humanizeApiError(err));
    },
  });

  const handleDownloadTechnicalMd = () => {
    const blob = new Blob([techDraft || computedDefaultDraft], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "TECHNICAL_EXPLANATION.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Downloaded TECHNICAL_EXPLANATION.md");
  };

  const hasBaselineOrValidationEvidence = Boolean(
    (baselineRunsQuery.data || []).some((b) => b.status === "passed") || validatedTasks.length > 0,
  );
  const safeWalkthroughHref = safeExternalHttpsUrl(walkthroughUrl);

  const deliverables = [
    {
      id: "runnable_source",
      title: "1. Runnable source and setup instructions",
      source: "Manual",
      ready: runnableConfirmed,
      statusText: runnableConfirmed ? "Confirmed" : "Unconfirmed",
      detail: "Confirm repository README, Docker Compose setup, and headless CLI execution cleanly reproduce runs.",
    },
    {
      id: "sample_packages",
      title: "2. Sample Harbor 0.25.x task packages tagged to starting commit",
      source: "Computed",
      ready: validatedTasks.length >= 5,
      statusText: `${validatedTasks.length} of 5 validated`,
      detail: activeSetSummary
        ? `Pinned to base_commit ${shortSha(activeSetSummary.base_commit_sha)}`
        : "No task set selected yet.",
    },
    {
      id: "validation_evidence",
      title: "3. Validation evidence (nop/oracle rewards, logs, mutation)",
      source: "Computed",
      ready: hasBaselineOrValidationEvidence,
      statusText: hasBaselineOrValidationEvidence ? "Collected" : "Pending runs",
      detail: `${(baselineRunsQuery.data || []).length} baseline run(s), ${validatedTasks.length} validated task(s).`,
    },
    {
      id: "technical_explanation",
      title: "4. Technical explanation (architecture, models, variation strategy)",
      source: "Computed + Editable",
      ready: (techDraft || computedDefaultDraft).trim().length > 100,
      statusText: "Draft ready",
      detail: "Editable Markdown draft below populated from real task-set declarations.",
    },
    {
      id: "walkthrough_video",
      title: "5. Walkthrough demo video",
      source: "Manual",
      ready: Boolean(safeWalkthroughHref),
      statusText: safeWalkthroughHref ? "Link saved" : "Pending URL",
      detail: safeWalkthroughHref || "Provide a public HTTPS demo video link below.",
    },
  ];

  const automationRateLabel =
    declarations && declarations.task_count > 0
      ? `${(declarations.automation_rate * 100).toFixed(1)}%`
      : "Unknown";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Track 1 Submission Kit"
        description="Honest deliverable readiness checklist, real model declarations, manual fix audit log, automation rate, and editable Technical Explanation."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {activeSetSummary && canMutate ? (
              <Button
                variant="secondary"
                loading={regenerateBundleMutation.isPending}
                onClick={() => regenerateBundleMutation.mutate()}
              >
                <RefreshCw className="h-4 w-4" />
                <span>Refresh Evidence Manifest</span>
              </Button>
            ) : null}
            <Button variant="primary" onClick={handleDownloadTechnicalMd}>
              <Download className="h-4 w-4" />
              <span>Download Markdown</span>
            </Button>
          </div>
        }
      />

      {/* Context Selector + Automation Rate */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card className="p-4">
          <div className="mb-1 font-mono text-[11px] uppercase text-ink-tertiary">
            Starter Repository
          </div>
          {eligibleRepos.length > 0 ? (
            <Select
              aria-label="Select starter repository"
              value={selectedRepoId}
              onChange={(nextRepo) => {
                setActiveRepoId(nextRepo);
                updateSelection({ repo: nextRepo, set: "" });
              }}
              options={eligibleRepos.map((r) => ({
                value: r.id,
                label: `${r.owner_name}/${r.repo_name}`,
              }))}
            />
          ) : (
            <div className="text-[13px] text-ink-tertiary">None connected</div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-1 font-mono text-[11px] uppercase text-ink-tertiary">
            Task Set
          </div>
          {taskSets.length > 0 ? (
            <Select
              aria-label="Select task set"
              value={activeSetSummary?.id || ""}
              onChange={(nextSet) => updateSelection({ set: nextSet })}
              options={taskSets.map((s) => ({
                value: s.id,
                label: `${s.id.slice(0, 8)} (${shortSha(s.base_commit_sha)})`,
              }))}
            />
          ) : (
            <div className="text-[13px] text-ink-tertiary">No task set generated</div>
          )}
        </Card>

        <Card className="p-4">
          <div className="font-mono text-[11px] uppercase text-ink-tertiary">
            Automation Rate
          </div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink-primary">
            {automationRateLabel}
          </div>
          <div className="text-[12px] text-ink-tertiary">
            {declarations
              ? `${Math.max(0, declarations.task_count - new Set((declarations.manual_fixes || []).map((f) => f.task_id).filter(Boolean)).size)} of ${declarations.task_count} tasks automated (${declarations.manual_fix_count} manual fix logs)`
              : "Computed from real task set records"}
          </div>
        </Card>

        <Card className="p-4">
          <div className="font-mono text-[11px] uppercase text-ink-tertiary">
            Validated Packages
          </div>
          <div className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink-primary">
            {validatedTasks.length} of 5
          </div>
          <div className="text-[12px] text-ink-tertiary">
            Harbor nop=0.0 and oracle=1.0 passed
          </div>
        </Card>
      </div>

      {/* 5 Deliverables Checklist */}
      <Card>
        <CardHeader
          title="Required Submission Deliverables"
          description="Computed items read directly from verified backend records; uncomputable items are explicitly labeled Manual."
        />
        <div className="divide-y divide-border px-5">
          {deliverables.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-medium text-ink-primary">{d.title}</span>
                  <Badge tone={d.source === "Manual" ? "warning" : "info"}>
                    {d.source}
                  </Badge>
                </div>
                <p className="text-[12.5px] text-ink-secondary">{d.detail}</p>
              </div>
              <Badge tone={d.ready ? "success" : "neutral"}>
                {d.ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                <span>{d.statusText}</span>
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Manual Controls: Runnable Source & Walkthrough Video */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Walkthrough Demo Video"
            description="Attach your submission walkthrough link for judges."
            action={<Badge tone="warning">Manual</Badge>}
          />
          <div className="space-y-3 p-5">
            <Input
              value={walkthroughUrl}
              onChange={(e) => {
                const v = e.target.value;
                setWalkthroughUrl(v);
                persistManualMeta({ walkthroughVideoUrl: v });
              }}
              placeholder="https://youtu.be/... or https://loom.com/share/..."
              aria-label="Walkthrough video HTTPS link"
            />
            {safeWalkthroughHref ? (
              <a
                href={safeWalkthroughHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[13px] text-tungsten hover:underline"
              >
                <span>Open walkthrough video</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Runnable Source Confirmation"
            description="Confirm setup docs, Docker Compose, and headless CLI work cleanly in a fresh environment."
            action={<Badge tone="warning">Manual</Badge>}
          />
          <div className="p-5">
            <Checkbox
              id="confirm-runnable-source"
              checked={runnableConfirmed}
              onChange={(next) => {
                setRunnableConfirmed(next);
                persistManualMeta({ runnableConfirmed: next });
              }}
              label="I verified runnable source setup and Harbor execution instructions are complete."
            />
          </div>
        </Card>
      </div>

      {/* Declared Models Table & Manual Fixes Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Declared Models & Tools"
            description="Aggregated directly from backend LLM usage logs for the active task set."
          />
          <div className="p-5">
            {declarationsQuery.isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : !declarations?.model_usage?.length ? (
              <EmptyState
                icon={<ClipboardCheck className="h-5 w-5" />}
                title="No LLM provider calls recorded"
                description="Tasks in this set ran using deterministic static/offline synthesis with zero paid API usage."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[12.5px]">
                  <thead className="border-b border-border text-ink-tertiary">
                    <tr>
                      <th scope="col" className="py-2 pr-3">Provider</th>
                      <th scope="col" className="py-2 pr-3">Model</th>
                      <th scope="col" className="py-2 pr-3">Purpose</th>
                      <th scope="col" className="py-2 pr-3">Calls</th>
                      <th scope="col" className="py-2">Total Tokens</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-ink-primary">
                    {declarations.model_usage.map((m, idx) => (
                      <tr key={`${m.provider}:${m.model}:${m.purpose ?? idx}`}>
                        <td className="py-2 pr-3">{m.provider}</td>
                        <td className="py-2 pr-3">{m.model}</td>
                        <td className="py-2 pr-3 text-ink-secondary">{m.purpose || "pipeline"}</td>
                        <td className="py-2 pr-3 tabular-nums">{m.calls}</td>
                        <td className="py-2 tabular-nums">{m.total_tokens}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Documented Manual Fixes"
            description="Every manual edit made during instruction, solution, or test authoring."
          />
          <div className="p-5">
            {declarationsQuery.isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : !declarations?.manual_fixes?.length ? (
              <div className="text-[13px] text-ink-secondary">
                Zero manual interventions logged (100% automated for this task set).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="border-b border-border font-mono text-ink-tertiary">
                    <tr>
                      <th scope="col" className="py-2 pr-3">Stage</th>
                      <th scope="col" className="py-2 pr-3">Type</th>
                      <th scope="col" className="py-2 pr-3">Reason</th>
                      <th scope="col" className="py-2">Recorded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-ink-primary">
                    {declarations.manual_fixes.map((fix) => (
                      <tr key={fix.id}>
                        <td className="py-2 pr-3 font-mono">{fix.stage}</td>
                        <td className="py-2 pr-3">
                          <Badge tone="warning">Manual fix</Badge>
                        </td>
                        <td className="py-2 pr-3 text-ink-secondary">{fix.description}</td>
                        <td className="py-2 text-ink-tertiary">
                          <Timestamp value={fix.created_at} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Computed Evidence & Documentation Links + Per-Task Reproduce Commands */}
      <Card>
        <CardHeader
          title="Committed Evidence Links & Per-Task Reproduction"
          description="Computed references to the verified repository artifacts, documentation, and exact Harbor 0.25.x trial commands."
          action={
            <Link to="/docs#reproduce">
              <Button size="sm" variant="secondary">
                <span>How to Reproduce</span>
              </Button>
            </Link>
          }
        />
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Evidence Folder",
                path: activeSetSummary?.out_dir?.includes("click_release")
                  ? "artifacts/click_release/"
                  : activeSetSummary?.out_dir || "artifacts/click_release/",
              },
              {
                label: "Bundle Manifest",
                path: "artifacts/click_release/manifest.json",
              },
              {
                label: "Technical Explanation",
                path: "docs/TECHNICAL_EXPLANATION.md",
              },
              {
                label: "Demo Script & Audit",
                path: "docs/DEMO_SCRIPT.md | docs/PRE_SUBMISSION_AUDIT.md",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex flex-col justify-between gap-2 rounded-[8px] border border-border bg-surface-2/60 p-3"
              >
                <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  {item.label}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[12px] text-ink-primary">{item.path}</code>
                  <CopyButton value={item.path} label="Copy path" />
                </div>
              </div>
            ))}
          </div>

          {setTasks.length > 0 ? (
            <div className="space-y-2.5 border-t border-border pt-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                Reproduce Each Task ({setTasks.length})
              </div>
              <div className="space-y-2">
                {setTasks.map((t, idx) => {
                  const pkgDir = t.harbor_package_dir || "";
                  const slugFolder = pkgDir.split("/").filter(Boolean).pop() || t.id;
                  const relPkgPath = `artifacts/click_release/${slugFolder}`;
                  const reproCmd = `harbor run -p ${relPkgPath} -a nop -k 1 -o /tmp/nop_${idx + 1} --no-delete -y && harbor run -p ${relPkgPath} -a oracle -k 1 -o /tmp/oracle_${idx + 1} --no-delete -y`;
                  return (
                    <div
                      key={t.id}
                      className="rounded-[8px] border border-border bg-canvas/75 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">Task {idx + 1}</Badge>
                          <span className="text-[13px] font-medium text-ink-primary">{t.title}</span>
                        </div>
                        <CopyButton value={reproCmd} label="Copy nop & oracle commands" />
                      </div>
                      <pre className="mt-2 overflow-x-auto font-mono text-[11.5px] leading-relaxed text-ink-secondary">
                        {`harbor run -p ${relPkgPath} -a nop -k 1 -o /tmp/nop_${idx + 1} --no-delete -y\nharbor run -p ${relPkgPath} -a oracle -k 1 -o /tmp/oracle_${idx + 1} --no-delete -y`}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Editable Technical Explanation */}
      <Card>
        <CardHeader
          title="Technical Explanation (Editable Markdown Draft)"
          description="Edit freely and download as TECHNICAL_EXPLANATION.md for your hackathon submission."
          action={
            <Button size="sm" variant="secondary" onClick={handleDownloadTechnicalMd}>
              <Download className="h-3.5 w-3.5" />
              <span>Download .md</span>
            </Button>
          }
        />
        <div className="p-5">
          <Textarea
            rows={14}
            value={techDraft}
            onChange={(e) => {
              const v = e.target.value;
              setTechDraft(v);
              persistManualMeta({ technicalExplanationDraft: v });
            }}
            className="font-mono text-[12.5px] leading-relaxed"
            aria-label="Editable technical explanation Markdown"
          />
        </div>
      </Card>
    </div>
  );
}
