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
        background: '#F8FAFC',
        surface: '#FFFFFF',
        sidebar: '#FFFFFF',
        border: '#E8ECF2',
        primary: {
          DEFAULT: '#C5A059',
          hover: '#B88D4B',
          light: '#FAF5EB',
          dark: '#936E3A',
        },
        corporate: {
          DEFAULT: '#0B111F',
          navy: '#0F172A',
          card: '#162032',
          border: '#24334C',
        },
        text: {
          primary: '#0F172A',
          secondary: '#64748B',
          muted: '#94A3B8',
        },
        status: {
          success: '#10B981',
          successBg: '#ECFDF5',
          warning: '#F59E0B',
          warningBg: '#FFFBEB',
          danger: '#EF4444',
          dangerBg: '#FEF2F2',
          info: '#3B82F6',
          infoBg: '#EFF6FF',
          neutral: '#64748B',
          neutralBg: '#F1F5F9',
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        'subtle': '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.03)',
        'card': '0 4px 12px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.02)',
        'dropdown': '0 10px 25px -5px rgba(11, 17, 31, 0.12), 0 8px 10px -6px rgba(11, 17, 31, 0.06)',
        'gold': '0 4px 20px -2px rgba(197, 160, 89, 0.35)',
      },
      borderRadius: {
        'card': '12px',
      }
    },
  },
  plugins: [],
}
