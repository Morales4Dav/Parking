/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#0b1633',
        brand: '#ca181a',
        vt: { red: '#ca181a', red2: '#a91315', ink: '#4d4d4d', mute: '#6f6f6f', bg: '#f3f3f3', line: '#e3e3e3', soft: '#fdeeee' },
      },
      fontFamily: { sans: ['Arial', 'Helvetica', 'sans-serif'], title: ['"Titillium Web"', 'Arial', 'sans-serif'] },
    },
  },
  plugins: [],
};
