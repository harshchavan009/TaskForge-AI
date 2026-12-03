import { useTheme } from "./theme";

export interface ForgeChartPalette {
  ember: string;
  brass: string;
  verified: string;
  tungsten: string;
  rust: string;
  sand: string;
  gridStroke: string;
  axisStroke: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
}

/**
 * Color-blind-safe V3 data visualization palette aligned with Foundry Deep (dark)
 * and Ivory and Bronze (light). Zero white backgrounds.
 */
export function useChartPalette(): ForgeChartPalette {
  const { resolvedTheme } = useTheme();
  if (resolvedTheme === "light") {
    return {
      ember: "#A8470F",
      brass: "#735613",
      verified: "#1D6B50",
      tungsten: "#2E5062",
      rust: "#963E26",
      sand: "#9C8359",
      gridStroke: "rgba(58, 42, 22, 0.14)",
      axisStroke: "#4F4638",
      tooltipBg: "#FAF6EC",
      tooltipBorder: "rgba(58, 42, 22, 0.26)",
      tooltipText: "#1B1610",
    };
  }
  return {
    ember: "#F08A3C",
    brass: "#D9B26A",
    verified: "#5CC7A5",
    tungsten: "#9FB4C7",
    rust: "#C86D51",
    sand: "#D8C7A8",
    gridStroke: "rgba(240, 226, 200, 0.09)",
    axisStroke: "#B3AA99",
    tooltipBg: "#181D23",
    tooltipBorder: "rgba(240, 226, 200, 0.18)",
    tooltipText: "#F1E9DA",
  };
}
