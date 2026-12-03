export interface ClassifiedWorkflowError {
  kind: "missing_llm_key" | "sandbox_unavailable" | "stage_failure";
  title: string;
  summary: string;
  steps: string[];
  rawMessage: string;
  showManualEdit: boolean;
}

/**
 * Interprets raw backend workflow/stage error messages into structured,
 * plain-language guidance without ever asking users to paste API secrets in UI.
 */
export function classifyWorkflowError(rawError: string | null | undefined): ClassifiedWorkflowError | null {
  const raw = (rawError || "").trim();
  if (!raw) return null;

  if (/no llm api key|api key configured|missing .*key|provider .* not configured/i.test(raw)) {
    return {
      kind: "missing_llm_key",
      title: "LLM provider not configured",
      summary:
        "Automated generation needs a server-side API key for the chosen model provider.",
      steps: [
        "Configure the matching model provider key in the server environment settings.",
        "Restart the backend service so the configuration loads.",
        "Re-run the workflow, or switch to Manual Edit in Implementation.",
      ],
      rawMessage: raw,
      showManualEdit: true,
    };
  }

  if (/docker|sandbox|daemon|container/i.test(raw)) {
    return {
      kind: "sandbox_unavailable",
      title: "Sandbox runtime unavailable",
      summary: "Isolated Docker execution could not start on the backend host.",
      steps: [
        "Start Docker Desktop or ensure the host Docker daemon is running.",
        "Check sandbox readiness in the top bar telemetry popover or Settings.",
        "Re-run validation once the container runtime is online.",
      ],
      rawMessage: raw,
      showManualEdit: false,
    };
  }

  return {
    kind: "stage_failure",
    title: "Pipeline stage halted",
    summary: "Review the backend trace below and retry once the underlying condition is resolved.",
    steps: [
      "Expand the raw backend detail below or download the workflow log.",
      "Verify repository readiness or author the patch manually in Implementation.",
    ],
    rawMessage: raw,
    showManualEdit: true,
  };
}
