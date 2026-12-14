import type { Config } from 'tailwindcss';
import { NIX_FONTS, NIX_TAILWIND_COLORS } from '@nix/ui';

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
    '../../packages/ui/src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [...NIX_FONTS.sans],
        display: [...NIX_FONTS.display],
      },
      colors: {
        ...NIX_TAILWIND_COLORS,
      },
    },
  },
  plugins: [],
};

export default config;
