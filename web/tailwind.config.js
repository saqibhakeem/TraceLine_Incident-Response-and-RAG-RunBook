const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        surface: token("surface"),
        sunken: token("sunken"),
        line: { DEFAULT: token("line"), strong: token("line-strong") },
        ink: { DEFAULT: token("ink"), soft: token("ink-soft"), faint: token("ink-faint") },
        action: { DEFAULT: token("action"), hover: token("action-hover"), ink: token("action-ink") },
        link: { DEFAULT: token("link"), soft: token("link-soft"), line: token("link-line") },
        term: { DEFAULT: token("term"), line: token("term-line"), ink: token("term-ink"), faint: token("term-faint") },
        bad: { DEFAULT: token("bad"), soft: token("bad-soft"), line: token("bad-line"), solid: token("bad-solid") },
        warn: { DEFAULT: token("warn"), soft: token("warn-soft"), line: token("warn-line"), solid: token("warn-solid") },
        good: { DEFAULT: token("good"), soft: token("good-soft"), line: token("good-line"), solid: token("good-solid") },
      },
      fontFamily: {
        sans: ["'Inter Variable'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["'JetBrains Mono Variable'", "ui-monospace", "monospace"],
      },
      fontSize: { "2xs": ["0.75rem", "1rem"] },
    },
  },
  plugins: [],
};
