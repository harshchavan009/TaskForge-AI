import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export const TRACK1_PIPELINE_STAGES = [
  {
    key: "snapshot_baseline",
    number: "01",
    label: "Snapshot & baseline verification",
    shortLabel: "Baseline",
    description: "Clone eligible starter repo and verify build plus existing tests in Docker at pinned 40-char commit.",
  },
  {
    key: "analysis",
    number: "02",
    label: "Analysis",
    shortLabel: "Analysis",
    description: "Inspect AST module graph, manifests, dependencies, and regression test inventory.",
  },
  {
    key: "variation_planning",
    number: "03",
    label: "Variation planning",
    shortLabel: "Variation",
    description: "Plan 5 substantively distinct behavior changes and feature additions without rewording.",
  },
  {
    key: "instruction",
    number: "04",
    label: "Instruction (instruction.md)",
    shortLabel: "instruction.md",
    description: "Author complete requirements and acceptance criteria with zero solution or test code leakage.",
  },
  {
    key: "solution_tests",
    number: "05",
    label: "Solution and tests",
    shortLabel: "Solution",
    description: "Produce clean git patch diff plus offline tests matching the repo native test runner.",
  },
  {
    key: "package_build",
    number: "06",
    label: "Package build",
    shortLabel: "Package",
    description: "Assemble Harbor 0.25.x folder structure, Dockerfile, task.toml, and real fail_to_pass/pass_to_pass JSON.",
  },
  {
    key: "harbor_validation",
    number: "07",
    label: "Harbor validation (nop, oracle)",
    shortLabel: "Harbor",
    description: "Run baseline nop (expected reward 0.0) and reference oracle (expected reward 1.0 twice) in Docker.",
  },
  {
    key: "quality_gates",
    number: "08",
    label: "Quality gates (mutation, novelty, alignment)",
    shortLabel: "Gates",
    description: "Verify hermetic tests, instruction-test alignment, mutation kill rate, and upstream novelty.",
  },
  {
    key: "export",
    number: "09",
    label: "Export",
    shortLabel: "Export",
    description: "Package verified Harbor tasks, per-task evidence, manifest, and Submission Kit deliverables.",
  },
] as const;

export const REWARD_FORMULA_SUMMARY =
  "Any failing regression test forces reward 0.0; passing all feature tests gives 1.0; partial feature passes yield the passing share (passed / total); null means environment crash.";

export function buildHarborCliCommand(taskSlug: string, agent: "nop" | "oracle"): string {
  const safeSlug = taskSlug || "<task_dir>";
  return `harbor run -p ./out/${safeSlug} -a ${agent} -k 1 -o ./out/harbor_jobs/${safeSlug}_${agent} --no-delete -y`;
}

export function isFullSha40(value: string): boolean {
  return /^[0-9a-f]{40}$/i.test(value.trim());
}

export function formatHarborReward(reward: number | null | undefined): string {
  if (reward === null || reward === undefined || Number.isNaN(reward)) {
    return "null";
  }
  return reward.toFixed(1);
}

/**
 * Keeps repo, commit, task, set, and tab synced in the browser URL query string.
 */
export function useUrlSelectionState() {
  const [searchParams, setSearchParams] = useSearchParams();

  const repo = searchParams.get("repo") || "";
  const commit = searchParams.get("commit") || "";
  const task = searchParams.get("task") || "";
  const set = searchParams.get("set") || "";
  const tab = searchParams.get("tab") || "";

  const updateSelection = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "") {
          next.delete(k);
        } else {
          next.set(k, v);
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  return { repo, commit, task, set, tab, updateSelection };
}

export interface ManualSubmissionMeta {
  walkthroughVideoUrl: string;
  runnableConfirmed: boolean;
  technicalExplanationDraft: string;
}

const SUBMISSION_META_PREFIX = "taskforge_submission_meta_v1_";

export function loadManualSubmissionMeta(key: string): ManualSubmissionMeta {
  const fallback: ManualSubmissionMeta = {
    walkthroughVideoUrl: "",
    runnableConfirmed: false,
    technicalExplanationDraft: "",
  };
  if (typeof window === "undefined" || !key) return fallback;
  try {
    const raw = window.localStorage.getItem(SUBMISSION_META_PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ManualSubmissionMeta>;
    return {
      walkthroughVideoUrl: typeof parsed.walkthroughVideoUrl === "string" ? parsed.walkthroughVideoUrl : "",
      runnableConfirmed: Boolean(parsed.runnableConfirmed),
      technicalExplanationDraft:
        typeof parsed.technicalExplanationDraft === "string" ? parsed.technicalExplanationDraft : "",
    };
  } catch {
    return fallback;
  }
}

export function saveManualSubmissionMeta(key: string, meta: ManualSubmissionMeta): void {
  if (typeof window === "undefined" || !key) return;
  try {
    window.localStorage.setItem(SUBMISSION_META_PREFIX + key, JSON.stringify(meta));
  } catch {
    // Ignore storage access restrictions
  }
}
