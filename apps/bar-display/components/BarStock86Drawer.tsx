'use client';

import { useMemo, useState } from 'react';
import {
  formatPhpCurrency,
  MENU_CATEGORIES,
  type DrinkCatalogCategory,
  type DrinkCatalogItem,
} from '@nix/database';

interface BarStock86DrawerProps {
  open: boolean;
  items: DrinkCatalogItem[];
  onToggleItem: (slug: string, displayName: string) => void;
  onClose: () => void;
}

export function BarStock86Drawer({
  open,
  items,
  onToggleItem,
  onClose,
}: BarStock86DrawerProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | '86_only' | DrinkCatalogCategory
  >('all');
  const [searchQuery, setSearchQuery] = useState('');

  const eightySixedCount = useMemo(
    () => items.filter((item) => !item.is_available).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory === '86_only' && item.is_available) return false;
      if (
        selectedCategory !== 'all' &&
        selectedCategory !== '86_only' &&
        item.category !== selectedCategory
      ) {
        return false;
      }
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.shortName.toLowerCase().includes(query) ||
        Boolean(item.variants?.some((v) => v.toLowerCase().includes(query)))
      );
    });
  }, [items, searchQuery, selectedCategory]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bar 86 and Stock Menu"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[86dvh] rounded-t-3xl border-t border-x border-purple-400/25 bg-[#0D071B]/96 backdrop-blur-2xl shadow-[0_-24px_80px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden"
      >
        {/* Top Grab Handle & Header */}
        <div className="shrink-0 px-5 pt-2.5 pb-3 border-b border-white/[0.07]">
          <div className="mx-auto mb-2.5 h-1 w-12 rounded-sm bg-purple-300/30" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display font-extrabold text-base tracking-[0.14em] uppercase text-white">
                  INVENTORY
                </h2>
                {eightySixedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/55 text-[10px] font-extrabold uppercase tracking-wider text-rose-200 tabular-nums">
                    {eightySixedCount} 86&apos;d
                  </span>
                )}
              </div>
              <p className="text-[11px] text-purple-200/70">
                Tap any bottle, drink, or bar chow card to toggle live 86&apos;d / Available status across Staff POS &amp; Guest Web
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inventory drawer"
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-purple-200 hover:text-white flex items-center justify-center text-sm transition-colors"
            >
              ✕
            </button>
          </div>

          {/* Search Bar & Category Filter Pills (Matching Staff POS & Guest Web) */}
          <div className="mt-3 space-y-2.5">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bottles, mixers, food, tobacco..."
              className="w-full rounded-xl border border-purple-400/25 bg-[#090512]/90 px-3.5 py-2 text-xs text-white placeholder:text-purple-300/45 focus:outline-none focus:border-purple-400/60"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-purple-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                    : 'bg-[#120B24] border border-purple-900/45 text-purple-300/80 hover:text-white'
                }`}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategory('86_only')}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  selectedCategory === '86_only'
                    ? 'bg-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.35)]'
                    : 'bg-rose-500/10 border border-rose-400/35 text-rose-200/90 hover:bg-rose-500/20'
                }`}
              >
                86&apos;d Only ({eightySixedCount})
              </button>
              {MENU_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-purple-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                      : 'bg-[#120B24] border border-purple-900/45 text-purple-300/80 hover:text-white'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dark-Studio Product Card Grid (Exact Staff POS / Guest Web Style) */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4">
          {filteredItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="font-display font-bold text-sm text-white">
                {selectedCategory === '86_only'
                  ? 'All menu items are currently in stock'
                  : 'No matching menu items'}
              </p>
              <p className="mt-1 text-xs text-purple-300/65">
                {selectedCategory === '86_only'
                  ? 'Tap any item under All to mark it 86’d'
                  : 'Try clearing your search or switching categories'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 content-start">
              {filteredItems.map((item) => {
                const is86 = !item.is_available;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    aria-pressed={is86}
                    onClick={() => onToggleItem(item.slug, item.shortName || item.name)}
                    style={{
                      contentVisibility: 'auto',
                      containIntrinsicSize: '124px',
                    }}
                    className={`group relative overflow-hidden rounded-2xl border bg-[#07040E] min-h-[118px] text-left flex flex-col justify-between p-3 transition-all active:scale-[0.98] ${
                      is86
                        ? 'border-white/15 hover:border-white/30'
                        : 'border-purple-900/50 hover:border-purple-400/55'
                    }`}
                  >
                    {/* Inner Card Content Wrapper (Black-and-White When 86'd) */}
                    <div
                      className={`contents ${is86 ? '' : ''}`}
                    >
                      {item.imageUrl && (
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none select-none absolute inset-0 ${
                            is86 ? 'grayscale opacity-50' : ''
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.imageUrl}
                            alt=""
                            width={120}
                            height={120}
                            loading="lazy"
                            decoding="async"
                            className="absolute inset-y-0 right-0 h-full w-[58%] object-contain object-right-bottom mix-blend-lighten opacity-95"
                          />
                          <div
                            className="absolute inset-0"
                            style={{
                              background:
                                'linear-gradient(105deg, rgba(7, 4, 14, 0.96) 36%, rgba(7, 4, 14, 0.56) 66%, rgba(7, 4, 14, 0.14) 100%)',
                            }}
                          />
                        </div>
                      )}

                      <div
                        className={`relative z-10 flex flex-col justify-between flex-1 w-full ${
                          is86 ? 'grayscale opacity-50' : ''
                        }`}
                      >
                        {/* Top Row: Clean Legible Title */}
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-display font-bold text-xs leading-snug max-w-[74%] text-white">
                            {item.shortName || item.name}
                          </span>
                          {!is86 && (
                            <span className="shrink-0 w-2 h-2 mt-1 rounded-full bg-emerald-400/80" />
                          )}
                        </div>

                        {/* Bottom Row: Price + Tap Hint */}
                        <div className="flex items-end justify-between gap-2 pt-2">
                          <span className="font-display font-extrabold text-sm text-white tabular-nums">
                            {formatPhpCurrency(item.bottle_price)}
                          </span>
                          <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-300/65 group-hover:text-purple-100">
                            {is86 ? 'Tap to Restock' : 'Tap to 86'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Full-Card Vibrant Red Crossed-Out Circle Overlay */}
                    {is86 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#ef4444"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="w-[78%] h-[78%] max-w-[140px] max-h-[140px] opacity-80 drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]"
                        >
                          <circle cx="12" cy="12" r="9.5" />
                          <line x1="5.3" y1="5.3" x2="18.7" y2="18.7" />
                        </svg>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
