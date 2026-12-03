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
  created_at: string;
  updated_at: string;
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

export interface ValidationRun {
  id: string;
  task_id: string;
  implementation_id: string | null;
  overall_state: "PENDING" | "RUNNING" | "PASSED" | "FAILED" | "BLOCKED" | "INCOMPLETE";
  baseline_results: ValidationStageResult;
  feature_results: ValidationStageResult;
  regression_results: ValidationStageResult;
  mutation_results: {
    ran?: boolean;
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
