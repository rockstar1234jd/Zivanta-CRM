/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#101C2C',
          gold: '#B58A38',
          goldDark: '#8A6520',
          ivory: '#F8F7F4',
          ink: '#172333',
          muted: '#475569'
        }
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(16, 28, 44, 0.05), 0 1px 3px 0 rgba(16, 28, 44, 0.04)',
        elevated: '0 10px 25px -5px rgba(16, 28, 44, 0.08), 0 8px 10px -6px rgba(16, 28, 44, 0.04)'
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' }
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(4px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' }
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        }
      },
      animation: {
        'fade-up': 'fadeUp 240ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'fade-in': 'fadeIn 180ms ease-out both',
        'scale-in': 'scaleIn 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-up': 'slideUp 240ms cubic-bezier(0.16, 1, 0.3, 1) both'
      }
    }
  },
  plugins: []
};
