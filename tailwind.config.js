const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      // Semantic colours. Light/dark values live in src/index.css.
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        subtle: token('subtle'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: token('ink'),
        muted: token('muted'),
        accent: {
          DEFAULT: token('accent'),
          hover: token('accent-hover'),
          ink: token('accent-ink'),
        },
        success: { DEFAULT: token('success'), solid: token('success-solid') },
        warning: token('warning'),
        danger: { DEFAULT: token('danger'), solid: token('danger-solid') },
      },
      fontFamily: {
        // Figtree has no taka sign; the subset in src/assets/fonts supplies it.
        sans: ['"Figtree Variable"', '"Taka Sign"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        overlay: '0 16px 40px -12px rgb(0 0 0 / 0.35)',
      },
    },
  },
  plugins: [],
};
