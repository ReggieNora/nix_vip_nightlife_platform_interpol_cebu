'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface DoorScanResponse {
  status: 'valid' | 'duplicate' | 'invalid';
  passCode?: string;
  tableCode?: string;
  tableName?: string;
  guestName?: string;
  guestCount?: number;
  checkedInAt?: string | null;
  scanCount?: number;
  message?: string;
}

interface StaffQrScannerViewProps {
  venueId: string;
  venueName: string;
  onExit: () => void;
}

export function StaffQrScannerView({
  venueId,
  venueName,
  onExit,
}: StaffQrScannerViewProps) {
  const [cameraActive, setCameraActive] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanResult, setScanResult] = useState<DoorScanResponse | null>(null);

  const qrInstanceRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const stopCamera = useCallback(async () => {
    const inst = qrInstanceRef.current;
    qrInstanceRef.current = null;
    if (inst) {
      try {
        await inst.stop();
        inst.clear();
      } catch {
        // Ignore stop errors if already stopped
      }
    }
  }, []);

  const verifyCode = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim();
      if (!clean || verifying) return;
      setVerifying(true);
      await stopCamera();
      setCameraActive(false);

      try {
        const res = await fetch('/api/door/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ venueId, code: clean }),
        });
        const data = (await res.json()) as DoorScanResponse;
        setScanResult(data);
      } catch {
        setScanResult({
          status: 'invalid',
          passCode: clean,
          message: 'Network error verifying QR code.',
        });
      } finally {
        setVerifying(false);
      }
    },
    [stopCamera, venueId, verifying]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !cameraActive || scanResult) {
      return;
    }

    let cancelled = false;

    const initCamera = async () => {
      setCameraError(null);
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;

        const el = document.getElementById('staff-door-qr-reader');
        if (!el) return;

        const scanner = new Html5Qrcode('staff-door-qr-reader');
        qrInstanceRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 210, height: 210 } },
          (decodedText) => {
            const now = Date.now();
            if (
              lastDecodedRef.current.code === decodedText &&
              now - lastDecodedRef.current.at < 2500
            ) {
              return;
            }
            lastDecodedRef.current = { code: decodedText, at: now };
            void verifyCode(decodedText);
          },
          () => {
            // Frame had no QR code; continue scanning
          }
        );
      } catch {
        if (cancelled) return;
        setCameraActive(false);
        setCameraError(
          'Rear camera unavailable — enter Booking ID or Pass Code manually below.'
        );
      }
    };

    void initCamera();

    return () => {
      cancelled = true;
      void stopCamera();
    };
  }, [cameraActive, scanResult, stopCamera, verifyCode]);

  const handleScanNext = () => {
    setScanResult(null);
    setManualCode('');
    lastDecodedRef.current = { code: '', at: 0 };
    setCameraActive(true);
  };

  const formattedCheckedInTime = (() => {
    if (!scanResult?.checkedInAt) return '';
    try {
      return new Date(scanResult.checkedInAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  return (
    <main className="relative h-[100dvh] w-full max-w-[430px] bg-[#090512] flex flex-col overflow-hidden text-white">
      {/* Top Bar: Venue Name + Subtle Exit / Switch User */}
      <header className="shrink-0 px-4 pt-4 pb-3 border-b border-purple-400/20 flex items-center justify-between gap-3 bg-[#0D071B]/90 backdrop-blur-xl">
        <div className="min-w-0">
          <span className="text-[9.5px] font-extrabold uppercase tracking-[0.22em] text-emerald-300 block">
            Door QR Scanner
          </span>
          <h1 className="font-display font-extrabold text-sm text-white truncate">
            {venueName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void stopCamera();
            onExit();
          }}
          className="shrink-0 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-purple-100 cursor-pointer transition-colors"
        >
          Exit / Switch User
        </button>
      </header>

      {/* Main Scanner Stage */}
      <div className="flex-1 min-h-0 flex flex-col justify-between p-4 gap-4 overflow-y-auto">
        {scanResult ? (
          /* Full-Card Confirmation Result (GREEN / AMBER / RED) */
          <div className="flex-1 flex flex-col items-center justify-center">
            <div
              className={`w-full rounded-2xl border p-6 text-center space-y-4 shadow-2xl ${
                scanResult.status === 'valid'
                  ? 'bg-emerald-950/80 border-emerald-400/70 shadow-[0_0_56px_rgba(16,185,129,0.28)]'
                  : scanResult.status === 'duplicate'
                    ? 'bg-amber-950/80 border-amber-400/75 shadow-[0_0_56px_rgba(245,158,11,0.28)]'
                    : 'bg-rose-950/80 border-rose-400/70 shadow-[0_0_56px_rgba(244,63,94,0.25)]'
              }`}
            >
              <div
                className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center border-2 ${
                  scanResult.status === 'valid'
                    ? 'bg-emerald-500/20 border-emerald-300 text-emerald-300'
                    : scanResult.status === 'duplicate'
                      ? 'bg-amber-500/20 border-amber-300 text-amber-300'
                      : 'bg-rose-500/20 border-rose-300 text-rose-300'
                }`}
              >
                {scanResult.status === 'valid' ? (
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : scanResult.status === 'duplicate' ? (
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  </svg>
                ) : (
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                )}
              </div>

              <div>
                <span
                  className={`text-xs font-extrabold uppercase tracking-[0.24em] block ${
                    scanResult.status === 'valid'
                      ? 'text-emerald-300'
                      : scanResult.status === 'duplicate'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  {scanResult.status === 'valid'
                    ? 'CHECKED IN'
                    : scanResult.status === 'duplicate'
                      ? 'ALREADY CHECKED IN'
                      : 'INVALID / NOT FOUND'}
                </span>

                {scanResult.status !== 'invalid' ? (
                  <>
                    <h2 className="font-display font-extrabold text-2xl text-white mt-1.5">
                      {scanResult.guestName || 'VIP Guest'}
                    </h2>
                    <p className="text-sm font-bold text-purple-100 mt-1">
                      {scanResult.tableName || scanResult.tableCode || 'VIP Table'}
                      {scanResult.guestCount ? ` • ${scanResult.guestCount} Guests` : ''}
                    </p>
                    {formattedCheckedInTime && (
                      <p className="text-xs text-white/75 mt-1.5">
                        {scanResult.status === 'duplicate'
                          ? `Checked in earlier at ${formattedCheckedInTime}`
                          : `Arrived at ${formattedCheckedInTime}`}
                      </p>
                    )}
                    {scanResult.passCode && (
                      <span className="mt-2 inline-block px-2.5 py-1 rounded-md bg-black/30 border border-white/15 font-mono text-[11px] text-white/80">
                        {scanResult.passCode}
                      </span>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-rose-100/85 mt-2">
                    {scanResult.message || 'Unrecognized QR code or wrong venue.'}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleScanNext}
                className="w-full py-3.5 rounded-xl bg-white text-[#090512] font-display font-extrabold text-xs uppercase tracking-[0.18em] hover:bg-purple-100 active:scale-[0.98] transition-all cursor-pointer"
              >
                Scan Next
              </button>
            </div>
          </div>
        ) : (
          /* Active Camera Viewfinder + Manual Fallback */
          <>
            <div className="flex-1 flex flex-col items-center justify-center gap-3">
              <div className="relative w-full aspect-square max-w-[320px] rounded-2xl overflow-hidden bg-[#120A24] border border-purple-400/35 shadow-[0_0_40px_rgba(139,92,246,0.2)] flex items-center justify-center">
                <div id="staff-door-qr-reader" className="w-full h-full" />
                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-3 bg-[#120A24]">
                    <p className="text-xs text-purple-200/80 leading-relaxed">
                      {cameraError || 'Camera paused.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCameraActive(true)}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer"
                    >
                      Enable Camera
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-purple-200/70 text-center">
                Point rear camera at the guest&apos;s VIP Entry QR pass
              </p>
            </div>

            {/* Manual Fallback Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verifyCode(manualCode);
              }}
              className="shrink-0 rounded-xl bg-[#120A24] border border-purple-400/25 p-3 space-y-2"
            >
              <label
                htmlFor="manual-qr-code-input"
                className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-purple-300/80 block"
              >
                Enter Booking ID / Code manually
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="manual-qr-code-input"
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="INT-CEB-1234 or NIX-..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/30 text-xs font-mono text-white placeholder:text-purple-300/40"
                />
                <button
                  type="submit"
                  disabled={!manualCode.trim() || verifying}
                  className="shrink-0 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#04140D] font-display font-extrabold text-xs uppercase tracking-wider cursor-pointer"
                >
                  {verifying ? '...' : 'Verify'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
