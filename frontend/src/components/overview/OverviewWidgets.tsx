import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, Lock, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "../ui";
import { usePageVisible } from "../../lib/live";

export function useTickingClock(intervalMs = 5000): number {
  const visible = usePageVisible();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!visible) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, visible]);

  return nowMs;
}

export function formatRelativeAge(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "unknown";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(parsed).toLocaleDateString();
}

export function useCountUp(target: number): { displayValue: number; delta: number | null } {
  const [displayValue, setDisplayValue] = useState(target);
  const [delta, setDelta] = useState<number | null>(null);
  const initializedRef = useRef(false);
  const lastTargetRef = useRef(target);
  const currentAnimatedRef = useRef(target);

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      lastTargetRef.current = target;
      currentAnimatedRef.current = target;
      setDisplayValue(target);
      return;
    }

    const diffFromPrev = target - lastTargetRef.current;
    if (diffFromPrev !== 0) {
      setDelta(diffFromPrev);
    }
    lastTargetRef.current = target;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      currentAnimatedRef.current = target;
      setDisplayValue(target);
      return;
    }

    const startVal = currentAnimatedRef.current;
    const startTs = performance.now();
    const duration = 220;
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + (target - startVal) * eased);
      currentAnimatedRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [target]);

  return { displayValue, delta };
}

export function RealSparkline({
  points,
  strokeColor = "#E8863A",
}: {
  points: number[];
  strokeColor?: string;
}) {
  if (points.length < 2) {
    return (
      <div className="flex h-7 items-center font-mono text-[11px] text-ink-tertiary">
        Trend awaits ≥2 runs
      </div>
    );
  }

  const width = 112;
  const height = 28;
  const pad = 2;
  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((val, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - minVal) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-28 shrink-0"
      aria-hidden="true"
    >
      <line
        x1={pad}
        y1={height - pad}
        x2={width - pad}
        y2={height - pad}
        stroke="currentColor"
        className="text-border"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(" ")}
      />
    </svg>
  );
}

export function AnimatedMetricCard({
  label,
  value,
  sub,
  icon: Icon,
  history,
  sparkColor,
}: {
  label: string;
  value: number;
  sub: string;
  icon: LucideIcon;
  history: number[];
  sparkColor?: string;
}) {
  const { displayValue, delta } = useCountUp(value);

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13.5px] font-medium text-ink-secondary">{label}</span>
        <Icon className="h-4 w-4 text-ink-tertiary" strokeWidth={1.5} />
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[30px] font-semibold leading-[34px] tabular-nums text-ink-primary">
            {displayValue}
          </span>
          {delta !== null && delta !== 0 ? (
            <Badge tone={delta > 0 ? "success" : "warning"}>
              {delta > 0 ? `+${delta}` : delta}
            </Badge>
          ) : null}
        </div>
        <RealSparkline points={history} strokeColor={sparkColor} />
      </div>

      <div className="mt-2 font-mono text-[12px] tabular-nums text-ink-tertiary">{sub}</div>
    </Card>
  );
}

export interface ChecklistStep {
  id: string;
  title: string;
  description: string;
  route: string;
  cta: string;
  state: "done" | "current" | "locked";
}

export function GuidedChecklist({ steps }: { steps: ChecklistStep[] }) {
  const doneCount = steps.filter((s) => s.state === "done").length;

  return (
    <Card active={doneCount < steps.length} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h2 className="text-[16px] font-semibold text-ink-primary">
            Pipeline Onboarding Checklist
          </h2>
          <p className="mt-0.5 text-[13.5px] text-ink-secondary">
            Computed directly from persisted database records ({doneCount} of {steps.length} complete)
          </p>
        </div>
        <Badge tone={doneCount === steps.length ? "success" : "ember"}>
          {doneCount}/{steps.length} COMPLETE
        </Badge>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-y-0 md:gap-px md:bg-border/60 lg:grid-cols-3">
        {steps.map((step, idx) => {
          const isCurrent = step.state === "current";
          const isDone = step.state === "done";
          return (
            <div
              key={step.id}
              className={`flex flex-col justify-between gap-3 p-4 ${
                isCurrent ? "bg-surface-2/85" : "bg-surface-1/78"
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Step 0{idx + 1}
                  </span>
                  {isDone ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-verified">
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Done
                    </span>
                  ) : isCurrent ? (
                    <span className="font-mono text-[11px] font-semibold text-ember-text">
                      Current
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-tertiary">
                      <Lock className="h-3 w-3" strokeWidth={1.5} />
                      Locked
                    </span>
                  )}
                </div>

                <div className="text-[15px] font-semibold text-ink-primary">{step.title}</div>
                <p className="text-[13.5px] leading-[20px] text-ink-secondary">{step.description}</p>
              </div>

              {isCurrent ? (
                <Link to={step.route} className="pt-1">
                  <Button size="sm" className="w-full justify-between">
                    <span>{step.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </Button>
                </Link>
              ) : isDone ? (
                <Link
                  to={step.route}
                  className="inline-flex items-center gap-1 font-mono text-[11.5px] text-ink-secondary hover:text-ink-primary"
                >
                  <span>Inspect step</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
                </Link>
              ) : (
                <div className="font-mono text-[11px] text-ink-tertiary">
                  Unlocks after previous step
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export interface ActivityEvent {
  id: string;
  category: string;
  label: string;
  detail: string;
  timestamp: string;
  tone: "neutral" | "success" | "warning" | "danger" | "ember" | "info";
  route?: string;
}

export function LiveActivityFeed({
  events,
  nowMs,
}: {
  events: ActivityEvent[];
  nowMs: number;
}) {
  if (events.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-5 w-5" strokeWidth={1.5} />}
        title="No activity events recorded yet"
        description="Real events appear here automatically as repositories clone, analyses finish, tasks generate, validations run, and bundles export."
      />
    );
  }

  return (
    <div className="divide-y divide-border">
      {events.map((item) => (
        <div key={item.id} className="flex items-start justify-between gap-3 py-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={item.tone}>{item.category}</Badge>
              <span className="truncate text-[14.5px] font-medium text-ink-primary">
                {item.label}
              </span>
            </div>
            <p className="truncate font-mono text-[12px] text-ink-secondary">{item.detail}</p>
          </div>
          <div className="shrink-0 text-right font-mono text-[11.5px] tabular-nums text-ink-tertiary">
            <div>{formatRelativeAge(item.timestamp, nowMs)}</div>
            {item.route ? (
              <Link to={item.route} className="text-ember-text hover:underline">
                View
              </Link>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
