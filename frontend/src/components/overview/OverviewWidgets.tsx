import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Lock,
  type LucideIcon,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Timestamp } from "../ui";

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

    if (target === lastTargetRef.current) return;
    const diff = target - lastTargetRef.current;
    lastTargetRef.current = target;
    setDelta(diff);

    const startVal = currentAnimatedRef.current;
    const startTs = performance.now();
    const duration = 450;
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

/**
 * Renders an inline SVG sparkline strictly when at least 2 real data points exist.
 * Returns null when <2 points so KPI tiles never display filler text.
 */
export function RealSparkline({
  points,
  strokeColor,
}: {
  points: number[];
  strokeColor: string;
}) {
  if (points.length < 2) {
    return null;
  }

  const width = 96;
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
    <svg viewBox={`0 0 ${width} ${height}`} className="h-7 w-24 shrink-0" aria-hidden="true">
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

export function KpiMetricCell({
  label,
  value,
  secondaryLine,
  icon: Icon,
  history,
  sparkColor,
}: {
  label: string;
  value: number | string;
  secondaryLine: string;
  icon: LucideIcon;
  history: number[];
  sparkColor: string;
}) {
  const numeric = typeof value === "number";
  const { displayValue, delta } = useCountUp(numeric ? value : 0);

  return (
    <div className="flex flex-col justify-between gap-3 px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink-secondary">{label}</span>
        <Icon className="h-4 w-4 text-ink-tertiary" strokeWidth={1.5} />
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <span
            className={`truncate font-mono font-semibold tabular-nums text-ink-primary ${
              numeric || String(value).length <= 8
                ? "text-[28px] leading-[34px]"
                : "text-[18px] leading-[26px]"
            }`}
            title={typeof value === "string" ? value : undefined}
          >
            {numeric ? displayValue : value}
          </span>
          {numeric && delta !== null && delta !== 0 ? (
            <Badge tone={delta > 0 ? "success" : "warning"}>
              {delta > 0 ? `+${delta}` : delta}
            </Badge>
          ) : null}
        </div>
        <RealSparkline points={history} strokeColor={sparkColor} />
      </div>

      <div className="font-mono text-[12px] tabular-nums text-ink-tertiary">{secondaryLine}</div>
    </div>
  );
}

export interface ChecklistStep {
  id: string;
  shortTitle: string;
  title: string;
  description: string;
  route: string;
  cta: string;
  state: "done" | "current" | "locked";
}

export function PipelineStepper({
  steps,
  ctaVariant = "primary",
}: {
  steps: ChecklistStep[];
  ctaVariant?: "primary" | "secondary";
}) {
  const doneCount = steps.filter((s) => s.state === "done").length;
  const allComplete = doneCount === steps.length;
  const [expandedWhenDone, setExpandedWhenDone] = useState(false);

  const currentStep =
    steps.find((s) => s.state === "current") || steps[steps.length - 1];

  if (allComplete && !expandedWhenDone) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-4 w-4 text-verified" strokeWidth={1.75} />
          <span className="text-[14px] font-medium text-ink-primary">
            End-to-end pipeline verified
          </span>
          <Badge tone="success">6 / 6 stages ready</Badge>
        </div>
        <button
          type="button"
          onClick={() => setExpandedWhenDone(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-border-strong bg-surface-2 px-3 font-mono text-[12px] text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
        >
          <span>Inspect steps</span>
          <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </Card>
    );
  }

  return (
    <Card active={!allComplete} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[16px] font-semibold text-ink-primary">Pipeline Progress</h2>
          <Badge tone={allComplete ? "success" : "ember"}>
            {doneCount}/{steps.length} complete
          </Badge>
        </div>
        {allComplete ? (
          <button
            type="button"
            onClick={() => setExpandedWhenDone(false)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-border-strong bg-surface-2 px-3 font-mono text-[12px] text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
          >
            <span>Collapse</span>
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        ) : null}
      </div>

      {/* Horizontal 6-step pipeline stepper */}
      <div className="grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
        {steps.map((step, idx) => {
          const isDone = step.state === "done";
          const isCurrent = step.state === "current";
          return (
            <Link
              key={step.id}
              to={step.route}
              className={`group flex flex-col justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-surface-2/85 ${
                isCurrent ? "bg-surface-2/80" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] tabular-nums text-ink-tertiary">
                  0{idx + 1}
                </span>
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-verified" strokeWidth={1.75} />
                ) : isCurrent ? (
                  <span className="h-2 w-2 rounded-[2px] bg-ember" aria-hidden="true" />
                ) : (
                  <Lock className="h-3 w-3 text-ink-tertiary" strokeWidth={1.5} />
                )}
              </div>
              <div className="text-[13.5px] font-semibold text-ink-primary group-hover:text-ember-text">
                {step.shortTitle}
              </div>
              <div className="font-mono text-[11px] text-ink-tertiary">
                {isDone ? "Completed" : isCurrent ? "Next step" : "Waiting"}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Focused single action bar for the active stage */}
      {!allComplete && currentStep ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-surface-2/55 px-5 py-3.5">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-ink-primary">{currentStep.title}</div>
            <p className="mt-0.5 text-[13px] text-ink-secondary">{currentStep.description}</p>
          </div>
          <Link to={currentStep.route} className="shrink-0">
            <Button size="sm" variant={ctaVariant}>
              <span>{currentStep.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
      ) : null}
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

interface ActivityGroup {
  key: string;
  items: ActivityEvent[];
}

function groupConsecutiveEvents(events: ActivityEvent[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const item of events) {
    const prev = groups[groups.length - 1];
    const head = prev?.items[0];
    const sameGroup =
      head &&
      head.category === item.category &&
      head.label === item.label &&
      head.detail === item.detail;
    if (sameGroup && prev) {
      prev.items.push(item);
    } else {
      groups.push({ key: item.id, items: [item] });
    }
  }
  return groups;
}

export function LiveActivityFeed({
  events,
  nowMs,
}: {
  events: ActivityEvent[];
  nowMs: number;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-5 w-5" strokeWidth={1.5} />}
        title="No activity events recorded yet"
        description="Events appear here as repositories clone, analyses complete, tasks generate, validations run, and bundles export."
      />
    );
  }

  const groups = groupConsecutiveEvents(events);

  return (
    <ol className="relative space-y-0 pl-5">
      <div
        className="absolute bottom-3 left-[7px] top-3 w-px bg-border-strong"
        aria-hidden="true"
      />
      {groups.map((group) => {
        const item = group.items[0];
        const isGroup = group.items.length > 1;
        const isOpen = Boolean(expandedGroups[group.key]);
        const dotColor =
          item.tone === "success"
            ? "bg-verified"
            : item.tone === "danger"
              ? "bg-danger"
              : item.tone === "warning"
                ? "bg-warning"
                : item.tone === "ember"
                  ? "bg-ember"
                  : "bg-tungsten";

        return (
          <li key={group.key} className="relative py-3 first:pt-1 last:pb-1">
            <span
              className={`absolute -left-5 top-[18px] h-2.5 w-2.5 rounded-[3px] ring-4 ring-surface-1 ${dotColor}`}
              aria-hidden="true"
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.tone}>{item.category}</Badge>
                  <span className="truncate text-[14px] font-medium text-ink-primary">
                    {item.label}
                  </span>
                  {isGroup ? (
                    <Badge tone="neutral">{group.items.length} similar events</Badge>
                  ) : null}
                </div>
                <p className="truncate font-mono text-[12px] text-ink-secondary">{item.detail}</p>
                {isGroup ? (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="inline-flex items-center gap-1 pt-0.5 font-mono text-[11.5px] text-ember-text hover:underline"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.5} />
                    ) : (
                      <ChevronRight className="h-3 w-3" strokeWidth={1.5} />
                    )}
                    <span>
                      {isOpen
                        ? "Collapse grouped events"
                        : `${group.items.length} similar events, view history`}
                    </span>
                  </button>
                ) : null}
                {isGroup && isOpen ? (
                  <ul className="mt-2 space-y-1.5 border-l border-border pl-3">
                    {group.items.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex items-center justify-between gap-3 font-mono text-[11.5px] text-ink-secondary"
                      >
                        <Timestamp value={sub.timestamp} mode="both" nowMs={nowMs} />
                        {sub.route ? (
                          <Link to={sub.route} className="text-ember-text hover:underline">
                            View
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="shrink-0 text-right font-mono text-[11.5px] tabular-nums text-ink-tertiary">
                <div>
                  <Timestamp value={item.timestamp} mode="relative" prefix={isGroup ? "latest " : ""} nowMs={nowMs} />
                </div>
                {item.route ? (
                  <Link to={item.route} className="text-ember-text hover:underline">
                    View
                  </Link>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
