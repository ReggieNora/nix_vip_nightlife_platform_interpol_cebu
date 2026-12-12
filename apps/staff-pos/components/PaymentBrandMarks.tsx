'use client';

/**
 * Crisp inline SVG card network badges (Visa, Mastercard, JCB)
 * for the Maya Card POS closeout button.
 */
export function MayaCardNetworkBadges() {
  return (
    <div
      className="flex items-center justify-center gap-2 mt-1.5"
      aria-label="Accepted cards: Visa, Mastercard, JCB"
    >
      {/* Visa — clean white / light-blue VISA wordmark badge */}
      <svg
        viewBox="0 0 38 14"
        className="h-3.5 w-auto shrink-0"
        role="img"
        aria-label="Visa"
      >
        <rect
          x="0.5"
          y="0.5"
          width="37"
          height="13"
          rx="2.5"
          fill="#1A3B8C"
          stroke="#93C5FD"
          strokeOpacity="0.4"
          strokeWidth="0.8"
        />
        <text
          x="19"
          y="10.2"
          textAnchor="middle"
          fill="#F0F9FF"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="9.2"
          letterSpacing="0.4"
        >
          VISA
        </text>
      </svg>

      {/* Mastercard — classic overlapping red (#EB001B) & amber (#F79E1B) circles */}
      <svg
        viewBox="0 0 24 15"
        className="h-3.5 w-auto shrink-0"
        role="img"
        aria-label="Mastercard"
      >
        <circle cx="8.8" cy="7.5" r="6.2" fill="#EB001B" />
        <circle cx="15.2" cy="7.5" r="6.2" fill="#F79E1B" />
        <path
          d="M12 2.48a6.18 6.18 0 0 1 0 10.04 6.18 6.18 0 0 1 0-10.04Z"
          fill="#FF5F00"
        />
      </svg>

      {/* JCB — classic tri-color blue / red / green JCB emblem */}
      <svg
        viewBox="0 0 25 15"
        className="h-3.5 w-auto shrink-0"
        role="img"
        aria-label="JCB"
      >
        <rect x="0.5" y="0.5" width="7.5" height="14" rx="2.2" fill="#0E4C96" />
        <rect x="8.75" y="0.5" width="7.5" height="14" rx="2.2" fill="#C8102E" />
        <rect x="17" y="0.5" width="7.5" height="14" rx="2.2" fill="#007B40" />
        <text
          x="4.25"
          y="10.2"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="800"
          fontSize="7.4"
        >
          J
        </text>
        <text
          x="12.5"
          y="10.2"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="800"
          fontSize="7.4"
        >
          C
        </text>
        <text
          x="20.75"
          y="10.2"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="800"
          fontSize="7.4"
        >
          B
        </text>
      </svg>
    </div>
  );
}
