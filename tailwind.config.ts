import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#171717",
        paper: "#faf8f3",
        line: "#ded8cc",
        green: "#0f766e",
        red: "#b42318",
      },
    },
  },
  plugins: [],
};

export default config;
