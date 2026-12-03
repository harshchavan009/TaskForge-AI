import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

const AMBIENT_STORAGE_KEY = "taskforge_ambient_bg";
const SIDEBAR_STORAGE_KEY = "taskforge_sidebar_collapsed";
const REPO_CONTEXT_STORAGE_KEY = "taskforge_active_repo_id";

interface PreferencesContextValue {
  ambientEnabled: boolean;
  setAmbientEnabled: (next: boolean) => void;
  toggleAmbient: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (next: boolean) => void;
  toggleSidebarCollapsed: () => void;
  activeRepoId: string;
  setActiveRepoId: (repoId: string) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function detectDefaultAmbient(): boolean {
  if (typeof window === "undefined") return false;
  const stored = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
  if (stored === "on") return true;
  if (stored === "off") return false;

  const isMobile = window.innerWidth < 768;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);
  const lowCores = typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMemory = typeof mem === "number" && mem <= 4;

  return !(isMobile || reducedMotion || saveData || lowCores || lowMemory);
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [ambientEnabled, setAmbientState] = useState<boolean>(detectDefaultAmbient);
  const [sidebarCollapsed, setSidebarState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  });
  const [activeRepoId, setActiveRepoState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(REPO_CONTEXT_STORAGE_KEY) || "";
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setAmbientState(false);
      }
    };
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const setAmbientEnabled = (next: boolean) => {
    setAmbientState(next);
    window.localStorage.setItem(AMBIENT_STORAGE_KEY, next ? "on" : "off");
  };

  const toggleAmbient = () => setAmbientEnabled(!ambientEnabled);

  const setSidebarCollapsed = (next: boolean) => {
    setSidebarState(next);
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
  };

  const toggleSidebarCollapsed = () => setSidebarCollapsed(!sidebarCollapsed);

  const setActiveRepoId = (repoId: string) => {
    setActiveRepoState(repoId);
    if (repoId) {
      window.localStorage.setItem(REPO_CONTEXT_STORAGE_KEY, repoId);
    } else {
      window.localStorage.removeItem(REPO_CONTEXT_STORAGE_KEY);
    }
  };

  const value = useMemo(
    () => ({
      ambientEnabled,
      setAmbientEnabled,
      toggleAmbient,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      activeRepoId,
      setActiveRepoId,
    }),
    [ambientEnabled, sidebarCollapsed, activeRepoId]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return ctx;
}
