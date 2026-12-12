'use client';

import { formatPHP } from '@/lib/mock-data';
import type { FloorplanTable } from '@/lib/types';

interface BoothBottomSheetProps {
  table: FloorplanTable | null;
  locking: boolean;
  onClose: () => void;
  onLockTable: () => void;
}

export function BoothBottomSheet({
  table,
  locking,
  onClose,
  onLockTable,
}: BoothBottomSheetProps) {
  const isOpen = Boolean(table);
  const isOwners = Boolean(
    table && (table.id === "OWNER'S TABLE" || table.name.toUpperCase().includes('OWNER'))
  );

  return (
    <>
      {isOpen && (
        <div
          onClick={onClose}
          className="absolute inset-0 z-30 bg-black/60 backdrop-blur-[2px]"
          aria-hidden="true"
        />
      )}

      <div
        aria-hidden={!isOpen}
        className={`${
          isOpen ? 'translate-y-0' : 'translate-y-full pointer-events-none'
        } transition-transform duration-300 ease-out absolute bottom-0 inset-x-0 z-40 rounded-t-3xl p-4 pb-5 ${
          isOwners
            ? 'bg-gradient-to-b from-[#1E160A]/98 via-[#161108]/98 to-[#0D0A05]/98 backdrop-blur-xl border-t border-x border-[#E5B869]/75 shadow-[0_-16px_44px_rgba(0,0,0,0.88),0_-2px_28px_rgba(229,184,105,0.26)]'
            : 'glass-plum shadow-[0_-16px_40px_rgba(0,0,0,0.8)]'
        }`}
      >
        <div
          className={`w-10 h-1 rounded-full mx-auto mb-3 ${
            isOwners ? 'bg-[#E5B869]/60' : 'bg-purple-400/30'
          }`}
        />

        {table && (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isOwners && (
                    <svg
                      className="w-4 h-4 text-[#E5B869] shrink-0"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
                    </svg>
                  )}
                  <h2
                    className={`font-display font-extrabold text-lg ${
                      isOwners ? 'text-[#F7DC9E]' : 'text-white'
                    }`}
                  >
                    {table.name}
                  </h2>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      isOwners
                        ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/40 uppercase tracking-wider'
                        : 'bg-purple-500/25 text-purple-200 border-purple-400/30'
                    }`}
                  >
                    {isOwners ? 'FLAGSHIP' : table.vibe}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                      isOwners
                        ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/40'
                        : 'bg-white/[0.06] text-purple-200/85 border-purple-400/20'
                    }`}
                  >
                    {table.capacity} PAX LIMIT
                  </span>
                  <span
                    className={`text-xs ${
                      isOwners ? 'text-[#E5B869]/80' : 'text-purple-300/75'
                    }`}
                  >
                    {isOwners ? 'Command Deck Priority Service' : 'Elevated Velvet Service'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close booth details"
                onClick={onClose}
                className={`p-1.5 rounded-full transition-colors ${
                  isOwners
                    ? 'bg-[#E5B869]/10 hover:bg-[#E5B869]/20 text-[#F5D28E]'
                    : 'bg-white/5 hover:bg-white/10 text-purple-300'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-2xl p-3 border ${
                  isOwners
                    ? 'bg-[#120D06]/90 border-[#E5B869]/35'
                    : 'bg-midnight/85 border-purple-500/20'
                }`}
              >
                <span
                  className={`text-[10px] uppercase tracking-wider block ${
                    isOwners ? 'text-[#E5B869]/75' : 'text-purple-300/65'
                  }`}
                >
                  Min. Consumable
                </span>
                <span
                  className={`font-display font-extrabold text-base tabular-nums ${
                    isOwners ? 'text-[#F7DC9E]' : 'text-white'
                  }`}
                >
                  {formatPHP(table.minSpend)}
                </span>
              </div>
              <div
                className={`rounded-2xl p-3 border ${
                  isOwners
                    ? 'bg-[#E5B869]/12 border-[#E5B869]/45'
                    : 'bg-purple-500/15 border-purple-400/35'
                }`}
              >
                <span
                  className={`text-[10px] uppercase tracking-wider block ${
                    isOwners ? 'text-[#F5D28E]/85' : 'text-purple-200/80'
                  }`}
                >
                  Lock Deposit
                </span>
                <span
                  className={`font-display font-extrabold text-base tabular-nums ${
                    isOwners ? 'text-[#F5D28E]' : 'text-purple-200'
                  }`}
                >
                  {formatPHP(table.deposit)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={locking}
              onClick={onLockTable}
              className={`mt-3.5 w-full py-3.5 rounded-2xl hover:brightness-110 active:scale-[0.99] disabled:opacity-60 font-display font-bold text-sm tracking-wide transition-all ${
                isOwners
                  ? 'bg-gradient-to-r from-[#C8943E] via-[#E5B869] to-[#D4A24E] text-[#140D04] shadow-[0_6px_24px_rgba(229,184,105,0.38)]'
                  : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white violet-glow-btn'
              }`}
            >
              {locking
                ? 'Locking Booth...'
                : isOwners
                  ? "Reserve Owner's Table"
                  : 'Lock This Table'}
            </button>
          </>
        )}
      </div>
    </>
  );
}

interface EmptyPassSheetProps {
  open: boolean;
  onClose: () => void;
}

export function EmptyPassSheet({ open, onClose }: EmptyPassSheetProps) {
  if (!open) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="absolute inset-0 z-30 bg-black/60 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <div className="absolute bottom-0 inset-x-0 z-40 glass-plum rounded-t-3xl p-5 pb-6 shadow-[0_-16px_40px_rgba(0,0,0,0.8)] text-center space-y-3">
        <div className="w-10 h-1 rounded-full bg-purple-400/30 mx-auto" />
        <div className="w-12 h-12 rounded-2xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center mx-auto text-purple-300">
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
            />
          </svg>
        </div>
        <div>
          <h3 className="font-display font-extrabold text-base text-white">No Active VIP Pass Yet</h3>
          <p className="text-xs text-purple-200/75 mt-1 max-w-[270px] mx-auto">
            Select any glowing purple booth on the Nocturne floorplan to lock your table with GCash
            and generate your instant door QR pass.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 text-white font-display font-bold text-xs tracking-wide violet-glow-btn"
        >
          Pick a VIP Booth
        </button>
      </div>
    </>
  );
}
