'use client';

import { useState } from 'react';
import { EVENT_NIGHTS } from '@/lib/mock-data';

interface EventPromoBannerProps {
  selectedDate: string;
}

const TOP_BOTTOM_FADE_MASK_STYLE = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,0.92) 55%, transparent 100%)',
  maskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,0.92) 55%, transparent 100%)',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskSize: '100% 100%',
  maskSize: '100% 100%',
} as const;

const BOTTOM_SCRIM_STYLE = {
  background:
    'linear-gradient(to top, #100c1c 0%, rgba(16,12,28,0.65) 45%, transparent 100%)',
  WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 85%, transparent 100%)',
  maskImage: 'linear-gradient(to bottom, black 0%, black 85%, transparent 100%)',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskSize: '100% 100%',
  maskSize: '100% 100%',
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
      className="relative shrink-0 h-[155px] md:h-[180px] w-full overflow-hidden -mt-1 select-none"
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
            {/* Top-and-Bottom Faded Nightlife Photography Layer + Ambient Neon Fallback */}
            <div className="absolute inset-0" style={TOP_BOTTOM_FADE_MASK_STYLE}>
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
                  className="relative w-full h-[155px] md:h-[180px] object-cover object-[center_25%]"
                />
              )}
            </div>

            {/* Soft Dark Bottom Gradient Scrim (Keeps headline razor-sharp while photo dissolves into background) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={BOTTOM_SCRIM_STYLE}
            />

            {/* Compact Glowing Stylized Event Headline & Sub-Caption */}
            <div className="relative z-10 h-full w-full flex flex-col items-center justify-end pb-2.5 px-4 text-center">
              <h2
                className="font-display font-black text-[20px] sm:text-[22px] leading-none tracking-[0.14em] uppercase text-white pl-[0.14em]"
                style={{ textShadow: night.promoGlowCss }}
              >
                {night.promoTitle}
              </h2>
              <p className="mt-1 text-[8.5px] sm:text-[9px] font-extrabold tracking-[0.13em] uppercase text-purple-100/95 leading-snug max-w-[356px] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {night.promoSubtitle}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
