'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import interpolLogoAsset from './assets/interpol-logo.png';
import nixLogoAsset from './assets/nix-logo.png';

const SPLASH_SESSION_KEY = 'nix_splash_seen';
const PULSE_DURATION_MS = 800;
const DONE_DURATION_MS = 1450;

type SplashPhase = 'pulse' | 'flying' | 'done';

const NixSplashContext = createContext<boolean>(false);

export function useNixSplashActive(): boolean {
  return useContext(NixSplashContext);
}

function shouldShowSplashNow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has('splash')) return true;
    return window.sessionStorage.getItem(SPLASH_SESSION_KEY) !== 'true';
  } catch {
    return false;
  }
}

function readSavedSplashBrandMode(): 'interpol' | 'nix' {
  if (typeof window === 'undefined') return 'interpol';
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('nix_demo_brand_mode:')) {
        if (window.localStorage.getItem(key) === 'nix') return 'nix';
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return 'interpol';
}

function resolveAssetSrc(asset: string | { src: string }): string {
  return typeof asset === 'string' ? asset : asset.src;
}

export function NixSplashIntro({ children }: { children?: ReactNode }) {
  const [phase, setPhase] = useState<SplashPhase>('pulse');
  const [brandMode, setBrandMode] = useState<'interpol' | 'nix'>('interpol');
  const [flightTarget, setFlightTarget] = useState<{
    dy: number;
    scale: number;
  }>({ dy: -260, scale: 0.45 });

  const splashLogoRef = useRef<HTMLImageElement | null>(null);

  // Immediately skip splash (0ms) on client if already seen in this tab session and ?splash is absent
  useLayoutEffect(() => {
    setBrandMode(readSavedSplashBrandMode());
    if (!shouldShowSplashNow()) {
      setPhase('done');
    }
  }, []);

  useEffect(() => {
    if (!shouldShowSplashNow()) {
      setPhase('done');
      return;
    }

    const flyTimer = window.setTimeout(() => {
      const splashEl = splashLogoRef.current;
      const headerLogoEl = document.querySelector<HTMLElement>('[data-header-logo]');
      const fallbackDy = Math.round(-(window.innerHeight / 2) + 48);

      if (splashEl && headerLogoEl) {
        const headerRect = headerLogoEl.getBoundingClientRect();
        const splashRect = splashEl.getBoundingClientRect();

        if (headerRect.width > 0 && splashRect.width > 0) {
          const dy = Math.round(headerRect.top + headerRect.height / 2 - window.innerHeight / 2);
          const scale = Math.max(0.28, Math.min(1.15, headerRect.width / splashRect.width));
          setFlightTarget({ dy, scale });
        } else {
          setFlightTarget({ dy: fallbackDy, scale: 0.45 });
        }
      } else {
        setFlightTarget({ dy: fallbackDy, scale: 0.45 });
      }

      setPhase('flying');
    }, PULSE_DURATION_MS);

    const doneTimer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, 'true');
      } catch {
        // Ignore storage access errors in restricted browsers
      }
      setPhase('done');
    }, DONE_DURATION_MS);

    return () => {
      window.clearTimeout(flyTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  const isSplashActive = phase !== 'done';
  const isFlying = phase === 'flying';

  return (
    <NixSplashContext.Provider value={isSplashActive}>
      {/* Live App Content Underneath */}
      <div className="w-full h-full flex items-center justify-center">{children}</div>

      {isSplashActive && (
        <>
          {/* LAYER A: Solid Backdrop (opacity-100 during 'pulse', fades out over 500ms during 'flying') */}
          <div
            aria-hidden="true"
            style={{ backgroundColor: '#07050f' }}
            className={`fixed inset-0 z-40 bg-[#07050f] transition-opacity duration-500 ease-out pointer-events-none ${
              isFlying ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* LAYER B: Full-Screen Centering Flex Container (Dead-Center x=50%, y=50%) */}
          <div
            aria-hidden="true"
            style={
              {
                '--flight-dy': `${flightTarget.dy}px`,
                '--flight-scale': `${flightTarget.scale.toFixed(4)}`,
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              } as CSSProperties
            }
            className="fixed inset-0 h-[100dvh] w-full z-50 pointer-events-none flex flex-col items-center justify-center overflow-hidden"
          >
            <style>{`
              @keyframes nixSplashPulseScale {
                0% {
                  opacity: 1;
                  transform: translate3d(0, 0, 0) scale(0.9);
                }
                38% {
                  opacity: 1;
                  transform: translate3d(0, 0, 0) scale(0.75);
                }
                72% {
                  opacity: 1;
                  transform: translate3d(0, 0, 0) scale(1.2);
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
              .nix-pulse-wrapper {
                animation: nixSplashPulseScale 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
                will-change: transform, opacity;
              }
              .nix-volumetric-globe {
                animation: nixVolumetricGlobeBurst 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
                will-change: transform, opacity;
              }
              .nix-subwoofer-ring-1 {
                animation: nixSubwooferRing 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.26s both;
                will-change: transform, opacity;
              }
              .nix-subwoofer-ring-2 {
                animation: nixSubwooferRing 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.38s both;
                will-change: transform, opacity;
              }
              .nix-gold-subtitle-in {
                animation: nixGoldSubtitleReveal 0.42s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
                will-change: transform, opacity;
              }
            `}</style>

            {/* OUTER FLIGHT WRAPPER: Controls ONLY the vertical slide & scale into [data-header-logo] */}
            <div
              style={{
                transform: isFlying
                  ? 'translate3d(0, var(--flight-dy), 0) scale(var(--flight-scale))'
                  : 'translate3d(0, 0, 0) scale(1)',
                transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'transform',
              }}
              className="relative flex flex-col items-center justify-center"
            >
              {/* INNER PULSE WRAPPER: Controls ONLY the initial bass-drop pulse (scale 0.75 -> 1.2 -> 1.0) */}
              <div className="nix-pulse-wrapper relative flex flex-col items-center justify-center">
                {/* Volumetric Glow + Dual Subwoofer Rings (Fade Out in 150ms on 'flying') */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ease-out ${
                    isFlying ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <span className="nix-volumetric-globe pointer-events-none absolute left-1/2 top-1/2 w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.72)_0%,rgba(168,85,247,0.58)_38%,rgba(124,58,237,0.28)_64%,transparent_76%)] blur-md" />
                  <span className="nix-subwoofer-ring-1 pointer-events-none absolute left-1/2 top-1/2 w-40 h-40 rounded-full border-2 border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.55)]" />
                  <span className="nix-subwoofer-ring-2 pointer-events-none absolute left-1/2 top-1/2 w-40 h-40 rounded-full border-2 border-purple-500/40 shadow-[0_0_32px_rgba(168,85,247,0.5)]" />
                </div>

                {/* Active Brand Logo Emblem (Interpol or NIX) */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={splashLogoRef}
                  src={
                    brandMode === 'nix'
                      ? resolveAssetSrc(nixLogoAsset)
                      : resolveAssetSrc(interpolLogoAsset)
                  }
                  alt={brandMode === 'nix' ? 'NIX Venue Intelligence' : 'Interpol'}
                  width={brandMode === 'nix' ? 144 : 256}
                  height={brandMode === 'nix' ? 188 : 116}
                  loading="eager"
                  decoding="sync"
                  className={`${
                    brandMode === 'nix' ? 'w-36 h-auto' : 'w-56 sm:w-64 h-auto'
                  } object-contain relative z-20 opacity-100 select-none pointer-events-none`}
                />

                {/* Brushed-Gold Hairline Divider + "POWERED BY NIX" Subtitle (Fades Out in 150ms on 'flying') */}
                <div
                  className={`absolute top-full mt-3 flex flex-col items-center gap-2 transition-opacity duration-150 ease-out ${
                    isFlying ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <div className="nix-gold-subtitle-in flex items-center justify-center gap-2 w-44">
                    <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-amber-300/65" />
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.75)]" />
                    <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-amber-300/65" />
                  </div>
                  <p className="nix-gold-subtitle-in font-sans text-[11px] sm:text-xs font-medium tracking-[0.28em] text-amber-300/90 uppercase whitespace-nowrap select-none">
                    POWERED BY NIX
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </NixSplashContext.Provider>
  );
}
