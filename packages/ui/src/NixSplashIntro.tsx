'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

const SPLASH_SESSION_KEY = 'nix_splash_seen';
const SPLASH_EXIT_START_MS = 1050;
const SPLASH_TOTAL_MS = 1400;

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
  const [isExiting, setIsExiting] = useState(false);
  const [isSplashComplete, setIsSplashComplete] = useState(false);

  // Skip immediately (0ms) on mount if already seen in this tab session and ?splash=1 is absent
  useLayoutEffect(() => {
    if (!shouldForceSplashFromUrl() && hasSeenSplashInSession()) {
      setShouldShowSplash(false);
      setIsSplashComplete(true);
    }
  }, []);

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

    const exitTimer = window.setTimeout(() => {
      setIsExiting(true);
      setIsSplashComplete(true);
    }, SPLASH_EXIT_START_MS);

    const doneTimer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, 'true');
      } catch {
        // Ignore storage access errors in restricted browsers
      }
      setShouldShowSplash(false);
      setIsSplashComplete(true);
    }, SPLASH_TOTAL_MS);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [shouldShowSplash]);

  return (
    <>
      <div
        aria-hidden={!isSplashComplete}
        className={`w-full h-full flex items-center justify-center transition-opacity duration-300 ease-out ${
          isSplashComplete ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {children}
      </div>

      {shouldShowSplash && (
        <div
          aria-hidden={isExiting}
          className={`fixed inset-0 z-50 bg-[#07050f] flex items-center justify-center overflow-hidden transition-opacity duration-300 ease-out ${
            isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <style>{`
            @keyframes nixCinematicLogoPulse {
              0% {
                opacity: 0;
                transform: translate3d(0, 0, 0) scale(0.85);
              }
              25% {
                opacity: 1;
                transform: translate3d(0, 0, 0) scale(0.65);
              }
              58% {
                opacity: 1;
                transform: translate3d(0, 0, 0) scale(1.28);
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
              25% {
                opacity: 0.65;
                transform: translate3d(-50%, -50%, 0) scale(0.5);
              }
              58% {
                opacity: 1;
                transform: translate3d(-50%, -50%, 0) scale(2.4);
              }
              100% {
                opacity: 0;
                transform: translate3d(-50%, -50%, 0) scale(3.0);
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
            .nix-cinematic-logo {
              animation: nixCinematicLogoPulse 1.35s cubic-bezier(0.22, 1, 0.36, 1) forwards;
              will-change: transform, opacity;
            }
            .nix-volumetric-globe {
              animation: nixVolumetricGlobeBurst 1.35s cubic-bezier(0.22, 1, 0.36, 1) forwards;
              will-change: transform, opacity;
            }
            .nix-subwoofer-ring-1 {
              animation: nixSubwooferRing 0.85s cubic-bezier(0.16, 1, 0.3, 1) 0.35s both;
              will-change: transform, opacity;
            }
            .nix-subwoofer-ring-2 {
              animation: nixSubwooferRing 0.85s cubic-bezier(0.16, 1, 0.3, 1) 0.48s both;
              will-change: transform, opacity;
            }
          `}</style>

          {/* Centered Interpol Emblem + Globe-Originated Subwoofer Shockwaves */}
          <div className="relative inline-flex items-center justify-center">
            {/* Gold-and-Violet Volumetric Backlighting Radiating From Central Globe */}
            <span
              aria-hidden="true"
              className="nix-volumetric-globe pointer-events-none absolute left-1/2 top-[22%] w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.72)_0%,rgba(168,85,247,0.58)_38%,rgba(124,58,237,0.28)_64%,transparent_76%)] blur-md"
            />

            {/* Dual Staggered Subwoofer Shockwave Rings (0.2 -> 3.2) */}
            <span
              aria-hidden="true"
              className="nix-subwoofer-ring-1 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.55)]"
            />
            <span
              aria-hidden="true"
              className="nix-subwoofer-ring-2 pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full border-2 border-purple-500/40 shadow-[0_0_32px_rgba(168,85,247,0.5)]"
            />

            {/* Exact White Interpol Emblem (Globe + Laurels + Radar Arcs + INTERPOL Text) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/interpol-logo.png"
              alt="Interpol"
              className="nix-cinematic-logo w-56 sm:w-72 h-auto object-contain relative z-10 select-none pointer-events-none"
            />
          </div>
        </div>
      )}
    </>
  );
}
