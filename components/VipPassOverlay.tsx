'use client';

import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { formatPHP } from '@/lib/mock-data';
import type { ConfirmedBooking } from '@/lib/types';

interface VipPassOverlayProps {
  open: boolean;
  booking: ConfirmedBooking | null;
  onCloseToMap: () => void;
  onToggleSplitPaid: (passCode: string, shareIndex: number) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warn') => void;
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function VipPassOverlay({
  open,
  booking,
  onCloseToMap,
  onToggleSplitPaid,
  onToast,
}: VipPassOverlayProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [liveMessage, setLiveMessage] = useState('');
  const lastLiveMsgRef = useRef('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!open || !booking) return null;

  const paidCount = booking.splitShares.filter((s) => s.paid).length;
  const totalShares = Math.max(1, booking.splitShares.length);
  const pct = Math.round((paidCount / totalShares) * 100);
  const remainingBalance = Math.max(0, booking.minSpend - booking.deposit);

  const announceCopy = (ok: boolean, url: string) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopyStatus(ok ? 'copied' : 'failed');

    let msg = ok ? 'Copied split link' : 'Copy failed';
    if (msg === lastLiveMsgRef.current) {
      msg += '\u00A0'; // Ensures VoiceOver re-announces identical repeated messages
    }
    lastLiveMsgRef.current = msg;
    setLiveMessage(msg);

    if (ok) {
      onToast(`Split link copied: ${url}`, 'success');
    } else {
      onToast('Clipboard unavailable — share code manually.', 'warn');
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
      setLiveMessage('');
    }, 2000);
  };

  const handleCopySplitLink = async () => {
    const url = `https://interpol.nix.ph/split/${booking.passCode}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (!legacyCopy(url)) {
        throw new Error('Copy failed');
      }
      announceCopy(true, url);
    } catch {
      const fallbackOk = legacyCopy(url);
      announceCopy(fallbackOk, url);
    }
  };

  const handleSavePass = () => {
    const summary = [
      'NIX VIP FAST-PASS — INTERPOL CEBU',
      `Pass Code: ${booking.passCode}`,
      `Booth: ${booking.tableName}`,
      `Date: ${booking.dateLabel} • 10:30 PM`,
      `Host: ${booking.guestName} (${booking.guestCount} Pax)`,
      `Escrow Paid: ${formatPHP(booking.deposit)}`,
      `Consumable Balance: ${formatPHP(remainingBalance)}`,
      `Promoter: ${booking.promoterHandle}`,
    ].join('\n');

    try {
      const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${booking.passCode}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to toast confirmation
    }
    onToast('VIP Pass saved & sent via SMS!', 'success');
  };

  return (
    <div className="absolute inset-0 z-40 bg-midnight flex flex-col overflow-hidden">
      <div className="shrink-0 px-4 py-3 border-b border-purple-500/20 bg-plum/90 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Nix VIP Pass • Active
        </span>
        <button
          type="button"
          onClick={onCloseToMap}
          className="text-xs font-semibold text-purple-300 hover:text-white underline"
        >
          Back to Floorplan
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
        {/* VIP Boarding Pass Card */}
        <div className="rounded-3xl vip-pass-card p-4 relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-fuchsia-500/20 blur-xl pointer-events-none" />

          <div className="flex items-start justify-between border-b border-purple-400/20 pb-3">
            <div>
              <span className="text-[10px] tracking-[0.22em] text-purple-300 font-bold uppercase">
                VIP FAST-PASS
              </span>
              <h2 className="font-display font-extrabold text-xl text-white mt-0.5">
                {booking.tableName.toUpperCase()}
              </h2>
              <p className="text-xs text-purple-200/80 mt-0.5">{booking.dateLabel} • 10:30 PM</p>
            </div>
            <div className="text-right">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30">
                ESCROW PAID
              </span>
              <p className="font-display font-extrabold text-sm text-white mt-1 tabular-nums">
                {formatPHP(booking.deposit)}
              </p>
            </div>
          </div>

          {/* High-Contrast White-Box Real Scannable QR Code (qrcode.react) */}
          <div className="my-3.5 flex items-center gap-3.5">
            <div className="bg-white p-2 rounded-xl shrink-0 shadow-lg">
              <QRCodeSVG
                value={booking.passCode}
                size={80}
                bgColor="#FFFFFF"
                fgColor="#07040F"
                level="M"
                title={`VIP Door QR Pass ${booking.passCode}`}
              />
            </div>
            <div className="space-y-1 text-xs min-w-0">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Primary Host
                </span>
                <span className="font-bold text-white truncate block">
                  {booking.guestName} ({booking.guestCount} Pax)
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Promoter
                </span>
                <span className="text-purple-300 font-semibold">{booking.promoterHandle}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Pass Code
                </span>
                <span className="font-mono text-[11px] text-purple-100">{booking.passCode}</span>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-dashed border-purple-400/25 flex items-center justify-between text-[11px] text-purple-200/80">
            <span className="inline-flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-purple-300" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5 3.5L8.6 7.4C9.65 7.05 10.8 6.85 12 6.85C13.2 6.85 14.35 7.05 15.4 7.4L19 3.5L19.6 11.4C19.85 12.2 20 13.05 20 13.95C20 18.1 16.4 20.5 12 20.5C7.6 20.5 4 18.1 4 13.95C4 13.05 4.15 12.2 4.4 11.4L5 3.5Z"
                  fill="#07040F"
                  stroke="#C084FC"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="M8.1 12.6L10.4 13.5L8.5 14.3L8.1 12.6Z" fill="#E9D5FF" />
                <path d="M15.9 12.6L13.6 13.5L15.5 14.3L15.9 12.6Z" fill="#E9D5FF" />
              </svg>
              <span>Verified by Nix</span>
            </span>
            <span className="font-bold text-white tabular-nums">
              Balance: {formatPHP(remainingBalance)}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleSavePass}
            className="py-2.5 px-3 rounded-xl bg-plum hover:bg-velvet border border-purple-500/30 text-xs font-bold text-white flex items-center justify-center gap-1.5"
          >
            <svg
              className="w-4 h-4 text-purple-300"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
              />
            </svg>
            <span>Save Pass</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={handleCopySplitLink}
              data-copied={copyStatus === 'copied' ? '' : undefined}
              data-failed={copyStatus === 'failed' ? '' : undefined}
              className="w-full py-2.5 px-3 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/40 text-xs font-bold text-purple-200 flex items-center justify-center gap-1.5"
            >
              {copyStatus === 'copied' ? (
                <svg
                  className="w-4 h-4 text-emerald-300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                  />
                </svg>
              )}
              <span>{copyStatus === 'copied' ? 'Copied!' : 'Split Link'}</span>
            </button>
            <span role="status" className="sr-only">
              {liveMessage}
            </span>
          </div>
        </div>

        {/* Interactive Split Tab with Friends */}
        <div className="rounded-2xl bg-plum border border-purple-500/25 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-white">Split Tab with Friends (GCash)</h3>
              <p className="text-[10px] text-purple-300/75">
                Tap a friend to simulate paying their share
              </p>
            </div>
            <span className="text-xs font-extrabold text-purple-300 tabular-nums">
              {paidCount}/{totalShares} Paid
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-midnight overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="space-y-1.5">
            {booking.splitShares.map((f, idx) => (
              <button
                key={f.id}
                type="button"
                disabled={f.isHost}
                onClick={() => onToggleSplitPaid(booking.passCode, idx)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-all text-left ${
                  f.paid
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-midnight/90 border-purple-500/20 text-purple-100 hover:border-purple-400/50 cursor-pointer'
                } ${f.isHost ? 'cursor-default' : ''}`}
              >
                <span className="font-medium">{f.name}</span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span>{formatPHP(f.share)}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${
                      f.paid
                        ? 'bg-emerald-500/25 text-emerald-300'
                        : 'bg-purple-500/25 text-purple-200'
                    }`}
                  >
                    {f.paid ? 'PAID' : 'TAP TO PAY'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
