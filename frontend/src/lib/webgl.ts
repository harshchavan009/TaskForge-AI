import { useEffect, useState } from "react";

export interface WebGLCapability {
  canRender3D: boolean;
  reason: string | null;
  reducedMotion: boolean;
  maxDpr: number;
}

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2");
    if (gl2) return true;
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

function evaluateCapability(): WebGLCapability {
  if (typeof window === "undefined") {
    return {
      canRender3D: false,
      reason: "Server environment",
      reducedMotion: false,
      maxDpr: 1,
    };
  }

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMemory = typeof deviceMemory === "number" && deviceMemory <= 2;
  const hasWebGL = detectWebGLSupport();
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);

  if (reducedMotion) {
    return { canRender3D: false, reason: "Reduced motion enabled", reducedMotion: true, maxDpr };
  }
  if (saveData) {
    return { canRender3D: false, reason: "Save-Data enabled", reducedMotion: false, maxDpr };
  }
  if (lowMemory) {
    return { canRender3D: false, reason: "Low-memory mode", reducedMotion: false, maxDpr };
  }
  if (!hasWebGL) {
    return { canRender3D: false, reason: "WebGL unavailable", reducedMotion: false, maxDpr };
  }

  return { canRender3D: true, reason: null, reducedMotion: false, maxDpr };
}

/**
 * Evaluates WebGL capability and user/device resource constraints without throwing.
 */
export function useWebGLCapability(): WebGLCapability {
  const [capability, setCapability] = useState<WebGLCapability>(() => evaluateCapability());

  useEffect(() => {
    setCapability(evaluateCapability());

    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setCapability(evaluateCapability());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return capability;
}
