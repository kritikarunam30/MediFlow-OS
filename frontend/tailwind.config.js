export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Navy frames the app and teal marks what can be pressed. Use `bright` only on navy.
        navy: { DEFAULT: "#001525", raised: "#002238", line: "#1f4a68", text: "#cde5ff" },
        brand: { DEFAULT: "#00705e", strong: "#005143", soft: "#e2f6f1", bright: "#5df8d8" },
        ink: { DEFAULT: "#0f172a", muted: "#475569" },
        // `strong` outlines fields and buttons, so it needs 3:1 against white.
        line: { DEFAULT: "#e2e8f0", strong: "#7c8ba1" },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Geist", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
