import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ShieldCheck } from "lucide-react";
import { ForgeLineFallback } from "./ForgeLineFallback";
import { ForgeLineScene } from "./ForgeLineScene";

export interface ForgeLineCanvasProps {
  activeStageIndex: number;
  maxDpr: number;
}

const STAGE_LABELS = [
  "01 Immutable Snapshot",
  "02 AST Analysis",
  "03 Task Specification",
  "04 Reference Patch",
  "05 Docker Sandbox",
  "06 Verified Export",
];

/**
 * Lazy-loaded live WebGL canvas for "The Forge Line" hero illustration.
 * Enforces DPR clamp (<= 1.75), visibility & IntersectionObserver pausing,
 * adaptive quality degradation, and graceful WebGL context loss fallback.
 */
export default function ForgeLineCanvas({ activeStageIndex, maxDpr }: ForgeLineCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cleanupWebglRef = useRef<(() => void) | null>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    typeof document !== "undefined" ? document.visibilityState !== "hidden" : true,
  );
  const [contextLost, setContextLost] = useState(false);
  const [dpr, setDpr] = useState(() => Math.min(maxDpr, 1.75));

  useEffect(() => {
    return () => {
      cleanupWebglRef.current?.();
      cleanupWebglRef.current = null;
    };
  }, []);

  useEffect(() => {
    setDpr(Math.min(maxDpr, 1.75));
  }, [maxDpr]);

  useEffect(() => {
    const onVisibility = () => {
      setTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (contextLost) {
    return <ForgeLineFallback activeStageIndex={activeStageIndex} reason="WebGL context paused" />;
  }

  const isActive = inView && tabVisible;

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-[12px] border border-border bg-[#0B0D0F]"
      aria-label="Interactive 3D illustration: The Forge Line pipeline"
    >
      <Canvas
        dpr={[1, dpr]}
        frameloop={isActive ? "always" : "never"}
        camera={{ position: [-9.1, 1.65, 7.4], fov: 40, near: 0.1, far: 45 }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          alpha: false,
        }}
        onCreated={({ gl }) => {
          cleanupWebglRef.current?.();
          const dom = gl.domElement;
          const handleLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
          };
          const handleRestored = () => {
            setContextLost(false);
          };
          dom.addEventListener("webglcontextlost", handleLost, false);
          dom.addEventListener("webglcontextrestored", handleRestored, false);
          cleanupWebglRef.current = () => {
            dom.removeEventListener("webglcontextlost", handleLost, false);
            dom.removeEventListener("webglcontextrestored", handleRestored, false);
          };
        }}
      >
        <ForgeLineScene
          activeStageIndex={activeStageIndex}
          isActive={isActive}
          onQualityDrop={() => setDpr((prev) => Math.max(1, Number((prev - 0.25).toFixed(2))))}
        />
      </Canvas>

      {/* Honest illustration caption */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center gap-2 rounded-[8px] border border-[rgba(236,228,214,0.14)] bg-[#0B0D0F]/85 px-3 py-1.5 font-mono text-[11px] text-[#ECE6DA] backdrop-blur-sm sm:left-auto">
        <ShieldCheck className="h-3.5 w-3.5 text-[#E8863A]" />
        <span>Illustration: The Forge Line | {STAGE_LABELS[activeStageIndex]}</span>
      </div>
    </div>
  );
}
