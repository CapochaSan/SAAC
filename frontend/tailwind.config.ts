import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        canvas: {
          light: "var(--bg)",
          dark: "var(--bg)",
        },
        surface: {
          light: "var(--surface)",
          subtle: "var(--surface-subtle)",
          dark: "var(--surface)",
          darkSubtle: "var(--surface-subtle)",
        },
        pine: {
          50: "var(--pine-50)",
          100: "var(--pine-100)",
          200: "var(--pine-200)",
          500: "var(--pine-500)",
          600: "var(--pine-600)",
          700: "var(--pine-700)",
          900: "var(--pine-900)",
        },
        terracotta: {
          50: "var(--terracotta-50)",
          100: "var(--terracotta-100)",
          500: "var(--accent)",
          600: "var(--accent-hover)",
        },
      },
      borderRadius: {
        "2xl": "1.125rem",
        "3xl": "1.5rem",
      },
      spacing: {
        "safe-top": "env(safe-area-inset-top)",
        "safe-bottom": "env(safe-area-inset-bottom)",
        "safe-left": "env(safe-area-inset-left)",
        "safe-right": "env(safe-area-inset-right)",
      },
    },
  },
  plugins: [],
} satisfies Config;
