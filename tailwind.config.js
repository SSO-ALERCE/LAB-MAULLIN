/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      colors: {
        // Grafito + acento verde azulado petróleo. Sin celeste.
        grafito: { 50: '#f4f6f7', 100: '#e7ebed', 200: '#d0d5d8', 300: '#aab2b7', 400: '#7c868c', 500: '#5c666c', 600: '#465056', 700: '#363e43', 800: '#252b2f', 900: '#171b1e', 950: '#0e1113' },
        acento: { 50: '#ecf7f6', 100: '#cfebe8', 200: '#a0d6d1', 300: '#62b6b0', 400: '#2f908b', 500: '#16746f', 600: '#0f5f5f', 700: '#0d4c4d', 800: '#0c3d3e', 900: '#0a3132' },
      },
    },
  },
  plugins: [],
};
