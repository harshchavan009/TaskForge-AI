import { useMemo } from "react";
import { useTheme } from "./theme";

export interface ForgeChartPalette {
  ember: string;
  brass: string;
  verified: string;
  tungsten: string;
  rust: string;
  sand: string;
  link: string;
  series: [string, string, string, string, string, string];
  gridStroke: string;
  axisStroke: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
}

function readToken(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
  if (!style) return fallback;
  const val = style.getPropertyValue(name).trim();
  return val || fallback;
}

/**
 * Reads the active visualization palette strictly from CSS variables so all
 * Recharts bars, sparklines, status bars, and badges match the chosen palette and theme.
 */
export function useChartPalette(): ForgeChartPalette {
  const { resolvedTheme, palette } = useTheme();

  return useMemo(() => {
    const style =
      typeof document !== "undefined" ? window.getComputedStyle(document.documentElement) : null;

    const c1 = readToken(style, "--chart-1", "var(--accent-ember)");
    const c2 = readToken(style, "--chart-2", "var(--accent-brass)");
    const c3 = readToken(style, "--chart-3", "var(--accent-verified)");
    const c4 = readToken(style, "--chart-4", "var(--accent-tungsten)");
    const c5 = readToken(style, "--chart-5", "var(--chart-rust)");
    const c6 = readToken(style, "--chart-6", "var(--chart-sand)");

    return {
      ember: c1,
      brass: c2,
      verified: c3,
      tungsten: c4,
      rust: c5,
      sand: c6,
      link: readToken(style, "--accent-link", c4),
      series: [c1, c2, c3, c4, c5, c6],
      gridStroke: readToken(style, "--border-hairline", "rgba(170,190,230,0.12)"),
      axisStroke: readToken(style, "--text-secondary", "#A9B5CA"),
      tooltipBg: readToken(style, "--surface-1", "#0D121C"),
      tooltipBorder: readToken(style, "--border-strong", "rgba(170,190,230,0.22)"),
      tooltipText: readToken(style, "--text-primary", "#EAF0FA"),
    };
  }, [resolvedTheme, palette]);
}
