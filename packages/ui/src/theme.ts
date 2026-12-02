export const NIX_COLORS = {
  outerBg: '#04020A',
  midnight: '#07040F',
  plum: '#110A22',
  velvet: '#190F33',
  violetGlow: '#8B5CF6',
  electric: '#A855F7',
  lavender: '#C084FC',
  textPrimary: '#F5F3FF',
} as const;

export const NIX_TAILWIND_COLORS = {
  midnight: NIX_COLORS.midnight,
  plum: NIX_COLORS.plum,
  velvet: NIX_COLORS.velvet,
  violetGlow: NIX_COLORS.violetGlow,
  electric: NIX_COLORS.electric,
} as const;

export const NIX_FONTS = {
  sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
  display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
} as const;
