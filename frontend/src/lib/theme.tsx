import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type ThemePreference = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";
export type PaletteId =
  | "palette-a"
  | "palette-b"
  | "palette-c"
  | "palette-d"
  | "palette-e"
  | "palette-f";

export interface PaletteOption {
  id: PaletteId;
  label: string;
  description: string;
  darkSwatch: string[];
  lightSwatch: string[];
}

export const PALETTE_OPTIONS: PaletteOption[] = [
  {
    id: "palette-a",
    label: "Palette A: Midnight and Champagne",
    description: "Deep navy-graphite with Champagne & Steel Cyan (Recommended)",
    darkSwatch: ["#070A11", "#131A27", "#E5C27A", "#66C4E6"],
    lightSwatch: ["#F3F2EE", "#FBFAF8", "#12203D", "#8A5C0C"],
  },
  {
    id: "palette-b",
    label: "Palette B: Deep Emerald and Brass",
    description: "Forest-slate dark & sage-pearl light with Emerald & Brass",
    darkSwatch: ["#060D0B", "#111E1A", "#3CCB9B", "#D9B76C"],
    lightSwatch: ["#F1F3EE", "#FAFBF8", "#0B5A44", "#7F5F14"],
  },
  {
    id: "palette-c",
    label: "Palette C: Graphite and Ember",
    description: "Foundry Deep dark & Ivory and Bronze light",
    darkSwatch: ["#0B0D10", "#181D23", "#F08A3C", "#D9B26A"],
    lightSwatch: ["#F2ECE0", "#FAF6EC", "#A8470F", "#735613"],
  },
  {
    id: "palette-d",
    label: "Palette D: Nordic Steel and Cobalt",
    description: "Cool steel slate dark & crisp glacier slate light",
    darkSwatch: ["#090D12", "#161E29", "#58ACFF", "#5CD6D0"],
    lightSwatch: ["#EEF2F6", "#F8FAFC", "#1455A6", "#0F6470"],
  },
  {
    id: "palette-e",
    label: "Palette E: Obsidian and Terracotta",
    description: "Warm espresso obsidian dark & sandstone alabaster light",
    darkSwatch: ["#0D0A0A", "#1D1716", "#F0785B", "#DFB56B"],
    lightSwatch: ["#F4F0ED", "#FAF8F6", "#A62C1E", "#784C0E"],
  },
  {
    id: "palette-f",
    label: "Palette F: Charcoal and Olive Gold",
    description: "Deep sage charcoal dark & warm parchment moss light",
    darkSwatch: ["#0B0C0A", "#1A1D18", "#E0BE63", "#88C98F"],
    lightSwatch: ["#F2F2EC", "#FAF9F5", "#3A5422", "#735208"],
  },
];

const THEME_STORAGE_KEY = "taskforge_theme";
const PALETTE_STORAGE_KEY = "taskforge_palette";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
  cycleTheme: () => void;
  palette: PaletteId;
  setPalette: (next: PaletteId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getInitialTheme(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "dark" || stored === "light" || stored === "system") {
    return stored;
  }
  return "dark";
}

function getInitialPalette(): PaletteId {
  if (typeof window === "undefined") return "palette-a";
  const stored = window.localStorage.getItem(PALETTE_STORAGE_KEY);
  if (
    stored === "palette-a" ||
    stored === "palette-b" ||
    stored === "palette-c" ||
    stored === "palette-d" ||
    stored === "palette-e" ||
    stored === "palette-f"
  ) {
    return stored;
  }
  return "palette-a";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(getInitialTheme);
  const [palette, setPaletteState] = useState<PaletteId>(getInitialPalette);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? "dark" : "light");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: ResolvedTheme = theme === "system" ? systemTheme : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.palette = palette;
    if (resolvedTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [resolvedTheme, palette]);

  const setTheme = (next: ThemePreference) => {
    setThemeState(next);
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  };

  const setPalette = (next: PaletteId) => {
    setPaletteState(next);
    window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
  };

  const cycleTheme = () => {
    const order: ThemePreference[] = ["dark", "light", "system"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, cycleTheme, palette, setPalette }),
    [theme, resolvedTheme, palette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
