import { useTheme } from "./theme";

export interface ForgeChartPalette {
  ember: string;
  verified: string;
  tungsten: string;
  gridStroke: string;
  axisStroke: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
}

/**
 * Returns theme-aware Recharts colors matching Foundry (dark) and Stone and Ink (light)
 * with zero white backgrounds.
 */
export function useChartPalette(): ForgeChartPalette {
  const { resolvedTheme } = useTheme();
  if (resolvedTheme === "light") {
    return {
      ember: "#B05212",
      verified: "#1B6E59",
      tungsten: "#3D5066",
      gridStroke: "rgba(30, 26, 20, 0.12)",
      axisStroke: "#5A554B",
      tooltipBg: "#F6F3EC",
      tooltipBorder: "rgba(30, 26, 20, 0.24)",
      tooltipText: "#1C1A16",
    };
  }
  return {
    ember: "#E8863A",
    verified: "#4FB89A",
    tungsten: "#8FA3B8",
    gridStroke: "rgba(236, 228, 214, 0.08)",
    axisStroke: "#A39E93",
    tooltipBg: "#181D22",
    tooltipBorder: "rgba(236, 228, 214, 0.16)",
    tooltipText: "#ECE6DA",
  };
}
