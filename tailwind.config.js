/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#1E3F6B',
          100: '#19365B',
          200: '#132441',
          300: '#101B30',
          400: '#0B1424',
          500: '#070E1A',
          600: '#050A14',
          700: '#03070E',
          800: '#020409',
          900: '#010205',
        },
        aurevix: {
          midnight: '#101B30',
          deep: '#19365B',
          electric: '#2589E8',
          sky: '#6CB8FF',
          silver: '#B8C7D9',
          slate: '#8296B0',
        },
        neon: {
          green: '#10B981',
          cyan: '#2589E8',
          purple: '#8B5CF6',
          pink: '#EC4899',
        },
      },
      fontFamily: {
        display: ['Outfit', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        sans: ['Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        'aurevix': '0 4px 20px rgba(37, 137, 232, 0.22)',
        'aurevix-lg': '0 10px 32px rgba(37, 137, 232, 0.28)',
        'silver': '0 4px 18px rgba(184, 199, 217, 0.14)',
        'neon-green': '0 4px 18px rgba(16, 185, 129, 0.22)',
        'neon-cyan': '0 4px 18px rgba(37, 137, 232, 0.22)',
        'neon-green-lg': '0 8px 28px rgba(16, 185, 129, 0.28)',
        'neon-cyan-lg': '0 8px 28px rgba(37, 137, 232, 0.28)',
      },
      animation: {
        'pulse-slow': 'pulse 3.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 8s linear infinite',
        'float': 'float 4s ease-in-out infinite',
        'glow': 'glow 2.5s ease-in-out infinite',
        'bounce-in': 'bounceIn 0.35s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        glow: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.72' },
        },
        bounceIn: {
          '0%': { transform: 'scale(0.92)', opacity: '0' },
          '60%': { transform: 'scale(1.02)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(14px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
