import { useEffect, useState } from "react";

export interface WebGLCapability {
  canRender3D: boolean;
  reason: string | null;
  reducedMotion: boolean;
  isMobile: boolean;
  saveData: boolean;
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
      isMobile: false,
      saveData: false,
      maxDpr: 1,
    };
  }

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isMobile =
    typeof window.matchMedia === "function" &&
    (window.matchMedia("(max-width: 767px)").matches ||
      window.matchMedia("(pointer: coarse)").matches);
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cpuCores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 8;
  const lowPower =
    (typeof deviceMemory === "number" && deviceMemory <= 2) || cpuCores <= 2;
  const hasWebGL = detectWebGLSupport();
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);

  if (reducedMotion) {
    return {
      canRender3D: false,
      reason: "Reduced motion enabled",
      reducedMotion: true,
      isMobile,
      saveData,
      maxDpr,
    };
  }
  if (saveData) {
    return {
      canRender3D: false,
      reason: "Save-Data enabled",
      reducedMotion: false,
      isMobile,
      saveData: true,
      maxDpr,
    };
  }
  if (isMobile) {
    return {
      canRender3D: false,
      reason: "Mobile viewport fallback video",
      reducedMotion: false,
      isMobile: true,
      saveData,
      maxDpr,
    };
  }
  if (lowPower) {
    return {
      canRender3D: false,
      reason: "Low-power device fallback video",
      reducedMotion: false,
      isMobile,
      saveData,
      maxDpr,
    };
  }
  if (!hasWebGL) {
    return {
      canRender3D: false,
      reason: "WebGL unavailable",
      reducedMotion: false,
      isMobile,
      saveData,
      maxDpr,
    };
  }

  return {
    canRender3D: true,
    reason: null,
    reducedMotion: false,
    isMobile: false,
    saveData: false,
    maxDpr,
  };
}

/**
 * Evaluates WebGL capability and user/device constraints without throwing.
 * Automatically switches to looping video on mobile, low-power, Save-Data,
 * reduced-motion (frozen poster), or missing WebGL.
 */
export function useWebGLCapability(): WebGLCapability {
  const [capability, setCapability] = useState<WebGLCapability>(() => evaluateCapability());

  useEffect(() => {
    setCapability(evaluateCapability());

    if (typeof window.matchMedia !== "function") return;
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobileMq = window.matchMedia("(max-width: 767px)");
    const pointerMq = window.matchMedia("(pointer: coarse)");
    const onChange = () => setCapability(evaluateCapability());
    motionMq.addEventListener("change", onChange);
    mobileMq.addEventListener("change", onChange);
    pointerMq.addEventListener("change", onChange);
    return () => {
      motionMq.removeEventListener("change", onChange);
      mobileMq.removeEventListener("change", onChange);
      pointerMq.removeEventListener("change", onChange);
    };
  }, []);

  return capability;
}
