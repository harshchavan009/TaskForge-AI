/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist"', "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        mono: ['"Geist Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      fontSize: {
        display: ["4rem", { lineHeight: "4.25rem", letterSpacing: "-0.02em", fontWeight: "600" }],
        h1: ["2.5rem", { lineHeight: "2.75rem", letterSpacing: "-0.02em", fontWeight: "600" }],
        h2: ["1.75rem", { lineHeight: "2.125rem", letterSpacing: "-0.02em", fontWeight: "600" }],
        h3: ["1.25rem", { lineHeight: "1.75rem", letterSpacing: "-0.015em", fontWeight: "600" }],
        body: ["0.9375rem", { lineHeight: "1.5rem" }],
        small: ["0.8125rem", { lineHeight: "1.25rem" }],
        mono: ["0.78125rem", { lineHeight: "1.25rem" }],
      },
      colors: {
        canvas: "rgb(var(--bg-base-rgb) / <alpha-value>)",
        surface: {
          1: "rgb(var(--surface-1-rgb) / <alpha-value>)",
          2: "rgb(var(--surface-2-rgb) / <alpha-value>)",
          3: "rgb(var(--surface-3-rgb) / <alpha-value>)",
          DEFAULT: "rgb(var(--surface-1-rgb) / <alpha-value>)",
        },
        elevated: "rgb(var(--surface-2-rgb) / <alpha-value>)",
        border: {
          DEFAULT: "var(--border-hairline)",
          strong: "var(--border-strong)",
        },
        ink: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
        },
        ember: {
          DEFAULT: "var(--accent-ember)",
          hover: "var(--accent-ember-hover)",
          pressed: "var(--accent-ember-pressed)",
          text: "var(--accent-ember-text)",
          fg: "var(--accent-ember-fg)",
          soft: "var(--accent-ember-soft)",
        },
        verified: {
          DEFAULT: "var(--accent-verified)",
          soft: "var(--accent-verified-soft)",
        },
        tungsten: {
          DEFAULT: "var(--accent-tungsten)",
          soft: "var(--accent-tungsten-soft)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          soft: "var(--danger-soft)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          soft: "var(--warning-soft)",
        },
        accent: "var(--accent-ember)",
      },
      borderRadius: {
        control: "8px",
        card: "8px",
        panel: "12px",
      },
      opacity: {
        72: "0.72",
        74: "0.74",
        76: "0.76",
        78: "0.78",
      },
      boxShadow: {
        card: "inset 0 1px 0 0 var(--highlight-top)",
        "card-active":
          "inset 0 1px 0 0 var(--highlight-top), 0 0 0 1px rgba(232, 134, 58, 0.22), 0 12px 32px -12px rgba(232, 134, 58, 0.16)",
      },
      transitionTimingFunction: {
        forge: "var(--ease-forge)",
      },
    },
  },
  plugins: [],
};
