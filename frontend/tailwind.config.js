// Neutral utility families share the brand palette; status and provider colors stay distinct.
const warmNeutral = {
  50: 'rgb(var(--ritel-neutral-50, 247 245 239) / <alpha-value>)',
  100: 'rgb(var(--ritel-neutral-100, 237 233 223) / <alpha-value>)',
  200: 'rgb(var(--ritel-neutral-200, 214 209 197) / <alpha-value>)',
  300: 'rgb(var(--ritel-neutral-300, 184 179 167) / <alpha-value>)',
  400: 'rgb(var(--ritel-neutral-400) / <alpha-value>)',
  500: 'rgb(var(--ritel-neutral-500) / <alpha-value>)',
  600: 'rgb(var(--ritel-neutral-600, 89 86 77) / <alpha-value>)',
  700: 'rgb(var(--ritel-neutral-700, 69 66 56) / <alpha-value>)',
  800: 'rgb(var(--ritel-neutral-800, 51 48 39) / <alpha-value>)',
  900: 'rgb(var(--ritel-neutral-900, 39 37 31) / <alpha-value>)',
  950: 'rgb(var(--ritel-neutral-950, 27 26 22) / <alpha-value>)'
}
const darkNeutral = {
  50: 'rgb(var(--ritel-dark-50, 247 245 239) / <alpha-value>)',
  100: 'rgb(var(--ritel-dark-100, 238 236 229) / <alpha-value>)',
  200: 'rgb(var(--ritel-dark-200, 220 217 208) / <alpha-value>)',
  300: 'rgb(var(--ritel-dark-300, 199 196 185) / <alpha-value>)',
  400: 'rgb(var(--ritel-dark-400, 180 177 167) / <alpha-value>)',
  500: 'rgb(var(--ritel-dark-500, 149 146 135) / <alpha-value>)',
  600: 'rgb(var(--ritel-dark-600, 98 96 86) / <alpha-value>)',
  700: 'rgb(var(--ritel-dark-700, 65 65 59) / <alpha-value>)',
  800: 'rgb(var(--ritel-dark-800, 43 43 39) / <alpha-value>)',
  900: 'rgb(var(--ritel-dark-900, 35 35 32) / <alpha-value>)',
  950: 'rgb(var(--ritel-dark-950, 27 27 25) / <alpha-value>)'
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // 主色调 - 暖中性色
        primary: warmNeutral,
        brand: { paper: '#f5f3ee', selected: '#e8e4da' },
        // Common neutral classes and dark surfaces use the same warm palette.
        gray: warmNeutral,
        slate: warmNeutral,
        zinc: warmNeutral,
        neutral: warmNeutral,
        stone: warmNeutral,
        accent: darkNeutral,
        dark: darkNeutral
      },
      fontFamily: {
        sans: ['var(--ritel-ui)'],
        serif: ['var(--ritel-display)'],
        display: ['var(--ritel-display)'],
        heading: ['var(--ritel-heading)'],
        mono: ['var(--ritel-mono)']
      },
      fontSize: {
        '2xs': ['var(--ritel-text-2xs)', { lineHeight: 'var(--ritel-leading-body)' }],
        'xs': ['var(--ritel-text-xs)', { lineHeight: 'var(--ritel-leading-body)' }],
        'sm': ['var(--ritel-text-sm)', { lineHeight: 'var(--ritel-leading-body)' }],
        'base': ['var(--ritel-text-base)', { lineHeight: 'var(--ritel-leading-body)' }],
        'lg': ['var(--ritel-text-lg)', { lineHeight: 'var(--ritel-leading-body)' }],
        'xl': ['var(--ritel-text-xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '2xl': ['var(--ritel-text-2xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '3xl': ['var(--ritel-text-3xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '4xl': ['var(--ritel-text-4xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '5xl': ['var(--ritel-text-5xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '6xl': ['var(--ritel-text-6xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '7xl': ['var(--ritel-text-7xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '8xl': ['var(--ritel-text-8xl)', { lineHeight: 'var(--ritel-leading-body)' }],
        '9xl': ['var(--ritel-text-9xl)', { lineHeight: 'var(--ritel-leading-body)' }],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.08)',
        'glass-sm': '0 4px 16px rgba(0, 0, 0, 0.06)',
        glow: '0 0 20px rgba(30, 30, 28, 0.08)',
        'glow-lg': '0 0 40px rgba(30, 30, 28, 0.12)',
        card: '0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.06)',
        'card-hover': '0 10px 40px rgba(0, 0, 0, 0.08)',
        'inner-glow': 'inset 0 1px 0 rgba(255, 255, 255, 0.1)'
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-primary': 'linear-gradient(135deg, #1E1E1C 0%, #3F3A32 100%)',
        'gradient-dark': 'linear-gradient(135deg, #2E2D29 0%, #1E1E1C 100%)',
        'gradient-glass':
          'linear-gradient(135deg, rgba(255,255,255,0.1) 0%, rgba(255,255,255,0.05) 100%)',
        'mesh-gradient':
          'radial-gradient(at 40% 20%, rgba(166, 158, 148, 0.04) 0px, transparent 50%), radial-gradient(at 80% 0%, rgba(166, 158, 148, 0.025) 0px, transparent 50%), radial-gradient(at 0% 50%, rgba(166, 158, 148, 0.025) 0px, transparent 50%)'
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        shimmer: 'shimmer 2s linear infinite',
        glow: 'glow 2s ease-in-out infinite alternate'
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' }
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' }
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        glow: {
          '0%': { boxShadow: '0 0 20px rgba(30, 30, 28, 0.08)' },
          '100%': { boxShadow: '0 0 30px rgba(30, 30, 28, 0.12)' }
        }
      },
      backdropBlur: {
        xs: '2px'
      },
      // Aligned with the Ritel radius tokens: cards 14px, dialogs 18px.
      borderRadius: {
        '2xl': '14px',
        '3xl': '18px',
        '4xl': '2rem'
      }
    }
  },
  plugins: []
}
