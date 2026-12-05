'use client';

import { useState } from 'react';
import { EVENT_NIGHTS } from '@/lib/mock-data';

interface EventPromoBannerProps {
  selectedDate: string;
}

const UPWARD_FADE_MASK_STYLE = {
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 35%, black 100%)',
  maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 35%, black 100%)',
} as const;

export function EventPromoBanner({ selectedDate }: EventPromoBannerProps) {
  const [failedImages, setFailedImages] = useState<Record<string, true>>({});

  const activeNightId = EVENT_NIGHTS.some((n) => n.id === selectedDate)
    ? selectedDate
    : EVENT_NIGHTS[1].id;

  return (
    <section
      aria-label="Featured event promotion"
      data-testid="event-promo-banner"
      className="relative shrink-0 h-[210px] md:h-[240px] w-full overflow-hidden -mt-1 select-none"
    >
      {/* Pre-mounted Photorealistic Event Promo Slides for Instant Crossfade */}
      {EVENT_NIGHTS.map((night) => {
        const isActive = night.id === activeNightId;
        const imageFailed = Boolean(failedImages[night.id]);

        return (
          <div
            key={night.id}
            aria-hidden={!isActive}
            data-event-slide={night.id}
            className={`absolute inset-0 transition-opacity duration-300 ease-out ${
              isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            {/* Upward-Faded Nightlife Photography Layer + Ambient Neon Fallback */}
            <div className="absolute inset-0" style={UPWARD_FADE_MASK_STYLE}>
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{ background: night.promoFallbackGradient }}
              />
              {!imageFailed && (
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
                  className="relative w-full h-[210px] md:h-[240px] object-cover object-center"
                />
              )}
            </div>

            {/* Subtle Bottom Dark Vignette (Blends cleanly into floorplan & keeps text razor-sharp) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(to top, #100c1c 0%, rgba(16,12,28,0.45) 45%, transparent 100%)',
              }}
            />

            {/* Glowing Stylized Event Headline & Sub-Caption */}
            <div className="relative z-10 h-full w-full flex flex-col items-center justify-end pb-3.5 px-4 text-center">
              <h2
                className="font-display font-black text-[23px] sm:text-[26px] leading-none tracking-[0.15em] uppercase text-white pl-[0.15em]"
                style={{ textShadow: night.promoGlowCss }}
              >
                {night.promoTitle}
              </h2>
              <p className="mt-1.5 text-[9px] sm:text-[9.5px] font-extrabold tracking-[0.14em] uppercase text-purple-100/95 leading-snug max-w-[368px] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {night.promoSubtitle}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
