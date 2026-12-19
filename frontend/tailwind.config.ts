/** @type {import('tailwindcss').Config} */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#101312',
        surface: '#191F1C',
        'surface-elevated': '#212824',
        felt: '#174B36',
        'felt-dark': '#103526',
        'felt-border': '#253D32',
        card: '#F7F7F2',
        ink: '#F5F5F0',
        muted: '#9BA69F',
        gold: '#C5A55A',
        'gold-dim': '#8E7842',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
