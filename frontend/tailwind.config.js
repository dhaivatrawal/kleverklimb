/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // Disable preflight so Tailwind's reset does NOT override the existing
  // hand-written styles.css used by the rest of the app. The landing page
  // uses Tailwind utilities on top of our own base.
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#6fb738", 2: "#93d64f", ink: "#4d8f28", soft: "#edf7e2" },
        accent: "#3a6bff",
      },
      fontFamily: {
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        "aurora-move": {
          "0%,100%": { transform: "translate3d(0,0,0) scale(1)" },
          "50%": { transform: "translate3d(0,24px,0) scale(1.08)" },
        },
      },
      animation: {
        aurora: "aurora-move 16s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
