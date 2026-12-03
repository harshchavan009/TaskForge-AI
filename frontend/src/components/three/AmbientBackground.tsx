import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../lib/theme";

export interface AmbientBackgroundProps {
  variant: "hero" | "dashboard";
  enabled?: boolean;
  className?: string;
}

function useMediaPolicy() {
  const [policy, setPolicy] = useState(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isDesktop =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 1024px)").matches;
    const conn =
      typeof navigator !== "undefined"
        ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
        : undefined;
    return {
      reducedMotion,
      isDesktop,
      saveData: Boolean(conn?.saveData),
    };
  });

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktopMq = window.matchMedia("(min-width: 1024px)");
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;

    const update = () => {
      setPolicy({
        reducedMotion: motionMq.matches,
        isDesktop: desktopMq.matches,
        saveData: Boolean(conn?.saveData),
      });
    };

    motionMq.addEventListener("change", update);
    desktopMq.addEventListener("change", update);
    return () => {
      motionMq.removeEventListener("change", update);
      desktopMq.removeEventListener("change", update);
    };
  }, []);

  return policy;
}

/**
 * Looping 3D ambient video layer for Landing Hero and Dashboard backdrop.
 * Enforces muted/playsInline/loop/preload="metadata", pauses cleanly when the tab
 * is hidden, and disables video playback under prefers-reduced-motion or Save-Data.
 */
export function AmbientBackground({
  variant,
  enabled = true,
  className = "",
}: AmbientBackgroundProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { reducedMotion, isDesktop, saveData } = useMediaPolicy();
  const [tabVisible, setTabVisible] = useState(
    typeof document !== "undefined" ? document.visibilityState !== "hidden" : true,
  );

  useEffect(() => {
    const onVisibility = () => {
      setTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const shouldPlay = enabled && !reducedMotion && !saveData && tabVisible;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (shouldPlay) {
      const promise = video.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          // Ignore autoplay promise rejections cleanly in strict browser policies
        });
      }
    } else {
      video.pause();
    }
  }, [shouldPlay]);

  if (!enabled) {
    return null;
  }

  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";
  const posterSrc = isLight ? "/forge-loop-light-poster.webp" : "/forge-loop-poster.webp";
  const themeSuffix = isLight ? "-light" : "";

  // Hero still renders poster under reduced-motion or Save-Data; dashboard renders nothing when disabled
  if (reducedMotion || saveData) {
    if (variant === "dashboard") {
      return null;
    }
    return (
      <img
        src={posterSrc}
        alt=""
        aria-hidden="true"
        className={`pointer-events-none h-full w-full object-cover ${className}`}
      />
    );
  }

  const baseName = variant === "hero" ? "forge-loop" : "forge-ambient";
  const resTag = isDesktop ? "1080p" : "720p";

  return (
    <video
      key={`${baseName}${themeSuffix}-${resTag}`}
      ref={videoRef}
      poster={posterSrc}
      autoPlay
      muted
      playsInline
      loop
      preload="metadata"
      aria-hidden="true"
      className={`pointer-events-none h-full w-full object-cover ${className}`}
    >
      <source src={`/media/${baseName}${themeSuffix}-${resTag}.webm`} type="video/webm" />
      <source src={`/media/${baseName}${themeSuffix}-${resTag}.mp4`} type="video/mp4" />
    </video>
  );
}
