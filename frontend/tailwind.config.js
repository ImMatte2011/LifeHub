const scale = (prefix, steps) => Object.fromEntries(steps.map((step) => [step, `rgb(var(--${prefix}-${step}) / <alpha-value>)`]))

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        zinc: scale('z', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        indigo: scale('i', [200, 300, 400, 500, 600, 700, 800, 950]),
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
}
