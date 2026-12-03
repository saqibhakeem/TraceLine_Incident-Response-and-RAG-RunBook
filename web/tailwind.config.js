/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F8FAFC",
        surface: "#FFFFFF",
        mutedSurface: "#F1F5F9",
        borderSubtle: "#E2E8F0",
        ink: {
          primary: "#0F172A",
          secondary: "#475569",
          muted: "#64748B",
        },
        obsidian: {
          DEFAULT: "#18181B",
          hover: "#27272A",
        },
        accent: {
          blue: "#2563EB",
        },
      },
      boxShadow: {
        xs: "0 1px 2px rgba(15, 23, 42, 0.04)",
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
    },
  },
  plugins: [],
}
