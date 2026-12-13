/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gold: {
          50: '#FAF7EE',
          100: '#F5EED9',
          200: '#EBDBB0',
          300: '#DFC58E',
          400: '#D4B06D',
          DEFAULT: '#C5A059',
          500: '#C5A059',
          600: '#B88D4B',
          700: '#936E3A',
          800: '#70532C',
          900: '#4E3A1F',
        },
        obsidian: {
          50: '#F1F4F9',
          100: '#E1E7F0',
          200: '#C3CEE0',
          300: '#95A8C7',
          400: '#5F7CA8',
          500: '#3D5B87',
          600: '#2A4266',
          700: '#1F314D',
          800: '#162338',
          900: '#0F172A',
          950: '#0B111F',
        },
        primary: {
          DEFAULT: '#C5A059',
          hover: '#B88D4B',
          light: '#FAF5EB',
          dark: '#936E3A',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          subtle: '#FAF8F5',
          muted: '#F4EFE6',
          card: '#162032',
        },
        app: {
          bg: '#F8FAFC',
          border: '#E2E8F0',
          borderStrong: '#CBD5E1',
        },
      },
      borderRadius: {
        DEFAULT: '6px',
        sm: '4px',
        md: '8px',
        lg: '12px',
        xl: '16px',
      },
      boxShadow: {
        panel: '0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px -1px rgba(0, 0, 0, 0.05)',
        dropdown: '0 8px 24px -4px rgba(11, 17, 31, 0.12), 0 4px 8px -2px rgba(11, 17, 31, 0.06)',
        dialog: '0 20px 40px -8px rgba(11, 17, 31, 0.25), 0 8px 16px -4px rgba(11, 17, 31, 0.12)',
        gold: '0 4px 20px -2px rgba(197, 160, 89, 0.35)',
      },
    },
  },
  plugins: [],
}
