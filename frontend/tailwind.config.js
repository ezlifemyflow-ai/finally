/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Core terminal surfaces -- deliberately not pure black (PLAN.md S2).
        base: {
          950: "#0a0c10", // outer page background
          900: "#0d1117", // primary background
          800: "#131722", // panel background
          700: "#1a1f2c", // raised panel / card
          600: "#232937", // hover / active surface
        },
        border: {
          DEFAULT: "#262c3b",
          strong: "#333a4d",
        },
        ink: {
          DEFAULT: "#e6e8ee", // primary text
          dim: "#8b93a7", // secondary text
          faint: "#5b6377", // tertiary / disabled text
        },
        accent: {
          yellow: "#ecad0a",
          blue: "#209dd7",
          purple: "#753991",
        },
        signal: {
          up: "#3fb950",
          "up-dim": "#1c3a26",
          down: "#f85149",
          "down-dim": "#3a1e1d",
          flat: "#8b93a7",
        },
      },
      fontFamily: {
        // System stacks only -- no external font fetch at build/runtime,
        // consistent with the project's zero-external-dependency posture
        // for a container that must run fully offline.
        sans: [
          "Inter",
          "ui-sans-serif",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Cascadia Code",
          "JetBrains Mono",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
      keyframes: {
        "flash-up": {
          "0%": { backgroundColor: "rgba(63, 185, 80, 0.35)" },
          "100%": { backgroundColor: "rgba(63, 185, 80, 0)" },
        },
        "flash-down": {
          "0%": { backgroundColor: "rgba(248, 81, 73, 0.35)" },
          "100%": { backgroundColor: "rgba(248, 81, 73, 0)" },
        },
        marquee: {
          "0%": { transform: "translateX(0%)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "pulse-dot": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.4" },
        },
      },
      animation: {
        "flash-up": "flash-up 650ms ease-out",
        "flash-down": "flash-down 650ms ease-out",
        marquee: "marquee 40s linear infinite",
        "pulse-dot": "pulse-dot 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
