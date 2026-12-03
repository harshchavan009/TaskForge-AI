import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, KeyRound, ShieldCheck, Sliders, User as UserIcon, Users } from "lucide-react";
import { apiFetch, humanizeApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useLiveHealth } from "../lib/health";
import { usePreferences } from "../lib/preferences";
import { PALETTE_OPTIONS, useTheme } from "../lib/theme";
import { ThemeToggle } from "../components/layout/ThemeToggle";
import type { User, UserRole } from "../types/api";
import {
  Badge,
  Card,
  CardHeader,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Timestamp,
  useToast,
} from "../components/ui";

export function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { palette, setPalette, resolvedTheme } = useTheme();
  const { ambientEnabled, setAmbientEnabled } = usePreferences();
  const { state: healthState, health, latencyMs } = useLiveHealth(15000);

  const isAdmin = user?.role === "admin";

  const {
    data: adminUsers,
    isLoading: usersLoading,
    isError: usersIsError,
    error: usersError,
    refetch: refetchUsers,
    isFetching: usersFetching,
  } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiFetch<User[]>("/admin/users"),
    enabled: isAdmin,
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      apiFetch<User>(`/admin/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Role updated", `${updated.email} set to ${updated.role}.`);
    },
    onError: (err) => {
      toast.error("Role update failed", humanizeApiError(err, "Unable to update user role"));
    },
  });

  return (
    <div className="space-y-7">
      <PageHeader
        title="Workspace Settings"
        description="Manage account details, appearance, ambient rendering, and read-only runtime telemetry."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Account Profile (from /auth/me) */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Authenticated Profile"
            description="Persisted identity returned by /api/v1/auth/me"
            action={<UserIcon className="h-4 w-4 text-ember-text" strokeWidth={1.5} />}
          />
          {user ? (
            <div className="space-y-4 p-5 text-[14px]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Full Name
                  </div>
                  <div className="mt-1 font-medium text-ink-primary">{user.full_name}</div>
                </div>
                <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Role
                  </div>
                  <div className="mt-1.5">
                    <Badge tone={user.role === "admin" ? "ember" : "info"}>{user.role}</Badge>
                  </div>
                </div>
                <div className="rounded-[8px] border border-border bg-surface-2 p-3.5 sm:col-span-2">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Work Email
                  </div>
                  <div className="mt-1 font-mono text-[13px] text-ink-primary">{user.email}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 font-mono text-[12px] text-ink-tertiary">
                <span>Status: {user.is_active ? "Active" : "Disabled"}</span>
                <Timestamp value={user.created_at} prefix="Joined " />
              </div>
            </div>
          ) : null}
        </Card>

        {/* Appearance & Motion Preferences */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Appearance"
            description="Palette, theme mode, and 3D backdrop preferences saved per browser"
            action={<Sliders className="h-4 w-4 text-ember-text" strokeWidth={1.5} />}
          />
          <div className="space-y-4 p-5">
            <div className="rounded-[8px] border border-border bg-surface-2 p-4">
              <div className="mb-3">
                <div className="text-[14px] font-medium text-ink-primary">Palette</div>
                <p className="mt-0.5 text-[13px] text-ink-secondary">
                  Select a workspace color palette across Dark and Light modes
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Color palette">
                {PALETTE_OPTIONS.map((opt) => {
                  const active = palette === opt.id;
                  const swatches = resolvedTheme === "dark" ? opt.darkSwatch : opt.lightSwatch;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setPalette(opt.id);
                        toast.success("Palette updated", opt.label);
                      }}
                      className={`flex items-center justify-between gap-3 rounded-[8px] border px-3.5 py-2.5 text-left transition-colors ${
                        active
                          ? "border-ember bg-surface-3 shadow-card-active"
                          : "border-border bg-surface-1 hover:border-border-strong hover:bg-surface-2"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-ink-primary">
                          {opt.label}
                        </div>
                        <div className="truncate text-[12px] text-ink-secondary">
                          {opt.description}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1" aria-hidden="true">
                        {swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-4 w-4 rounded-[4px] border border-border-strong"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-border bg-surface-2 p-4">
              <div>
                <div className="text-[14px] font-medium text-ink-primary">Color Theme</div>
                <p className="mt-0.5 text-[13px] text-ink-secondary">
                  Switch between Dark, Light, and System preference
                </p>
              </div>
              <ThemeToggle />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-border bg-surface-2 p-4">
              <div>
                <div className="text-[14px] font-medium text-ink-primary">
                  Ambient 3D Scene Layer
                </div>
                <p className="mt-0.5 text-[13px] text-ink-secondary">
                  Uses theme-matched ambient video; automatically pauses on hidden tabs
                </p>
              </div>
              <Switch
                checked={ambientEnabled}
                onChange={setAmbientEnabled}
                aria-label="Toggle ambient 3D backdrop"
                label={ambientEnabled ? "On" : "Off"}
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Read-only System & Provider Telemetry */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Backend & Sandbox Status"
            description="Live values read directly from /api/v1/health"
            action={<ShieldCheck className="h-4 w-4 text-verified" strokeWidth={1.5} />}
          />
          <div className="grid grid-cols-2 gap-3 p-5 font-mono text-[12.5px]">
            <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
              <div className="text-[11px] uppercase text-ink-tertiary">API State</div>
              <div className="mt-1 font-semibold uppercase text-ink-primary">{healthState}</div>
            </div>
            <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
              <div className="text-[11px] uppercase text-ink-tertiary">Measured RTT</div>
              <div className="mt-1 font-semibold tabular-nums text-ink-primary">
                {latencyMs !== null ? `${latencyMs} ms` : "Pending"}
              </div>
            </div>
            <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
              <div className="text-[11px] uppercase text-ink-tertiary">Environment</div>
              <div className="mt-1 text-ink-primary">
                {health?.environment || "Unknown"}
                {health?.version ? ` v${health.version}` : ""}
              </div>
            </div>
            <div className="rounded-[8px] border border-border bg-surface-2 p-3.5">
              <div className="text-[11px] uppercase text-ink-tertiary">Docker Sandbox</div>
              <div className="mt-1 text-ink-primary">
                {health?.sandbox_isolation || "docker_unavailable"}
              </div>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Server LLM Provider Configuration"
            description="Keys stay strictly in backend environment variables, never in the browser"
            action={<KeyRound className="h-4 w-4 text-ink-tertiary" strokeWidth={1.5} />}
          />
          <div className="space-y-3 p-5 text-[14px]">
            <div className="flex items-start gap-2.5 rounded-[8px] border border-border bg-surface-2 p-4 text-[13px] leading-[20px] text-ink-secondary">
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-ember-text" strokeWidth={1.5} />
              <span>
                API keys are never stored or accepted in the web client. The current OpenAPI contract
                does not expose per-provider readiness (`openai`, `anthropic`, `gemini`) cleanly; see{" "}
                <code className="font-mono text-[12px] text-ink-primary">
                  docs/BACKEND_REQUESTS.md
                </code>
                . Set provider keys in <code className="font-mono text-[12px]">backend/.env</code>{" "}
                or run static mode and Manual Edit workflows.
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Admin-only User Role Controls */}
      {isAdmin ? (
        <Card>
          <CardHeader
            title="Workspace Members (Admin)"
            description="Manage user roles via /api/v1/admin/users"
            action={<Users className="h-4 w-4 text-ember-text" strokeWidth={1.5} />}
          />
          <div className="p-5">
            {usersLoading ? (
              <Skeleton className="h-28 w-full" />
            ) : usersIsError ? (
              <ErrorState
                title="Unable to load workspace members"
                message={humanizeApiError(usersError, "Failed to load users")}
                onRetry={() => refetchUsers()}
                retrying={usersFetching}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13.5px]">
                  <thead className="border-b border-border font-mono text-[12px] uppercase tracking-wider text-ink-tertiary">
                    <tr>
                      <th className="py-2.5 pr-4">User</th>
                      <th className="py-2.5 pr-4">Email</th>
                      <th className="py-2.5 pr-4">Joined</th>
                      <th className="py-2.5">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(adminUsers || []).map((member) => (
                      <tr key={member.id}>
                        <td className="py-3 pr-4 font-medium text-ink-primary">
                          {member.full_name}
                        </td>
                        <td className="py-3 pr-4 font-mono text-[12.5px] text-ink-secondary">
                          {member.email}
                        </td>
                        <td className="py-3 pr-4 font-mono text-[12px] text-ink-tertiary">
                          <Timestamp value={member.created_at} />
                        </td>
                        <td className="w-40 py-2">
                          <Select
                            aria-label={`Role for ${member.email}`}
                            value={member.role}
                            onChange={(nextRole) =>
                              roleMutation.mutate({
                                userId: member.id,
                                role: nextRole as UserRole,
                              })
                            }
                            disabled={member.id === user?.id || roleMutation.isPending}
                            options={[
                              { value: "admin", label: "admin" },
                              { value: "engineer", label: "engineer" },
                              { value: "viewer", label: "viewer" },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
