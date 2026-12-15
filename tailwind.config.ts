import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dbe6ff',
          200: '#bed0ff',
          300: '#96b1ff',
          400: '#6a8bfb',
          500: '#4a68f0',
          600: '#3549d6',
          700: '#2b3aac',
          800: '#28348a',
          900: '#262f6e',
        },
      },
    },
  },
  plugins: [],
};

export default config;
