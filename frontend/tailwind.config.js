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
      }
    }
  },
  plugins: []
};
