'use client';

import { useMemo, useState } from 'react';
import { getTicketBottleImages, type DrinkTicketItem } from '@nix/database';

interface TicketBottleBackdropProps {
  items: DrinkTicketItem[];
  compact?: boolean;
  lowPriority?: boolean;
}

const STANDARD_CLUSTER_SLOTS = [
  'right-2 top-1/2 -translate-y-1/2 h-[88%] max-w-[40%] opacity-55 z-[2]',
  'right-14 sm:right-16 top-[53%] -translate-y-1/2 h-[76%] max-w-[34%] opacity-35 z-[1]',
  'right-24 sm:right-28 top-[56%] -translate-y-1/2 h-[68%] max-w-[28%] opacity-35 z-[0]',
] as const;

const COMPACT_CLUSTER_SLOTS = [
  'right-9 top-1/2 -translate-y-1/2 h-[88%] max-w-[26%] opacity-55 z-[2]',
  'right-16 top-[53%] -translate-y-1/2 h-[76%] max-w-[22%] opacity-35 z-[1]',
  'right-24 top-[56%] -translate-y-1/2 h-[68%] max-w-[18%] opacity-35 z-[0]',
] as const;

export function TicketBottleBackdrop({
  items,
  compact = false,
  lowPriority = false,
}: TicketBottleBackdropProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});

  const bottleImages = useMemo(() => getTicketBottleImages(items, 3), [items]);
  const visibleImages = useMemo(
    () => bottleImages.filter((bottle) => !failedUrls[bottle.imageUrl]),
    [bottleImages, failedUrls]
  );

  if (visibleImages.length === 0) {
    return null;
  }

  const singleSlot = compact
    ? 'right-9 top-1/2 -translate-y-1/2 h-[88%] max-w-[28%] opacity-55 z-[2]'
    : 'right-2 top-1/2 -translate-y-1/2 h-[88%] max-w-[44%] opacity-55 z-[2]';
  const clusterSlots = compact ? COMPACT_CLUSTER_SLOTS : STANDARD_CLUSTER_SLOTS;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]"
    >
      {visibleImages.map((bottle, idx) => {
        const slotClasses =
          visibleImages.length === 1
            ? singleSlot
            : clusterSlots[Math.min(idx, clusterSlots.length - 1)];

        return (
          <img
            key={bottle.imageUrl}
            src={bottle.imageUrl}
            alt=""
            aria-hidden="true"
            decoding="async"
            loading={lowPriority ? undefined : 'lazy'}
            fetchPriority={lowPriority ? 'low' : undefined}
            onError={() =>
              setFailedUrls((prev) =>
                prev[bottle.imageUrl] ? prev : { ...prev, [bottle.imageUrl]: true }
              )
            }
            className={`pointer-events-none select-none absolute object-contain object-right brightness-110 contrast-110 mix-blend-lighten ${slotClasses}`}
          />
        );
      })}

      {/* Midnight-purple legibility gradient scrim (dark left for titles, open right for bottles) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3]"
        style={{
          background:
            'linear-gradient(90deg, rgba(16, 12, 28, 0.94) 0%, rgba(16, 12, 28, 0.94) 45%, rgba(16, 12, 28, 0.25) 75%, rgba(16, 12, 28, 0.35) 100%)',
        }}
      />
    </div>
  );
}
