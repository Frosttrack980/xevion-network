/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        xvn: {
          obsidian: '#080B10',
          graphite: '#0F141D',
          inset: '#131A25',
          slate: '#1B2433',
          teal: '#14B8A6',
          volt: '#2DD4BF',
          silver: '#CBD5E1',
          muted: '#8C9AB0',
        },
        // Internal architectural surface & accent aliases mapped to XEVION Obsidian + Volt-Teal tokens
        navy: {
          50: '#1B2433',
          100: '#141C28',
          200: '#0F141D',
          300: '#080B10',
          400: '#06090D',
          500: '#05070B',
          600: '#040508',
          700: '#030406',
          800: '#020204',
          900: '#010102',
        },
        aurevix: {
          midnight: '#080B10',
          deep: '#131A25',
          electric: '#14B8A6',
          sky: '#2DD4BF',
          silver: '#CBD5E1',
          slate: '#8C9AB0',
        },
        neon: {
          green: '#10B981',
          cyan: '#14B8A6',
          purple: '#8B5CF6',
          pink: '#EC4899',
        },
      },
      fontFamily: {
        display: ['Bricolage Grotesque', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        sans: ['Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        'aurevix': '0 4px 18px rgba(20, 184, 166, 0.16)',
        'aurevix-lg': '0 10px 28px rgba(20, 184, 166, 0.22)',
        'silver': '0 4px 16px rgba(203, 213, 225, 0.10)',
        'neon-green': '0 4px 16px rgba(16, 185, 129, 0.18)',
        'neon-cyan': '0 4px 16px rgba(20, 184, 166, 0.18)',
        'neon-green-lg': '0 8px 24px rgba(16, 185, 129, 0.22)',
        'neon-cyan-lg': '0 8px 24px rgba(20, 184, 166, 0.22)',
      },
      animation: {
        'pulse-slow': 'pulse 3.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 12s linear infinite',
        'float': 'float 4s ease-in-out infinite',
        'glow': 'glow 2.5s ease-in-out infinite',
        'bounce-in': 'bounceIn 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-up': 'slideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
        glow: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.78' },
        },
        bounceIn: {
          '0%': { transform: 'scale(0.95)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
