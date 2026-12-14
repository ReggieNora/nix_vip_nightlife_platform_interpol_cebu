'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

const SPLASH_SESSION_KEY = 'nix_splash_seen';
const SPLASH_EXIT_START_MS = 1300;
const SPLASH_TOTAL_MS = 1600;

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
          className={`fixed inset-0 z-50 bg-[#07050f] flex flex-col items-center justify-center overflow-hidden transition-opacity duration-300 ease-out ${
            isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <style>{`
            @keyframes nixGlobeBurst {
              0% {
                transform: translate3d(-50%, -50%, 0) scale(0.15);
                opacity: 0.85;
              }
              100% {
                transform: translate3d(-50%, -50%, 0) scale(2.6);
                opacity: 0;
              }
            }
            @keyframes nixGlobeShockwave {
              0% {
                transform: translate3d(-50%, -50%, 0) scale(0.15);
                opacity: 0.85;
              }
              100% {
                transform: translate3d(-50%, -50%, 0) scale(2.6);
                opacity: 0;
              }
            }
            @keyframes nixSplashSubtextReveal {
              0% {
                transform: translate3d(0, 6px, 0);
                opacity: 0;
              }
              100% {
                transform: translate3d(0, 0, 0);
                opacity: 1;
              }
            }
            .nix-globe-burst {
              animation: nixGlobeBurst 1.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
              will-change: transform, opacity;
            }
            .nix-globe-shockwave-1 {
              animation: nixGlobeShockwave 1.15s cubic-bezier(0.16, 1, 0.3, 1) 0s forwards;
              will-change: transform, opacity;
            }
            .nix-globe-shockwave-2 {
              animation: nixGlobeShockwave 1.15s cubic-bezier(0.16, 1, 0.3, 1) 0.18s forwards;
              will-change: transform, opacity;
            }
            .nix-splash-subtext {
              animation: nixSplashSubtextReveal 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.35s both;
              will-change: transform, opacity;
            }
          `}</style>

          <div className="relative flex flex-col items-center justify-center">
            {/* Logo Container with Upper-Center Globe-Originated Radial Burst & Ripples */}
            <div className="relative inline-flex items-center justify-center">
              {/* Soft Core Radial Light Burst Aligned Over Upper-Center Globe (~22%) */}
              <span
                aria-hidden="true"
                className="nix-globe-burst pointer-events-none absolute left-1/2 top-[22%] w-40 h-40 rounded-full bg-[radial-gradient(circle,rgba(147,51,234,0.78)_0%,rgba(124,58,237,0.42)_42%,rgba(76,29,149,0.16)_68%,transparent_76%)]"
              />

              {/* Two Staggered Electric-Violet Concentric Shockwave Rings */}
              <span
                aria-hidden="true"
                className="nix-globe-shockwave-1 pointer-events-none absolute left-1/2 top-[22%] w-36 h-36 rounded-full border border-[#9333EA]/80 shadow-[0_0_24px_rgba(124,58,237,0.55)]"
              />
              <span
                aria-hidden="true"
                className="nix-globe-shockwave-2 pointer-events-none absolute left-1/2 top-[22%] w-36 h-36 rounded-full border border-[#7C3AED]/70"
              />

              {/* Centered Official Transparent Interpol Logo */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/interpol-logo.png"
                alt="Interpol"
                className="w-56 sm:w-72 h-auto object-contain relative z-10 select-none pointer-events-none"
              />
            </div>

            {/* Widely-Tracked Subtext Reveal (0.35s - 1.1s) */}
            <p className="nix-splash-subtext relative z-10 text-[11px] sm:text-xs font-medium tracking-[0.32em] text-purple-200/75 mt-5 uppercase select-none">
              POWERED BY NIX
            </p>
          </div>
        </div>
      )}
    </>
  );
}
