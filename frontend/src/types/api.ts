export type UserRole = "admin" | "engineer" | "viewer";

export interface HealthResponse {
  status: string;
  app_name: string;
  environment: string;
  database_ok: boolean;
  version?: string;
  sandbox_available?: boolean;
  sandbox_isolation?: string;
  snapshot_mode_verified?: boolean;
  harbor_version?: string | null;
  harbor_compatible?: boolean;
  docker_status?: string;
  docker_reason?: string | null;
  git_status?: string;
  git_version?: string | null;
  system_ready?: boolean;
  readiness_issues?: string[];
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: User;
}

export interface Repository {
  id: string;
  owner_id: string;
  github_url: string;
  owner_name: string;
  repo_name: string;
  requested_ref: string | null;
  resolved_commit_sha: string | null;
  default_branch: string | null;
  status: "pending" | "cloning" | "ready" | "failed";
  eligibility_status?: "eligible" | "ineligible";
  starter_key?: string | null;
  baseline_commit_sha?: string | null;
  baseline_verified?: boolean;
  baseline_verified_at?: string | null;
  error_message: string | null;
  size_bytes: number;
  file_count: number;
  languages: Record<string, number>;
  detected_metadata: {
    manifests?: string[];
    has_tests_dir?: boolean;
    commit_summary?: string;
    committed_at?: string;
    frameworks?: string[];
    test_frameworks?: string[];
    detected_commands?: Record<string, string>;
    dependencies_count?: number;
    endpoints_count?: number;
    tests_count?: number;
  };
  created_at: string;
  updated_at: string;
}

export interface DependencyItem {
  name: string;
  version_spec: string;
  source: string;
  group: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  language?: string | null;
  size_bytes?: number;
  children?: FileTreeNode[];
}

export interface ModuleGraphNode {
  id: string;
  path: string;
  language: string;
  imports_count: number;
  symbol_count: number;
}

export interface ModuleGraphEdge {
  source: string;
  target: string;
  import_name: string;
  is_internal: boolean;
}

export interface ApiEndpointItem {
  method: string;
  path: string;
  handler: string;
  file_path: string;
  line_number: number;
  framework: string;
}

export interface TestInventoryItem {
  file_path: string;
  framework: string;
  test_name: string;
  line_number: number;
  kind: string;
}

export interface RepoAnalysis {
  id: string;
  repository_id: string;
  commit_sha: string;
  languages: Record<string, number>;
  frameworks: string[];
  dependencies: DependencyItem[];
  test_frameworks: string[];
  detected_commands: Record<string, string>;
  module_graph: {
    nodes: ModuleGraphNode[];
    edges: ModuleGraphEdge[];
  };
  api_endpoints: ApiEndpointItem[];
  test_inventory: TestInventoryItem[];
  file_tree: FileTreeNode[];
  architecture_summary: string;
  created_at: string;
}

export interface RepoFileContent {
  path: string;
  size_bytes: number;
  content: string;
}

export interface TaskOpportunity {
  id: string;
  repository_id: string;
  analysis_id: string;
  title: string;
  rationale: string;
  target_files: string[];
  score: number;
  category: string;
  constraints_json: {
    generation_source?: string;
  };
  status: string;
  created_at: string;
}

export interface RequirementItem {
  id: string;
  description: string;
  target_file?: string | null;
}

export interface AcceptanceCriterionItem {
  id: string;
  criterion: string;
  verification_type: "unit_test" | "integration_test" | "api_contract" | "cli_behavior";
}

export interface DuplicateCheckResult {
  checked_against_count: number;
  is_potential_duplicate: boolean;
  max_similarity: number;
  similar_tasks: Array<{
    task_id: string;
    title: string;
    status: string;
    similarity_score: number;
    overlapping_files: string[];
  }>;
  variation_suggestions: string[];
}

export interface TaskRecord {
  id: string;
  repository_id: string;
  opportunity_id: string | null;
  created_by_id: string;
  title: string;
  problem_statement: string;
  requirements: RequirementItem[];
  acceptance_criteria: AcceptanceCriterionItem[];
  starting_commit_sha: string;
  status: "draft" | "approved" | "rejected" | "implementing" | "validating" | "validated" | "failed" | "exported";
  duplicate_check: DuplicateCheckResult;
  review_notes: string | null;
  task_set_id?: string | null;
  task_type?: "feature" | "behavior_change" | string;
  variation_key?: string | null;
  harbor_package_dir?: string | null;
  quality_gate_status?: string;
  quality_gate_report?: QualityGateReport | null;
  created_at: string;
  updated_at: string;
}

export interface StarterRepoConfig {
  id: string;
  key: "click" | "zod" | "jsoncpp" | string;
  owner_name: string;
  repo_name: string;
  github_url: string;
  language: string;
  test_runner: string;
  setup_command: string;
  test_command: string;
  docker_base_image: string;
  default_license: string;
  package_name: string;
  is_active: boolean;
}

export interface CommitRefItem {
  ref: string;
  name: string;
  sha: string;
  summary: string | null;
  committed_at: string | null;
}

export interface RepositoryRefsResponse {
  repository_id: string;
  resolved_commit_sha: string | null;
  release_tags: CommitRefItem[];
  recent_commits: CommitRefItem[];
}

export interface BaselineVerificationRun {
  id: string;
  repository_id: string;
  commit_sha: string;
  status: "passed" | "failed" | "blocked" | "error" | string;
  docker_image: string;
  setup_command: string;
  test_command: string;
  passed_count: number;
  failed_count: number;
  skipped_count: number;
  duration_seconds: number;
  build_log: string;
  test_log: string;
  blocked_reason: string | null;
  created_at: string;
}

export interface QualityGateReport {
  task_id?: string;
  quality_gate_status?: string;
  passed: boolean;
  hermetic_ok: boolean;
  hermetic_violations: Array<{ rule: string; snippet: string; reason: string }>;
  instruction_alignment_ok: boolean;
  unmentioned_symbols: string[];
  scope_ok: boolean;
  scope_violations: string[];
  behavioral_uniqueness_ok: boolean;
  similar_task_conflicts: Array<{
    sibling_task_id: string;
    sibling_title: string;
    behavior_score: number;
    token_jaccard: number;
    shared_files: string[];
    reason: string;
  }>;
  notes: string[];
}

export interface UpstreamCheckResponse {
  task_id?: string;
  status: "novel" | "already_exists_upstream" | "possible_overlap" | "skipped_offline" | string;
  upstream_head_sha: string | null;
  matched_commits: string[];
  matched_symbols: string[];
  feature_tests_passed_upstream: boolean | null;
  notes: string;
}

export interface VariationMatrixRow {
  slot: number;
  task_id: string;
  variation_key: string;
  axis: string;
  task_type: string;
  target_files: string[];
  interaction_scope: string;
  symbol_hint: string;
  upstream_status: string;
}

export interface TaskSetRecord {
  id: string;
  repository_id: string;
  created_by_id: string;
  base_commit_sha: string;
  target_count: number;
  status: string;
  variation_matrix: VariationMatrixRow[];
  run_config: Record<string, unknown>;
  run_config_hash: string;
  upstream_check_summary: Record<string, unknown>;
  automation_rate: number | null;
  out_dir: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskSetWithTasks {
  task_set: TaskSetRecord;
  tasks: TaskRecord[];
}

export interface ManualFixRecord {
  id: string;
  task_id: string | null;
  task_set_id: string | null;
  stage: string;
  fix_type: string;
  description: string;
  created_at: string;
}

export interface TaskSetDeclarations {
  task_set_id: string;
  run_config_hash: string;
  automation_rate: number;
  task_count: number;
  manual_fix_count: number;
  model_usage: Array<{
    provider: string;
    model: string;
    purpose?: string;
    calls: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  }>;
  manual_fixes: ManualFixRecord[];
}

export interface ReviewWarning {
  severity: "info" | "warning" | "error";
  code: string;
  file_path: string | null;
  message: string;
}

export interface ReferenceImplementation {
  id: string;
  task_id: string;
  workflow_run_id: string | null;
  patch_diff: string;
  changed_files: string[];
  test_patch_diff: string;
  test_files: string[];
  implementation_summary: string;
  review_warnings: ReviewWarning[];
  created_at: string;
}

export interface ValidationStageResult {
  status?: string;
  executed?: boolean;
  command?: string;
  exit_code?: number | null;
  duration_seconds?: number;
  timed_out?: boolean;
  blocked_reason?: string | null;
  counts?: {
    passed?: number;
    failed?: number;
    skipped?: number;
  };
  output_excerpt?: string;
  pre_impl_exit_code?: number | null;
  fail_to_pass_verified?: boolean;
  reason?: string;
}

export interface HarborTrialOutcome {
  agent?: string;
  command?: string[];
  reward?: number | null;
  environment_crash?: boolean;
  exit_code?: number | null;
  duration_seconds?: number;
  exception_type?: string | null;
  exception_message?: string | null;
  result_path?: string | null;
  log_excerpt?: string;
  per_test_results?: Array<{ name: string; group?: string; status: string }>;
}

export interface ValidationRun {
  id: string;
  task_id: string;
  implementation_id: string | null;
  overall_state:
    | "PENDING"
    | "RUNNING"
    | "PASSED"
    | "FAILED"
    | "BLOCKED"
    | "INCOMPLETE"
    | "ENVIRONMENT_CRASH";
  baseline_results: ValidationStageResult;
  feature_results: ValidationStageResult;
  regression_results: ValidationStageResult;
  mutation_results: {
    ran?: boolean;
    mutants_tested?: number;
    kill_rate?: number | null;
    score?: number | null;
    killed?: number;
    survived?: number;
    total?: number;
    note?: string;
    mutants?: Array<{
      file_path: string;
      line: number;
      description: string;
      status: string;
    }>;
  } | null;
  duration_seconds: number | null;
  exit_code: number | null;
  has_raw_log: boolean;
  error_summary: string | null;
  harbor_nop_reward?: number | null;
  harbor_oracle_reward?: number | null;
  harbor_oracle_retry_reward?: number | null;
  is_flaky?: boolean | null;
  environment_crash?: boolean;
  harbor_job_dir?: string | null;
  nop_job_result?: HarborTrialOutcome | null;
  oracle_job_result?: {
    attempt_1?: HarborTrialOutcome;
    attempt_2?: HarborTrialOutcome;
  } | null;
  upstream_check?: Record<string, unknown> | null;
  created_at: string;
  completed_at: string | null;
}

export interface ValidationLog {
  validation_id: string;
  content: string;
}

export interface ExportFilePreview {
  path: string;
  size_bytes: number;
  content_preview: string;
}

export interface ExportPreview {
  task_id: string;
  validation_run_id: string | null;
  adapter_name: string;
  adapter_version: string;
  schema_status: string;
  package_valid: boolean;
  missing_fields: string[];
  manifest: Record<string, unknown>;
  files: ExportFilePreview[];
}

export interface TaskExportRecord {
  id: string;
  task_id: string;
  validation_run_id: string;
  exported_by_id: string;
  adapter_name: string;
  adapter_version: string;
  package_valid: boolean;
  missing_fields: string[];
  checksum_sha256: string | null;
  manifest: Record<string, unknown>;
  created_at: string;
}

export interface WorkflowStageState {
  name: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  started_at: string | null;
  completed_at: string | null;
  retries: number;
  error: string | null;
}

export interface WorkflowLogEntry {
  ts: string;
  stage: string;
  level: string;
  message: string;
}

export interface WorkflowRun {
  id: string;
  repository_id: string;
  task_id: string | null;
  triggered_by_id: string;
  status: string;
  current_stage: string | null;
  stages: WorkflowStageState[];
  logs: WorkflowLogEntry[];
  token_usage: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface BenchmarkRun {
  id: string;
  task_id: string;
  run_by_id: string;
  agent_name: string;
  model_name: string;
  passed: boolean;
  duration_seconds: number | null;
  exit_code: number | null;
  failure_category: string | null;
  has_execution_log: boolean;
  metrics: {
    command?: string;
    changed_files?: string[];
    counts?: { passed?: number; failed?: number; skipped?: number };
  };
  created_at: string;
}

export interface BenchmarkLeaderboardEntry {
  agent_name: string;
  model_name: string;
  total_runs: number;
  passed_runs: number;
  pass_rate_percent: number;
  avg_duration_seconds: number | null;
  failure_categories: Record<string, number>;
}

export interface DashboardSummary {
  connected_repositories: number;
  ready_repositories: number;
  failed_repositories: number;
  generated_tasks: number;
  validated_tasks: number;
  failed_tasks: number;
  running_workflows: number;
  recent_repositories: Array<{
    id: string;
    owner_name: string;
    repo_name: string;
    status: string;
    resolved_commit_sha: string | null;
    created_at: string;
  }>;
  recent_workflows: Array<{
    id: string;
    repository_id: string;
    status: string;
    current_stage: string | null;
    created_at: string;
  }>;
  validation_history: Array<{
    id: string;
    task_id: string;
    overall_state: string;
    duration_seconds: number | null;
    created_at: string;
  }>;
}
