'use client';

import { useEffect, useRef, useState } from 'react';
import { formatPHP } from '@/lib/mock-data';
import type {
  ConfirmedBooking,
  DoorScanResult,
  FloorplanTable,
  PromoterRecord,
  StaffTab,
} from '@/lib/types';

interface StaffTerminalProps {
  tables: FloorplanTable[];
  promoters: PromoterRecord[];
  activeBooking: ConfirmedBooking | null;
  venueId: string;
  onCycleTableStatus: (tableCode: string) => void;
  onTriggerFomo: () => void;
  onBookingCheckedIn: (
    passCode: string,
    checkedInAt: string,
    scanCount: number,
    serverName?: string | null
  ) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warn') => void;
}

export function StaffTerminal({
  tables,
  promoters,
  activeBooking,
  venueId,
  onCycleTableStatus,
  onTriggerFomo,
  onBookingCheckedIn,
  onToast,
}: StaffTerminalProps) {
  const [staffTab, setStaffTab] = useState<StaffTab>('floor');
  const [scanResult, setScanResult] = useState<DoorScanResult | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanningApi, setScanningApi] = useState(false);
  const qrInstanceRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const activeTables = tables.filter((t) => t.status === 'booked' || t.status === 'seated');
  const grossMin = activeTables.reduce((s, t) => s + t.minSpend, 0);
  const escrow = activeTables.reduce((s, t) => s + t.deposit, 0);

  const stopCamera = async () => {
    const inst = qrInstanceRef.current;
    qrInstanceRef.current = null;
    setCameraActive(false);
    if (inst) {
      try {
        await inst.stop();
        inst.clear();
      } catch {
        // Ignore teardown errors when camera stream already closed
      }
    }
  };

  // Tear down camera whenever leaving the scanner tab
  useEffect(() => {
    if (staffTab !== 'scanner' && cameraActive) {
      void stopCamera();
    }
  }, [staffTab, cameraActive]);

  // Dynamically import and start html5-qrcode strictly inside a client-side useEffect
  useEffect(() => {
    if (typeof window === 'undefined' || !cameraActive || staffTab !== 'scanner') {
      return;
    }

    let cancelled = false;

    const initCamera = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;

        const container = document.getElementById('nix-qr-reader');
        if (!container) return;

        const scanner = new Html5Qrcode('nix-qr-reader');
        qrInstanceRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 170, height: 170 } },
          (decodedText) => {
            const now = Date.now();
            if (
              lastDecodedRef.current.code === decodedText &&
              now - lastDecodedRef.current.at < 2500
            ) {
              return;
            }
            lastDecodedRef.current = { code: decodedText, at: now };
            void stopCamera();
            void verifyPassWithApi(decodedText);
          },
          () => {
            // Frame had no QR code; continue scanning silently
          }
        );
      } catch (err) {
        if (cancelled) return;
        setCameraActive(false);
        setCameraError(
          err instanceof Error
            ? 'Camera permission unavailable — use manual pass code or quick triggers below.'
            : 'Unable to start camera.'
        );
      }
    };

    void initCamera();

    return () => {
      cancelled = true;
      const inst = qrInstanceRef.current;
      qrInstanceRef.current = null;
      if (inst) {
        inst
          .stop()
          .then(() => inst.clear())
          .catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive, staffTab]);

  const verifyPassWithApi = async (
    passCode: string,
    forceMode?: 'valid' | 'duplicate'
  ) => {
    setScanningApi(true);
    try {
      const res = await fetch('/api/door/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId,
          passCode,
          forceMode,
          fallbackBooking: activeBooking
            ? {
                passCode: activeBooking.passCode,
                tableName: activeBooking.tableName,
                guestName: activeBooking.guestName,
                guestCount: activeBooking.guestCount,
                eventNightSlug: activeBooking.eventNightSlug,
                tableId: activeBooking.tableId,
              }
            : null,
        }),
      });
      const data = (await res.json()) as DoorScanResult;
      setScanResult(data);

      if (data.status === 'valid' && data.checkedInAt) {
        onBookingCheckedIn(data.passCode, data.checkedInAt, data.scanCount ?? 1, data.serverName);
      }
    } catch {
      onToast('Door scanner request failed.', 'warn');
    } finally {
      setScanningApi(false);
    }
  };

  const startCameraScanner = () => {
    setCameraError('');
    setScanResult(null);
    setCameraActive(true);
  };

  const handleSimulate = (type: 'valid' | 'duplicate') => {
    const code = activeBooking?.passCode || 'INT-CEB-8842';
    void verifyPassWithApi(code, type);
  };

  const handleManualVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const target = manualCode.trim() || activeBooking?.passCode || 'INT-CEB-8842';
    void verifyPassWithApi(target);
  };

  const formattedCheckinTime = scanResult?.checkedInAt
    ? new Date(scanResult.checkedInAt).toLocaleTimeString('en-PH', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : '11:14 PM';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Compact KPI Strip (shrink-0) */}
      <div className="shrink-0 px-3.5 py-2 border-b border-purple-500/15 bg-plum/70 grid grid-cols-3 gap-2 tabular-nums">
        <div className="rounded-xl bg-midnight/80 border border-purple-500/20 px-2.5 py-1.5">
          <span className="text-[9px] uppercase text-purple-300/70 block">VIP Min.</span>
          <span className="font-display font-extrabold text-xs text-white">
            {formatPHP(grossMin)}
          </span>
        </div>
        <div className="rounded-xl bg-midnight/80 border border-purple-500/20 px-2.5 py-1.5">
          <span className="text-[9px] uppercase text-purple-300/70 block">GCash Escrow</span>
          <span className="font-display font-extrabold text-xs text-purple-300">
            {formatPHP(escrow)}
          </span>
        </div>
        <div className="rounded-xl bg-midnight/80 border border-purple-500/20 px-2.5 py-1.5">
          <span className="text-[9px] uppercase text-purple-300/70 block">Booked</span>
          <span className="font-display font-extrabold text-xs text-emerald-400">
            {activeTables.length} / {tables.length}
          </span>
        </div>
      </div>

      {/* Staff Tab 1: Live Floorplan Control */}
      {staffTab === 'floor' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="shrink-0 px-3.5 pt-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-purple-200">
              Tap booth to cycle status
            </span>
            <button
              type="button"
              onClick={onTriggerFomo}
              className="px-2.5 py-1 rounded-lg bg-purple-600/25 border border-purple-400/40 text-[10px] font-bold text-purple-200 hover:bg-purple-600/40"
            >
              + FOMO Hold
            </button>
          </div>
          <div className="flex-1 min-h-0 w-full flex items-center justify-center p-2 overflow-hidden">
            <svg
              viewBox="0 0 360 450"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Live Mezzanine VIP floorplan control"
              className="max-h-full max-w-full w-auto h-full select-none"
            >
              <rect
                x="6"
                y="6"
                width="348"
                height="438"
                rx="18"
                fill="#090612"
                stroke="rgba(168,85,247,0.24)"
                strokeWidth="1.5"
              />
              <rect
                x="14"
                y="14"
                width="332"
                height="422"
                rx="12"
                fill="#0D0919"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
              {/* DJ Booth */}
              <path
                d="M 104 20 L 178 20 L 178 56 L 164 68 L 118 68 L 104 56 Z"
                fill="#140B29"
                stroke="#A855F7"
                strokeWidth="1.5"
              />
              <text
                x="141"
                y="50"
                textAnchor="middle"
                fill="#E9D5FF"
                fontSize="10"
                fontWeight="800"
                letterSpacing="2"
              >
                DJ
              </text>
              {/* Landmarks */}
              <rect x="272" y="20" width="70" height="44" rx="6" fill="#120C22" stroke="rgba(148,163,184,0.22)" />
              <text x="307" y="45" textAnchor="middle" fill="rgba(203,213,225,0.65)" fontSize="7.5" fontWeight="700">FEMALE CR</text>
              <line x1="236" y1="84" x2="236" y2="396" stroke="rgba(251,191,36,0.48)" strokeWidth="1.4" />
              <text x="251" y="232" textAnchor="middle" fill="rgba(233,213,255,0.5)" fontSize="8.5" fontWeight="800" letterSpacing="2.2" transform="rotate(90 251 232)">MEZZANINE</text>
              <rect x="264" y="374" width="31" height="54" rx="5" fill="#150E26" stroke="rgba(251,191,36,0.42)" />
              <text x="279.5" y="404" textAnchor="middle" fill="#FDE68A" fontSize="8" fontWeight="800">BAR</text>
              <rect x="301" y="382" width="41" height="48" rx="6" fill="#120C22" stroke="rgba(148,163,184,0.22)" />
              <text x="321.5" y="409" textAnchor="middle" fill="rgba(203,213,225,0.65)" fontSize="7" fontWeight="700">MALE CR</text>
              <rect x="22" y="354" width="48" height="76" rx="6" fill="#120C22" stroke="rgba(251,191,36,0.34)" />
              <text x="46" y="420" textAnchor="middle" fill="rgba(226,232,240,0.7)" fontSize="7.5" fontWeight="800">STAIRS</text>
              <text x="160" y="420" textAnchor="middle" fill="rgba(226,232,240,0.6)" fontSize="8.2" fontWeight="800" letterSpacing="2">WALK WAY</text>
              <image
                href="/interpol-logo.png"
                x="52"
                y="198"
                width="148"
                height="60"
                preserveAspectRatio="xMidYMid meet"
                opacity="0.35"
                aria-label="Interpol"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              />

              <g>
                {tables.map((t) => {
                  const isOwners = t.id === "OWNER'S TABLE";
                  let fill = 'rgba(139, 92, 246, 0.18)';
                  let stroke = '#A855F7';
                  let label = 'OPEN';
                  if (t.status === 'held') {
                    fill = 'rgba(245, 158, 11, 0.2)';
                    stroke = '#F59E0B';
                    label = 'HELD';
                  } else if (t.status === 'booked') {
                    fill = 'rgba(16, 185, 129, 0.2)';
                    stroke = '#10B981';
                    label = 'BOOKED';
                  } else if (t.status === 'seated') {
                    fill = 'rgba(59, 130, 246, 0.22)';
                    stroke = '#3B82F6';
                    label = 'SEATED';
                  }

                  return (
                    <g
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${t.name} currently ${label}. Activate to cycle status.`}
                      onClick={() => onCycleTableStatus(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onCycleTableStatus(t.id);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={t.x}
                        y={t.y}
                        width={t.w}
                        height={t.h}
                        rx="9"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth="1.6"
                      />
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + t.h / 2 - 2}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={isOwners ? '8.5' : '10.5'}
                        fontWeight="800"
                      >
                        {t.id}
                      </text>
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + t.h / 2 + 10}
                        textAnchor="middle"
                        fill={stroke}
                        fontSize="8"
                        fontWeight="700"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        </div>
      )}

      {/* Staff Tab 2: Bouncer Door QR Scanner (html5-qrcode + Manual + Quick Sim) */}
      {staffTab === 'scanner' && (
        <div className="flex-1 min-h-0 flex flex-col justify-between p-4 gap-2.5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <h2 className="font-display font-extrabold text-sm text-white">
                Velvet Rope QR Scanner
              </h2>
              <p className="text-[11px] text-purple-300/75">
                2-second high-contrast bouncer verification
              </p>
            </div>
            <button
              type="button"
              onClick={() => (cameraActive ? void stopCamera() : void startCameraScanner())}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[10px] font-bold border transition-all ${
                cameraActive
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  : 'bg-purple-600/25 border-purple-400/40 text-purple-100 hover:bg-purple-600/40'
              }`}
            >
              {cameraActive ? 'Stop Cam' : 'Live Cam'}
            </button>
          </div>

          {/* Camera Feed or High-Contrast Verification Box */}
          {cameraActive ? (
            <div className="relative flex-1 min-h-0 rounded-3xl border-2 border-purple-400/45 bg-black overflow-hidden flex items-center justify-center">
              <div id="nix-qr-reader" className="w-full h-full" />
            </div>
          ) : scanResult?.status === 'valid' ? (
            <div className="rounded-3xl border-2 border-emerald-300 bg-emerald-500 text-midnight p-5 flex-1 min-h-0 flex flex-col items-center justify-center text-center shadow-2xl shadow-emerald-500/30">
              <div className="w-12 h-12 rounded-full bg-midnight/15 flex items-center justify-center mb-2">
                <svg
                  className="w-8 h-8 text-midnight"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-widest opacity-80">
                ACCESS GRANTED
              </span>
              <h3 className="font-display font-extrabold text-xl mt-0.5">
                VALID — {(scanResult.tableName || 'VIP BOOTH').toUpperCase()}
              </h3>
              <p className="font-bold text-xs mt-1">
                {scanResult.guestName} • {scanResult.guestCount} GUESTS
              </p>
              <span className="font-mono text-[10px] mt-1 opacity-75">{scanResult.passCode}</span>
            </div>
          ) : scanResult?.status === 'duplicate' || scanResult?.status === 'invalid' ? (
            <div className="rounded-3xl border-2 border-rose-300 bg-rose-600 text-white p-5 flex-1 min-h-0 flex flex-col items-center justify-center text-center shadow-2xl shadow-rose-600/30">
              <div className="w-12 h-12 rounded-full bg-black/20 flex items-center justify-center mb-2">
                <svg
                  className="w-8 h-8 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-widest opacity-90">
                {scanResult.status === 'duplicate' ? 'SCREENSHOT ALERT' : 'INVALID PASS'}
              </span>
              <h3 className="font-display font-extrabold text-xl mt-0.5">
                {scanResult.status === 'duplicate' ? 'ALREADY CHECKED IN' : 'PASS NOT FOUND'}
              </h3>
              <p className="font-semibold text-xs mt-1">
                {scanResult.status === 'duplicate'
                  ? `Pass ${scanResult.passCode} scanned at ${formattedCheckinTime}`
                  : scanResult.message}
              </p>
            </div>
          ) : (
            <div className="rounded-3xl border-2 border-dashed border-purple-400/35 bg-plum/80 p-5 flex-1 min-h-0 flex flex-col items-center justify-center text-center transition-all">
              <svg
                className="w-11 h-11 text-purple-400 mb-2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
                />
              </svg>
              <p className="text-xs font-semibold text-purple-100">
                Ready to scan guest VIP pass
              </p>
              <p className="text-[11px] text-purple-300/65 mt-0.5">
                {cameraError || 'Tap Live Cam, enter INT-CEB-XXXX, or test below'}
              </p>
            </div>
          )}

          {/* Manual Pass Verification Bar */}
          <form onSubmit={handleManualVerify} className="flex gap-1.5 shrink-0">
            <label htmlFor="manual-pass-code" className="sr-only">
              Enter pass code
            </label>
            <input
              id="manual-pass-code"
              type="text"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={activeBooking?.passCode || 'INT-CEB-8842'}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-plum border border-purple-500/25 text-xs font-mono text-white placeholder-purple-400/45 focus:outline-none focus:border-purple-400"
            />
            <button
              type="submit"
              disabled={scanningApi}
              className="px-3 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/40 text-[11px] font-bold text-white"
            >
              Verify
            </button>
          </form>

          {/* Instant Simulation Triggers */}
          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              disabled={scanningApi}
              onClick={() => handleSimulate('valid')}
              className="py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-midnight font-display font-extrabold text-xs shadow-lg shadow-emerald-500/20"
            >
              Scan Valid Pass
            </button>
            <button
              type="button"
              disabled={scanningApi}
              onClick={() => handleSimulate('duplicate')}
              className="py-3 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 font-display font-bold text-xs"
            >
              Simulate Duplicate
            </button>
          </div>
        </div>
      )}

      {/* Staff Tab 3: Promoter Commission Tracker */}
      {staffTab === 'promoters' && (
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xs text-white uppercase tracking-wider">
              Tonight&apos;s Promoter Attribution
            </h2>
            <span className="text-[10px] text-purple-300">10% Auto-Commission</span>
          </div>

          <div className="space-y-2">
            {promoters.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl bg-plum border border-purple-500/20 p-3 flex items-center justify-between"
              >
                <div>
                  <span className="font-bold text-xs text-white block">{p.name}</span>
                  <span className="font-mono text-[10px] text-purple-300/75">
                    ?ref={p.refCode} • {p.tables} booths
                  </span>
                </div>
                <div className="text-right tabular-nums">
                  <span className="font-bold text-xs text-white block">{formatPHP(p.volume)}</span>
                  <span className="text-[10px] font-bold text-purple-300">
                    +{formatPHP(p.volume * p.commissionRate)} cut
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Staff Bottom Sub-Nav (shrink-0) */}
      <nav
        aria-label="Staff operations tabs"
        className="shrink-0 grid grid-cols-3 border-t border-purple-500/20 bg-plum"
      >
        {(
          [
            { id: 'floor', label: 'Floorplan' },
            { id: 'scanner', label: 'Door QR' },
            { id: 'promoters', label: 'Promoters' },
          ] as const
        ).map((item) => {
          const active = staffTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setStaffTab(item.id)}
              className={`py-2.5 text-xs border-t-2 transition-colors ${
                active
                  ? 'font-bold text-white bg-purple-600/25 border-purple-400'
                  : 'font-semibold text-purple-300/70 hover:text-white border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
