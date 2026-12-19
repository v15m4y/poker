/** @type {import('tailwindcss').Config} */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#09110E',
        surface: '#111D18',
        'surface-elevated': '#192922',
        felt: '#0E6B47',
        'felt-dark': '#073B27',
        'felt-border': '#1E5B42',
        card: '#FCFBF7',
        ink: '#F6F7F2',
        muted: '#A3B5AC',
        gold: '#F0B94D',
        'gold-dim': '#C98A1C',
        emerald: {
          400: '#34D399',
          500: '#10B981',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        gold: '0 8px 28px -6px rgba(240, 185, 77, 0.35)',
        emerald: '0 10px 32px -8px rgba(16, 185, 129, 0.25)',
      },
    },
  },
  plugins: [],
};
