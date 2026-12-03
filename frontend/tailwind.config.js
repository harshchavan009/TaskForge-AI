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
        display: ["3.5rem", { lineHeight: "3.85rem", letterSpacing: "-0.02em", fontWeight: "600" }],
        h1: ["1.75rem", { lineHeight: "2.125rem", letterSpacing: "-0.02em", fontWeight: "600" }],
        h2: ["1.125rem", { lineHeight: "1.625rem", letterSpacing: "-0.015em", fontWeight: "600" }],
        h3: ["1rem", { lineHeight: "1.5rem", letterSpacing: "-0.01em", fontWeight: "600" }],
        body: ["0.9375rem", { lineHeight: "1.5rem" }],
        small: ["0.8125rem", { lineHeight: "1.25rem" }],
        mono: ["0.8125rem", { lineHeight: "1.25rem" }],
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
        btn: {
          DEFAULT: "var(--btn-primary-bg)",
          hover: "var(--btn-primary-hover)",
          pressed: "var(--btn-primary-pressed)",
          fg: "var(--btn-primary-fg)",
          ring: "var(--btn-primary-border)",
        },
        brass: {
          DEFAULT: "var(--accent-brass)",
          soft: "var(--accent-brass-soft)",
        },
        verified: {
          DEFAULT: "var(--accent-verified)",
          soft: "var(--accent-verified-soft)",
        },
        tungsten: {
          DEFAULT: "var(--accent-tungsten)",
          soft: "var(--accent-tungsten-soft)",
        },
        link: "var(--accent-link)",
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
        82: "0.82",
        86: "0.86",
      },
      boxShadow: {
        card: "inset 0 1px 0 0 var(--highlight-top), var(--shadow-panel)",
        "card-active": "inset 0 1px 0 0 var(--highlight-top), var(--shadow-active)",
        "btn-primary": "var(--btn-primary-shadow)",
      },
      transitionTimingFunction: {
        forge: "var(--ease-forge)",
      },
    },
  },
  plugins: [],
};
