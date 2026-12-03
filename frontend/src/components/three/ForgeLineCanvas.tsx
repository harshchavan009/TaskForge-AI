import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { useTheme } from "../../lib/theme";
import { ForgeLineFallback } from "./ForgeLineFallback";
import { ForgeLineScene } from "./ForgeLineScene";

export interface ForgeLineCanvasProps {
  activeStageIndex: number;
  maxDpr: number;
}

/**
 * Lazy-loaded live WebGL canvas for "The Forge Line" hero illustration.
 * Enforces DPR clamp (<= 1.75), visibility & IntersectionObserver pausing,
 * adaptive quality degradation, and graceful WebGL context loss fallback.
 */
export default function ForgeLineCanvas({ activeStageIndex, maxDpr }: ForgeLineCanvasProps) {
  const { resolvedTheme } = useTheme();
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
      role="region"
      className="relative h-full w-full overflow-hidden bg-transparent"
      aria-label="Pipeline illustration: Interactive 3D scene of The Forge Line"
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
          variant="hero"
          theme={resolvedTheme}
          onQualityDrop={() => setDpr((prev) => Math.max(1, Number((prev - 0.25).toFixed(2))))}
        />
      </Canvas>
    </div>
  );
}
