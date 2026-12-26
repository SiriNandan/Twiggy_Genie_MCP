import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        leaf: "rgb(var(--rgb-leaf) / <alpha-value>)",
        header: "rgb(var(--rgb-header) / <alpha-value>)",
        "on-leaf": "rgb(var(--rgb-on-leaf) / <alpha-value>)",
        surface: "rgb(var(--rgb-surface) / <alpha-value>)",
        steel: "rgb(var(--rgb-steel) / <alpha-value>)",
        marigold: "rgb(var(--rgb-marigold) / <alpha-value>)",
        chilli: "rgb(var(--rgb-chilli) / <alpha-value>)",
        ink: "rgb(var(--rgb-ink) / <alpha-value>)",
        // Mapped legacy tokens
        cream: "rgb(var(--rgb-cream) / <alpha-value>)",
        semolina: "rgb(var(--rgb-semolina) / <alpha-value>)",
        turmeric: "rgb(var(--rgb-turmeric) / <alpha-value>)",
        curry: "rgb(var(--rgb-curry) / <alpha-value>)",
      },
      fontFamily: {
        display: [
          "var(--font-display)",
          "Bricolage Grotesque",
          "system-ui",
          "sans-serif",
        ],
        sans: [
          "var(--font-sans)",
          "Figtree",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
      },
      keyframes: {
        "tiffin-tier-in": {
          "0%": { opacity: "0", transform: "translateY(-8px) scale(0.985)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
      },
      animation: {
        "tiffin-tier-in": "tiffin-tier-in 190ms cubic-bezier(0.2, 0.8, 0.2, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
