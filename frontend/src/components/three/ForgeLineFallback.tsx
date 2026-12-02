import { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";

export interface ForgeLineFallbackProps {
  activeStageIndex: number;
  reason?: string;
  transparentVideoBackdrop?: boolean;
}

const STAGE_COORDS = [
  { id: "ingest", label: "01 SNAPSHOT", short: "SHA Pin" },
  { id: "analyze", label: "02 AST GRAPH", short: "Tree-sitter" },
  { id: "synthesize", label: "03 SPEC", short: "Criteria" },
  { id: "implement", label: "04 PATCH", short: "Tests + Diff" },
  { id: "validate", label: "05 SANDBOX", short: "65534:65534" },
  { id: "export", label: "06 SEALED", short: "SHA-256 ZIP" },
];

/**
 * Zero-WebGL fallback for "The Forge Line" hero illustration.
 * Uses the rendered WebP poster if available (Stage 4 artifact), otherwise
 * renders a deterministic vector architectural schematic locked to activeStageIndex.
 */
export function ForgeLineFallback({
  activeStageIndex,
  reason,
  transparentVideoBackdrop = false,
}: ForgeLineFallbackProps) {
  const [posterMissing, setPosterMissing] = useState(false);
  const clampedStage = Math.max(0, Math.min(STAGE_COORDS.length - 1, activeStageIndex));
  const nodeX = 120 + clampedStage * 136;

  return (
    <div
      className={`relative h-full w-full overflow-hidden rounded-[12px] border border-border text-[#ECE6DA] ${
        transparentVideoBackdrop ? "bg-transparent" : "bg-[#0B0D0F]"
      }`}
      aria-label="Pipeline illustration: The Forge Line"
    >
      {!transparentVideoBackdrop && !posterMissing ? (
        <img
          src="/forge-loop-poster.webp"
          alt="TaskForge AI Forge Line six-stage pipeline illustration"
          className="absolute inset-0 h-full w-full object-cover opacity-85"
          onError={() => setPosterMissing(true)}
        />
      ) : null}

      {/* Deterministic vector forge schematic (primary when poster not present, subtle overlay otherwise) */}
      <svg
        viewBox="0 0 920 520"
        className={`relative h-full w-full ${
          transparentVideoBackdrop
            ? "opacity-55 mix-blend-screen"
            : posterMissing
              ? "opacity-100"
              : "opacity-45 mix-blend-screen"
        }`}
        role="img"
        aria-label={`Conceptual illustration highlighting stage ${clampedStage + 1}: ${STAGE_COORDS[clampedStage].label}`}
      >
        <defs>
          <radialGradient id="forge-copper-glow" cx="55%" cy="46%" r="55%">
            <stop offset="0%" stopColor="#E8863A" stopOpacity="0.22" />
            <stop offset="55%" stopColor="#E8863A" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#0B0D0F" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rail-metal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#2A3138" />
            <stop offset="50%" stopColor="#454E58" />
            <stop offset="100%" stopColor="#22282E" />
          </linearGradient>
        </defs>

        <rect width="920" height="520" fill={posterMissing ? "#0B0D0F" : "transparent"} />
        <rect width="920" height="520" fill="url(#forge-copper-glow)" />

        {/* Subtle precision calibration grid */}
        <g stroke="rgba(236,228,214,0.05)" strokeWidth="1">
          {[100, 180, 260, 340, 420].map((y) => (
            <line key={y} x1="40" y1={y} x2="880" y2={y} />
          ))}
          {[120, 256, 392, 528, 664, 800].map((x) => (
            <line key={x} x1={x} y1="68" x2={x} y2="452" />
          ))}
        </g>

        {/* Precision forge track rail */}
        <rect x="76" y="254" width="768" height="12" rx="2" fill="url(#rail-metal)" />
        <line x1="76" y1="254" x2={nodeX} y2="254" stroke="#E8863A" strokeWidth="2.5" />
        <line x1="76" y1="266" x2="844" y2="266" stroke="rgba(236,228,214,0.14)" strokeWidth="1" />

        {/* Six translucent stage chambers */}
        {STAGE_COORDS.map((stage, idx) => {
          const cx = 120 + idx * 136;
          const isActive = idx === clampedStage;
          const isPassed = idx < clampedStage;
          const isSandbox = idx === 4;
          const isExport = idx === 5;
          const stroke = isActive
            ? "#E8863A"
            : isPassed
              ? "#4FB89A"
              : "rgba(236, 228, 214, 0.22)";

          return (
            <g key={stage.id}>
              {/* Chamber frame */}
              <rect
                x={cx - 46}
                y={isSandbox ? 156 : 178}
                width={92}
                height={isSandbox ? 208 : 164}
                rx="8"
                fill={isSandbox ? "rgba(79, 184, 154, 0.05)" : "rgba(18, 22, 26, 0.72)"}
                stroke={stroke}
                strokeWidth={isActive ? 2 : 1}
              />
              {/* Top copper/verified calibration bar */}
              <line
                x1={cx - 32}
                y1={isSandbox ? 166 : 188}
                x2={cx + 32}
                y2={isSandbox ? 166 : 188}
                stroke={stroke}
                strokeWidth="2"
              />

              {/* Sandbox internal test verification indicators */}
              {isSandbox ? (
                <g>
                  {[0, 1, 2, 3].map((dot) => {
                    const activeDot = clampedStage >= 4;
                    return (
                      <circle
                        key={dot}
                        cx={cx - 24 + dot * 16}
                        cy={322}
                        r="4"
                        fill={activeDot ? "#4FB89A" : "#2D353C"}
                      />
                    );
                  })}
                  <text
                    x={cx}
                    y={346}
                    textAnchor="middle"
                    fill="#8FA3B8"
                    fontSize="9"
                    fontFamily="Geist Mono, ui-monospace, monospace"
                  >
                    NET OFF | RO
                  </text>
                </g>
              ) : null}

              {/* Sealed export package cube */}
              {isExport ? (
                <g transform={`translate(${cx - 14}, 296)`}>
                  <rect
                    width="28"
                    height="24"
                    rx="4"
                    fill="rgba(232,134,58,0.16)"
                    stroke={clampedStage === 5 ? "#4FB89A" : "#E8863A"}
                    strokeWidth="1.5"
                  />
                  <line x1="0" y1="8" x2="28" y2="8" stroke="#E8863A" strokeWidth="1" />
                </g>
              ) : null}

              <text
                x={cx}
                y={402}
                textAnchor="middle"
                fill={isActive ? "#ECE6DA" : "#A39E93"}
                fontSize="10"
                fontWeight={isActive ? "600" : "500"}
                fontFamily="Geist Mono, ui-monospace, monospace"
              >
                {stage.label}
              </text>
              <text
                x={cx}
                y={418}
                textAnchor="middle"
                fill="#8B857B"
                fontSize="9.5"
                fontFamily="Geist Mono, ui-monospace, monospace"
              >
                {stage.short}
              </text>
            </g>
          );
        })}

        {/* Luminous commit node icosahedron projection */}
        <g transform={`translate(${nodeX}, 260)`}>
          <circle r="30" fill="rgba(232,134,58,0.16)" />
          <polygon
            points="0,-20 18,-9 18,9 0,20 -18,9 -18,-9"
            fill="#181D22"
            stroke="#E8863A"
            strokeWidth="2"
          />
          <polygon
            points="0,-20 18,-9 0,0 -18,-9"
            fill="rgba(232,134,58,0.28)"
            stroke="rgba(236,228,214,0.45)"
            strokeWidth="1"
          />
          <line x1="0" y1="0" x2="0" y2="20" stroke="rgba(236,228,214,0.35)" strokeWidth="1" />
          <rect x="-36" y="-44" width="72" height="17" rx="4" fill="#12161A" stroke="rgba(236,228,214,0.2)" />
          <text
            x="0"
            y="-32"
            textAnchor="middle"
            fill="#ECE6DA"
            fontSize="9"
            fontFamily="Geist Mono, ui-monospace, monospace"
          >
            sha:4f8a91c
          </text>
        </g>
      </svg>

      {/* Honest architectural illustration badge */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[rgba(236,228,214,0.14)] bg-[#0B0D0F]/85 px-3 py-1.5 backdrop-blur-sm">
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#ECE6DA]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#E8863A]" />
          <span>Illustration: Pipeline Architecture ({STAGE_COORDS[clampedStage].label})</span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#A39E93]">
          <Lock className="h-3 w-3" />
          <span>{reason || "Static Schematic View"}</span>
        </div>
      </div>
    </div>
  );
}
