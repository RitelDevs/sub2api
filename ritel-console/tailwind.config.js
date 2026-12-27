// 所有工具类色阶都落在品牌包的颜色上：中性色带玫瑰调，状态色取自产品色。
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const channels = name => Object.fromEntries(steps.map(step => [step, `rgb(var(--ritel-${name}-${step}) / <alpha-value>)`]))
const ramp = (...values) => Object.fromEntries(steps.map((step, index) => [step, values[index]]))

const neutral = channels('neutral')
const primary = channels('primary')
const red = channels('red')
const dark = ramp('#fff1f2', '#f9e3e5', '#e2cdd0', '#c5b1b4', '#b09ca0', '#8f7b7f', '#3e3838', '#332d2d', '#282223', '#211c1d', '#191415')
const leaf = ramp('#edf8ea', '#d5efd0', '#c7e1c2', '#a5d6a3', '#84cc86', '#4a8f50', '#2f7237', '#20662c', '#1d4f26', '#293e29', '#17261a')
const sky = ramp('#eef6ff', '#d7eaff', '#c2dcf8', '#afd0ee', '#84c8ff', '#0082c3', '#006fa8', '#005f8f', '#16496b', '#1a3c55', '#0f2536')
const blue = ramp('#ecf6ff', '#d3ebff', '#bcdff8', '#a4d2f2', '#8cc6ee', '#3f7797', '#305e7a', '#244e68', '#1b435c', '#023d58', '#082a3c')
const violet = ramp('#f7f2ff', '#ede4ff', '#dfd3fa', '#d2c5f2', '#c9b6ff', '#8065cf', '#7156c0', '#6246af', '#4d3d7e', '#3d3458', '#271f3c')
const gold = ramp('#fff5e6', '#ffe4be', '#f8d59f', '#efc682', '#ffb615', '#a87600', '#8a6100', '#775300', '#5f4200', '#4e3400', '#2e1f00')
const orange = ramp('#fff3ee', '#ffe2da', '#ffd0c2', '#ffbca9', '#ff8a66', '#ff5a2e', '#bf3d0f', '#a62e00', '#7d2c10', '#5c2b1c', '#371509')
const teal = ramp('#e9f8f7', '#d0eeed', '#c0e0df', '#b4d2d1', '#64d2d0', '#0c8a8a', '#007777', '#006464', '#144f4e', '#223e3d', '#122524')
const indigo = ramp('#f1f3ff', '#e3e7ff', '#d2d9fa', '#c1cbf0', '#acbfff', '#4c74d8', '#2f5cc9', '#2252be', '#2c4488', '#2e3856', '#1b2238')
const rose = ramp('#fff2f5', '#ffe1e7', '#ffcdd9', '#ffb9cb', '#ff8eb0', '#d6527f', '#c7376f', '#a91e59', '#7e2646', '#5a2a39', '#381420')
const lime = ramp('#f5f8dc', '#e8edb0', '#dae0a2', '#ccd096', '#c3cf52', '#8a9416', '#666e00', '#575e00', '#454a0c', '#383c10', '#212408')

// Vue compiles each scoped style in isolation. Register the color pairs here so
// templates and scoped @apply resolve the same rules regardless of build order.
function brandTones({ addUtilities }) {
  const container = tone => ({
    backgroundColor: `var(--ritel-${tone}-container)`,
    color: `var(--ritel-on-${tone}-container)`,
  })
  addUtilities({
    '.badge-primary': container('primary'),
    '.badge-success': container('leaf'),
    '.badge-warning': container('gold'),
    '.badge-danger': container('danger'),
    '.badge-info': container('blue'),
    '.badge-gray': { backgroundColor: 'var(--ritel-surface-3)', color: 'var(--ritel-fg)' },
    '.badge-orange': container('orange'),
    '.badge-purple': container('violet'),
    ...Object.fromEntries(['primary', 'blue', 'orange', 'violet'].map(tone => [`.card-tone-${tone}`, container(tone)])),
  })
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary,
        gray: neutral, slate: neutral, zinc: neutral, neutral, stone: neutral,
        accent: dark, dark,
        red,
        green: leaf, emerald: leaf, lime,
        blue, sky, cyan: teal, teal, indigo,
        amber: gold, yellow: gold, orange,
        purple: violet, violet, fuchsia: rose, pink: rose, rose,
        brand: {
          paper: 'var(--ritel-background)',
          selected: 'var(--ritel-primary-container)',
          dot: 'var(--ritel-dot)',
        },
        surface: {
          DEFAULT: 'var(--ritel-surface-1)',
          2: 'var(--ritel-surface-2)',
          3: 'var(--ritel-surface-3)',
          4: 'var(--ritel-surface-4)',
        },
        ink: { DEFAULT: 'var(--ritel-text)', muted: 'var(--ritel-text-muted)' },
        // 团队页沿用的语义名
        default: 'var(--ritel-surface-1)',
        elevated: 'var(--ritel-surface-2)',
        muted: 'var(--ritel-text-muted)',
        highlighted: 'var(--ritel-text)',
      },
      // 卡片里写的 bg-white 是“一层底”，不是纯白。
      backgroundColor: { white: 'rgb(var(--ritel-paper-rgb) / <alpha-value>)' },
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
      // 品牌靠底色分层，只有浮层才有影子。
      boxShadow: {
        sm: 'none', DEFAULT: 'none', md: 'none', inner: 'none',
        glass: 'none', 'glass-sm': 'none', glow: 'none', 'glow-lg': 'none', card: 'none', 'card-hover': 'none', 'inner-glow': 'none',
        lg: 'var(--ritel-lift)', xl: 'var(--ritel-lift)', '2xl': 'var(--ritel-lift)'
      },
      transitionTimingFunction: {
        'spring-fast': 'var(--ritel-spring-fast)', spring: 'var(--ritel-spring-def)', 'spring-slow': 'var(--ritel-spring-slow)'
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        shimmer: 'shimmer 2s linear infinite'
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
        }
      },
      backdropBlur: {
        xs: '2px'
      },
      borderRadius: { sm: '6px', DEFAULT: '8px', md: '10px', lg: '14px', xl: '18px', '2xl': '26px', '3xl': '36px', '4xl': '52px' }
    }
  },
  plugins: [brandTones]
}
