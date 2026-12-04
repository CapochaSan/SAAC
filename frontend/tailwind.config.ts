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
        // Warm, calm, high-legibility camp identity
        canvas: {
          light: "#FAF8F5",
          dark: "#141413",
        },
        surface: {
          light: "#FFFFFF",
          subtle: "#F3EFE8",
          dark: "#1D1C1A",
          darkSubtle: "#262421",
        },
        pine: {
          50: "#EEF6F3",
          100: "#D5E9E2",
          200: "#ADD3C6",
          500: "#28755E",
          600: "#1F5E4B",
          700: "#194B3C",
          900: "#0F2F25",
        },
        terracotta: {
          50: "#FDF3EF",
          100: "#FBE3D8",
          500: "#C85A32",
          600: "#AD4925",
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
