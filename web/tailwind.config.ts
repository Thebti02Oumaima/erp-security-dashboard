import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        // Brand palette — deep navy + electric blue
        brand: {
          50:  '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e3a8a',
          900: '#0f172a',
          950: '#080f1f',
        },
        // Severity palette
        critical: { DEFAULT: '#ef4444', light: '#fee2e2', dark: '#7f1d1d' },
        high:     { DEFAULT: '#f97316', light: '#ffedd5', dark: '#7c2d12' },
        medium:   { DEFAULT: '#eab308', light: '#fef9c3', dark: '#713f12' },
        low:      { DEFAULT: '#22c55e', light: '#dcfce7', dark: '#14532d' },
        info:     { DEFAULT: '#3b82f6', light: '#dbeafe', dark: '#1e3a8a' },
        // Dark sidebar
        sidebar: {
          bg:     '#0d1117',
          hover:  '#161b22',
          active: '#1f2937',
          border: '#21262d',
          text:   '#8b949e',
        },
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'grid-pattern':
          "url(\"data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0h40v40H0z' fill='none'/%3E%3Cpath d='M0 0h1v40H0zM40 0h1v40H-1z' fill='%231f2937' opacity='.3'/%3E%3Cpath d='M0 0v1h40V0zM0 40v1h40v-1z' fill='%231f2937' opacity='.3'/%3E%3C/svg%3E\")",
      },
      animation: {
        'fade-in':     'fadeIn 0.3s ease-in-out',
        'slide-in':    'slideIn 0.3s ease-out',
        'pulse-slow':  'pulse 3s cubic-bezier(0.4,0,0.6,1) infinite',
        'ping-slow':   'ping 2s cubic-bezier(0,0,0.2,1) infinite',
      },
      keyframes: {
        fadeIn:  { from: { opacity: '0' }, to: { opacity: '1' } },
        slideIn: { from: { transform: 'translateY(-8px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.25rem',
      },
      boxShadow: {
        glow: '0 0 20px rgba(59,130,246,0.15)',
        card: '0 1px 3px rgba(0,0,0,0.4), 0 1px 2px rgba(0,0,0,0.24)',
      },
    },
  },
  plugins: [],
};

export default config;
