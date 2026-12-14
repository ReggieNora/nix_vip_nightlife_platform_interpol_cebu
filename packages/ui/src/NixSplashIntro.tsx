'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const SPLASH_SESSION_KEY = 'nix_splash_seen';
const PULSE_DURATION_MS = 850;
const DONE_DURATION_MS = 1400;

type SplashPhase = 'pulse' | 'flying' | 'done';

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
  const [phase, setPhase] = useState<SplashPhase>('pulse');
  const [flyTransform, setFlyTransform] = useState<{
    deltaX: number;
    deltaY: number;
    targetScale: number;
  } | null>(null);

  const splashLogoRef = useRef<HTMLImageElement | null>(null);

  // Skip immediately (0ms) on mount if already seen in this tab session and ?splash=1 is absent
  useLayoutEffect(() => {
    if (!shouldForceSplashFromUrl() && hasSeenSplashInSession()) {
      setPhase('done');
    }
  }, []);

  useEffect(() => {
    if (phase === 'done') return;

    if (!shouldForceSplashFromUrl() && hasSeenSplashInSession()) {
      setPhase('done');
      return;
    }

    const flyTimer = window.setTimeout(() => {
      const splashEl = splashLogoRef.current;
      const headerLogoEl = document.querySelector<HTMLElement>('[data-header-logo]');

      if (splashEl) {
        const splashRect = splashEl.getBoundingClientRect();
        const splashCenterX = splashRect.left + splashRect.width / 2;
        const splashCenterY = splashRect.top + splashRect.height / 2;

        if (headerLogoEl) {
          const targetRect = headerLogoEl.getBoundingClientRect();
          if (targetRect.width > 0 && splashRect.width > 0) {
            const targetCenterX = targetRect.left + targetRect.width / 2;
            const targetCenterY = targetRect.top + targetRect.height / 2;
            setFlyTransform({
              deltaX: Math.round(targetCenterX - splashCenterX),
              deltaY: Math.round(targetCenterY - splashCenterY),
              targetScale: Math.max(0.28, Math.min(1.15, targetRect.width / splashRect.width)),
            });
          } else {
            setFlyTransform({
              deltaX: 0,
              deltaY: Math.round(36 - splashCenterY),
              targetScale: 0.32,
            });
          }
        } else {
          setFlyTransform({
            deltaX: 0,
            deltaY: Math.round(36 - splashCenterY),
            targetScale: 0.32,
          });
        }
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

  const isActive = phase !== 'done';
  const isFlying = phase === 'flying';

  return (
    <>
      {/* Isolate [data-header-logo] while splash is active so there is zero double-logo overlap */}
      {isActive ? (
        <style>{`[data-header-logo] { opacity: 0 !important; }`}</style>
      ) : (
        <style>{`[data-header-logo] { transition: opacity 240ms ease-out; }`}</style>
      )}

      {/* Live App Content Underneath */}
      <div className="w-full h-full flex items-center justify-center">{children}</div>

      {isActive && (
        <>
          {/* LAYER A: Dark Backdrop (opacity-100 during 'pulse', transitions to opacity-0 during 'flying') */}
          <div
            aria-hidden="true"
            className={`fixed inset-0 z-40 bg-[#07050f] transition-opacity duration-500 ease-out pointer-events-none ${
              isFlying ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* LAYER B: Flying Logo & Subtitle (stays opacity-100 across both 'pulse' and 'flying') */}
          <div
            aria-hidden="true"
            className="fixed inset-0 z-50 pointer-events-none flex flex-col items-center justify-center overflow-hidden"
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
              {/* Logo Wrapper: Glides Upward into [data-header-logo] During Phase 2 ('flying') */}
              <div
                style={{
                  transform:
                    isFlying && flyTransform
                      ? `translate3d(${flyTransform.deltaX}px, ${flyTransform.deltaY}px, 0) scale(${flyTransform.targetScale.toFixed(4)})`
                      : 'translate3d(0, 0, 0) scale(1)',
                  transition: 'transform 550ms cubic-bezier(0.22, 1, 0.36, 1)',
                  willChange: 'transform',
                }}
                className="relative inline-flex items-center justify-center"
              >
                {/* Volumetric Glow + Dual Subwoofer Rings (Fade Out on 'flying') */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ease-out ${
                    isFlying ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <span className="nix-volumetric-globe pointer-events-none absolute left-1/2 top-[22%] w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.72)_0%,rgba(168,85,247,0.58)_38%,rgba(124,58,237,0.28)_64%,transparent_76%)] blur-md" />
                  <span className="nix-subwoofer-ring-1 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.55)]" />
                  <span className="nix-subwoofer-ring-2 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-purple-500/40 shadow-[0_0_32px_rgba(168,85,247,0.5)]" />
                </div>

                {/* Exact White Interpol Emblem */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={splashLogoRef}
                  src="/interpol-logo.png"
                  alt="Interpol"
                  className="nix-cinematic-logo w-56 sm:w-72 h-auto object-contain relative z-10 select-none pointer-events-none"
                />
              </div>

              {/* Brushed-Gold Hairline Divider + "POWERED BY NIX" Subtitle (Fades Out on 'flying') */}
              <div
                className={`mt-5 flex flex-col items-center gap-2.5 transition-opacity duration-200 ease-out ${
                  isFlying ? 'opacity-0' : 'opacity-100'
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
        </>
      )}
    </>
  );
}
