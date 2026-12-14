'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const SPLASH_SESSION_KEY = 'nix_splash_seen';
const STAGE_DOCK_START_MS = 850;
const STAGE_REVEAL_START_MS = 1300;
const SPLASH_UNMOUNT_MS = 1580;

type SplashPhase = 'pulse' | 'docking' | 'revealing';

function shouldForceSplashFromUrl(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('splash') === '1';
  } catch {
    return false;
  }
}

function hasSeenSplashInSession(): boolean {
  try {
    return window.sessionStorage.getItem(SPLASH_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function NixSplashIntro({ children }: { children?: ReactNode }) {
  const [shouldShowSplash, setShouldShowSplash] = useState(true);
  const [phase, setPhase] = useState<SplashPhase>('pulse');
  const [isSplashComplete, setIsSplashComplete] = useState(false);
  const [dockTarget, setDockTarget] = useState<{
    x: number;
    y: number;
    scale: number;
  }>({ x: 0, y: -260, scale: 0.72 });

  const splashLogoRef = useRef<HTMLImageElement | null>(null);

  // Skip immediately (0ms) on mount if already seen in this tab session and ?splash=1 is absent
  useLayoutEffect(() => {
    if (!shouldForceSplashFromUrl() && hasSeenSplashInSession()) {
      setShouldShowSplash(false);
      setIsSplashComplete(true);
    }
  }, []);

  // Measure the real header /interpol-logo.png slot so the splash logo docks pixel-accurately
  useEffect(() => {
    if (!shouldShowSplash) return;

    const measureHeaderSlot = () => {
      const splashEl = splashLogoRef.current;
      if (!splashEl) return;

      const candidates = Array.from(
        document.querySelectorAll<HTMLImageElement>('img[src="/interpol-logo.png"]')
      ).filter((el) => el.dataset.nixSplashLogo !== 'true');

      const headerImg =
        candidates.find((el) => Boolean(el.closest('header'))) ?? candidates[0] ?? null;

      if (!headerImg) return;

      const targetRect = headerImg.getBoundingClientRect();
      const splashRect = splashEl.getBoundingClientRect();
      if (targetRect.width <= 0 || splashRect.width <= 0) return;

      const targetCenterX = targetRect.left + targetRect.width / 2;
      const targetCenterY = targetRect.top + targetRect.height / 2;
      const splashCenterX = splashRect.left + splashRect.width / 2;
      const splashCenterY = splashRect.top + splashRect.height / 2;

      setDockTarget({
        x: Math.round(targetCenterX - splashCenterX),
        y: Math.round(targetCenterY - splashCenterY),
        scale: Math.max(0.32, Math.min(1.15, targetRect.width / splashRect.width)),
      });
    };

    const rafId = window.requestAnimationFrame(measureHeaderSlot);
    const retryTimer = window.setTimeout(measureHeaderSlot, 120);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(retryTimer);
    };
  }, [shouldShowSplash]);

  useEffect(() => {
    if (!shouldShowSplash) {
      setIsSplashComplete(true);
      return;
    }

    if (!shouldForceSplashFromUrl() && hasSeenSplashInSession()) {
      setShouldShowSplash(false);
      setIsSplashComplete(true);
      return;
    }

    const dockTimer = window.setTimeout(() => {
      setPhase('docking');
    }, STAGE_DOCK_START_MS);

    const revealTimer = window.setTimeout(() => {
      setPhase('revealing');
      setIsSplashComplete(true);
    }, STAGE_REVEAL_START_MS);

    const unmountTimer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, 'true');
      } catch {
        // Ignore storage access errors in restricted browsers
      }
      setShouldShowSplash(false);
      setIsSplashComplete(true);
    }, SPLASH_UNMOUNT_MS);

    return () => {
      window.clearTimeout(dockTimer);
      window.clearTimeout(revealTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [shouldShowSplash]);

  const isDockingOrRevealing = phase === 'docking' || phase === 'revealing';
  const isRevealing = phase === 'revealing';

  return (
    <>
      <div
        aria-hidden={!isSplashComplete}
        className={`w-full h-full flex items-center justify-center transition-all duration-300 ease-out will-change-transform ${
          isSplashComplete
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {children}
      </div>

      {shouldShowSplash && (
        <div
          aria-hidden={isRevealing}
          style={
            {
              '--target-header-x': `${dockTarget.x}px`,
              '--target-header-y': `${dockTarget.y}px`,
              '--target-header-scale': `${dockTarget.scale.toFixed(4)}`,
            } as CSSProperties
          }
          className={`fixed inset-0 z-50 bg-[#07050f] flex items-center justify-center overflow-hidden transition-opacity duration-300 ease-out ${
            isRevealing ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <style>{`
            @keyframes nixCinematicLogoPulse {
              0% {
                opacity: 0;
                transform: translate3d(0, 0, 0) scale(0.85);
              }
              40% {
                opacity: 1;
                transform: translate3d(0, 0, 0) scale(0.65);
              }
              72% {
                opacity: 1;
                transform: translate3d(0, 0, 0) scale(1.24);
              }
              100% {
                opacity: 1;
                transform: translate3d(0, 0, 0) scale(1);
              }
            }
            @keyframes nixVolumetricGlobeBurst {
              0% {
                opacity: 0.2;
                transform: translate3d(-50%, -50%, 0) scale(0.3);
              }
              38% {
                opacity: 0.65;
                transform: translate3d(-50%, -50%, 0) scale(0.55);
              }
              72% {
                opacity: 1;
                transform: translate3d(-50%, -50%, 0) scale(2.35);
              }
              100% {
                opacity: 0.35;
                transform: translate3d(-50%, -50%, 0) scale(2.8);
              }
            }
            @keyframes nixSubwooferRing {
              0% {
                opacity: 0.9;
                transform: translate3d(-50%, -50%, 0) scale(0.2);
              }
              100% {
                opacity: 0;
                transform: translate3d(-50%, -50%, 0) scale(3.2);
              }
            }
            @keyframes nixGoldSubtitleReveal {
              0% {
                opacity: 0;
                transform: translate3d(0, 6px, 0);
              }
              100% {
                opacity: 1;
                transform: translate3d(0, 0, 0);
              }
            }
            .nix-cinematic-logo {
              animation: nixCinematicLogoPulse 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards;
              will-change: transform, opacity;
            }
            .nix-volumetric-globe {
              animation: nixVolumetricGlobeBurst 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards;
              will-change: transform, opacity;
            }
            .nix-subwoofer-ring-1 {
              animation: nixSubwooferRing 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.28s both;
              will-change: transform, opacity;
            }
            .nix-subwoofer-ring-2 {
              animation: nixSubwooferRing 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.4s both;
              will-change: transform, opacity;
            }
            .nix-gold-subtitle-in {
              animation: nixGoldSubtitleReveal 0.45s cubic-bezier(0.16, 1, 0.3, 1) 0.22s both;
              will-change: transform, opacity;
            }
          `}</style>

          <div className="relative flex flex-col items-center justify-center">
            {/* Stage 2 Flying Container: Glides & Scales Smoothly into Header Slot */}
            <div
              style={{
                transform: isDockingOrRevealing
                  ? 'translate3d(var(--target-header-x), var(--target-header-y), 0) scale(var(--target-header-scale))'
                  : 'translate3d(0, 0, 0) scale(1)',
              }}
              className="relative inline-flex items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
            >
              {/* Volumetric Glow + Dual Subwoofer Rings (Fade Out on Stage 2) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ease-out ${
                  isDockingOrRevealing ? 'opacity-0' : 'opacity-100'
                }`}
              >
                <span className="nix-volumetric-globe pointer-events-none absolute left-1/2 top-[22%] w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.72)_0%,rgba(168,85,247,0.58)_38%,rgba(124,58,237,0.28)_64%,transparent_76%)] blur-md" />
                <span className="nix-subwoofer-ring-1 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.55)]" />
                <span className="nix-subwoofer-ring-2 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-purple-500/40 shadow-[0_0_32px_rgba(168,85,247,0.5)]" />
              </div>

              {/* Exact White Interpol Emblem (Stage 1 Bass-Drop Pulse) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={splashLogoRef}
                data-nix-splash-logo="true"
                src="/interpol-logo.png"
                alt="Interpol"
                className="nix-cinematic-logo w-56 sm:w-72 h-auto object-contain relative z-10 select-none pointer-events-none"
              />
            </div>

            {/* Restored Brushed-Gold Hairline Divider + "POWERED BY NIX" Subtitle (Fades Out on Stage 2) */}
            <div
              className={`mt-5 flex flex-col items-center gap-2.5 transition-opacity duration-200 ease-out ${
                isDockingOrRevealing ? 'opacity-0' : 'opacity-100'
              }`}
            >
              <div className="nix-gold-subtitle-in flex items-center justify-center gap-2 w-44">
                <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-amber-300/65" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.75)]" />
                <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-amber-300/65" />
              </div>
              <p className="nix-gold-subtitle-in font-sans text-[11px] sm:text-xs font-medium tracking-[0.28em] text-amber-300/90 uppercase select-none">
                POWERED BY NIX
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
