'use client';

interface NixBrandLogoProps {
  variant?: 'header' | 'login';
  className?: string;
}

/**
 * Transparent NIX Venue Intelligence logo image (/assets/nix-logo.png).
 */
export function NixBrandLogo({ variant = 'header', className = '' }: NixBrandLogoProps) {
  const isHeader = variant === 'header';
  return (
    <img
      src="/assets/nix-logo.png"
      alt="NIX Venue Intelligence"
      width={isHeader ? 180 : 220}
      height={isHeader ? 236 : 288}
      loading="eager"
      decoding="sync"
      className={`select-none object-contain drop-shadow-[0_2px_14px_rgba(7,4,15,0.9)] ${
        isHeader ? 'h-24 sm:h-28 w-auto -my-1' : 'h-28 sm:h-32 w-auto'
      } ${className}`}
    />
  );
}

/**
 * Transparent NIX logo watermark for the Mezzanine VIP Floor Map center open area.
 */
export function NixMapWatermarkSvg({ opacity = 0.4 }: { opacity?: number }) {
  return (
    <image
      href="/assets/nix-logo.png"
      x="68"
      y="176"
      width="116"
      height="104"
      preserveAspectRatio="xMidYMid meet"
      opacity={opacity}
      aria-label="NIX"
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    />
  );
}
