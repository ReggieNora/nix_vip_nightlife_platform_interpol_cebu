'use client';

import { useState } from 'react';
import { EVENT_NIGHTS } from '@/lib/mock-data';

interface EventPromoBannerProps {
  selectedDate: string;
}

export function EventPromoBanner({ selectedDate }: EventPromoBannerProps) {
  const [failedImages, setFailedImages] = useState<Record<string, true>>({});

  return (
    <section
      aria-label="Featured event promotion"
      className="relative shrink-0 h-[180px] md:h-[220px] w-full overflow-hidden -mt-2 select-none"
    >
      {/* Pre-mounted Event Slides for Zero-Lag Crossfade Transitions */}
      {EVENT_NIGHTS.map((night) => {
        const isActive = night.id === selectedDate;
        const imageFailed = Boolean(failedImages[night.id]);

        return (
          <div
            key={night.id}
            aria-hidden={!isActive}
            className={`absolute inset-0 transition-opacity duration-300 ease-out ${
              isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            {/* Dark Ambient Neon Vignette Fallback (Visible immediately while image loads or on error) */}
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background: night.promoFallbackGradient,
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
              }}
            />

            {/* Upward-Faded High-Contrast Event Promo Artwork */}
            {!imageFailed && (
              <div
                className="absolute inset-0"
                style={{
                  maskImage:
                    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
                }}
              >
                <img
                  src={night.promoImage}
                  alt={`${night.label} — ${night.promoTitle}`}
                  loading="eager"
                  decoding="async"
                  fetchPriority={isActive ? 'high' : 'low'}
                  onError={() =>
                    setFailedImages((prev) =>
                      prev[night.id] ? prev : { ...prev, [night.id]: true }
                    )
                  }
                  className="h-[180px] md:h-[220px] w-full object-cover object-center"
                />
              </div>
            )}

            {/* Underlying Bottom Gradient Anchor (Locks seamlessly into the floorplan below) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(to top, #07040f 0%, rgba(16, 12, 28, 0.85) 28%, rgba(16, 12, 28, 0.22) 62%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
              style={{
                background: 'linear-gradient(to top, #100c1c 0%, transparent 100%)',
              }}
            />

            {/* Glowing Stylized Promotional Text Overlay */}
            <div className="relative z-10 h-full w-full flex flex-col items-center justify-end pb-3.5 px-4 text-center">
              <h2
                className="font-display font-black text-[22px] sm:text-[25px] leading-none tracking-[0.14em] uppercase text-white pl-[0.14em]"
                style={{ textShadow: night.promoGlowCss }}
              >
                {night.promoTitle}
              </h2>
              <p className="mt-1.5 text-[9px] sm:text-[9.5px] font-extrabold tracking-[0.14em] uppercase text-purple-100/95 leading-snug max-w-[360px] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {night.promoSubtitle}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
