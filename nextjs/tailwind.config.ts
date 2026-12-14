import type { Config } from "tailwindcss";

const themeColors = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "border",
  "popover",
  "popover-foreground",
  "destructive",
  "input",
  "ring"
];

const config: Config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: Object.fromEntries(
        themeColors.map((color) => [color, `hsl(var(--${color}) / <alpha-value>)`])
      ),
      fontFamily: {
        sans: ["system-ui", '"PingFang SC"', '"Microsoft YaHei"', "sans-serif"],
        heading: ['"Songti SC"', '"Noto Serif CJK SC"', "SimSun", "serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
