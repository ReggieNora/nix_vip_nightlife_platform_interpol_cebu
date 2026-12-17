'use client';

import { useMemo, useRef, useState } from 'react';
import {
  formatPhpCurrency,
  uploadVenueLogoFile,
  type VenueMemberRecord,
  type VenueMemberRole,
  type VenueRecord,
} from '@nix/database';

interface DraftBooth {
  name: string;
  capacity: number;
  minSpendPhp: number;
}

interface DraftMenuItem {
  name: string;
  category: string;
  pricePhp: number;
}

interface DraftStaffMember {
  full_name: string;
  email: string;
  role: VenueMemberRole;
  pin_code: string;
}

interface OwnerOnboardingWizardProps {
  ownerEmail: string;
  initialVenueName?: string;
  existingVenue?: VenueRecord | null;
  onComplete: (params: {
    venue: {
      ownerEmail: string;
      name: string;
      slug: string;
      city: string;
      timezone: string;
      logoUrl?: string | null;
      onboardingCompleted: true;
    };
    booths: DraftBooth[];
    menuItems: DraftMenuItem[];
    staffRoster: Array<Omit<VenueMemberRecord, 'id' | 'created_at' | 'venue_id'>>;
  }) => Promise<VenueRecord>;
  onSignOut: () => void;
}

const STARTER_BOOTHS: DraftBooth[] = [
  { name: "Owner's Table", capacity: 10, minSpendPhp: 15000 },
  { name: 'VVIP 1', capacity: 10, minSpendPhp: 12000 },
  { name: 'VIP 1', capacity: 8, minSpendPhp: 8000 },
  { name: 'VIP 2', capacity: 8, minSpendPhp: 8000 },
];

const STARTER_MENU: DraftMenuItem[] = [
  { name: 'Johnnie Walker Black', category: 'whisky', pricePhp: 2800 },
  { name: 'Grey Goose', category: 'vodka', pricePhp: 4500 },
  { name: 'Hennessy VSOP', category: 'cognac', pricePhp: 6500 },
  { name: 'Moët & Chandon Brut', category: 'champagne', pricePhp: 8500 },
];

const STEP_META: Record<1 | 2 | 3 | 4, { title: string; subtitle: string }> = {
  1: { title: 'Venue Profile', subtitle: 'Name, city & local timezone' },
  2: { title: 'VIP Tables', subtitle: 'Booth capacity & minimums' },
  3: { title: 'Bottle Menu', subtitle: 'Signature pours & pricing' },
  4: { title: 'Staff Roster', subtitle: 'Servers, bar & door hosts' },
};

const PROGRESS_RING_RADIUS = 58;
const PROGRESS_RING_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RING_RADIUS;

export function OwnerOnboardingWizard({
  ownerEmail,
  initialVenueName = '',
  existingVenue = null,
  onComplete,
  onSignOut,
}: OwnerOnboardingWizardProps) {
  // Slide 0 = Center Welcome Orb; Slides 1..4 = Docked Top Progress Orb
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [slideDir, setSlideDir] = useState<'forward' | 'backward'>('forward');
  const [submitting, setSubmitting] = useState(false);

  const navigateStep = (nextStep: 0 | 1 | 2 | 3 | 4) => {
    setSlideDir(nextStep >= step ? 'forward' : 'backward');
    setStep(nextStep);
  };

  // Slide 1: Venue Profile (Slug auto-generated silently in background)
  const [venueName, setVenueName] = useState(existingVenue?.name || initialVenueName);
  const [city, setCity] = useState(existingVenue?.city || 'Cebu City');
  const [timezone, setTimezone] = useState(existingVenue?.timezone || 'Asia/Manila');
  const [logoUrl, setLogoUrl] = useState<string | null>(existingVenue?.logo_url ?? null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Slide 2: VIP Tables
  const [booths, setBooths] = useState<DraftBooth[]>([]);
  const [newBoothName, setNewBoothName] = useState('');
  const [newBoothCap, setNewBoothCap] = useState(8);
  const [newBoothMin, setNewBoothMin] = useState(8000);

  // Slide 3: Bottle Menu
  const [menuItems, setMenuItems] = useState<DraftMenuItem[]>([]);
  const [newDrinkName, setNewDrinkName] = useState('');
  const [newDrinkCat, setNewDrinkCat] = useState('whisky');
  const [newDrinkPrice, setNewDrinkPrice] = useState(3500);

  // Slide 4: Required GM (6-digit PIN) + Staff Roster
  const [gmName, setGmName] = useState('');
  const [gmEmail, setGmEmail] = useState('');
  const [gmPin, setGmPin] = useState('');
  const [staffRoster, setStaffRoster] = useState<DraftStaffMember[]>([]);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<VenueMemberRole>('server');
  const [newStaffPin, setNewStaffPin] = useState('1234');

  const isGmValid = gmName.trim().length > 0 && /^\d{6}$/.test(gmPin);

  const autoSlug = useMemo(() => {
    const base = venueName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    return base || `club-${Date.now().toString(36)}`;
  }, [venueName]);

  const handleFinish = async () => {
    if (!venueName.trim() || !isGmValid || submitting) return;
    setSubmitting(true);
    try {
      await onComplete({
        venue: {
          ownerEmail,
          name: venueName.trim(),
          slug: autoSlug,
          city: city.trim() || 'Cebu City',
          timezone: timezone.trim() || 'Asia/Manila',
          logoUrl,
          onboardingCompleted: true,
        },
        booths,
        menuItems,
        staffRoster: [
          {
            email: ownerEmail,
            full_name: `${venueName.trim()} Owner`,
            role: 'owner',
            pin_code: '8888',
            active: true,
          },
          {
            email:
              gmEmail.trim() ||
              `${gmName.trim().toLowerCase().replace(/\s+/g, '.')}@nix.vip`,
            full_name: gmName.trim(),
            role: 'gm',
            pin_code: gmPin,
            active: true,
          },
          ...staffRoster.map((s) => ({
            email: s.email || `${s.full_name.toLowerCase().replace(/\s+/g, '.')}@nix.vip`,
            full_name: s.full_name,
            role: s.role,
            pin_code: s.pin_code || '1234',
            active: true,
          })),
        ],
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isWelcome = step === 0;
  const activeStepMeta = step !== 0 ? STEP_META[step] : null;
  const progressFraction = step > 0 ? step / 4 : 0;
  const progressOffset = PROGRESS_RING_CIRCUMFERENCE * (1 - progressFraction);

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] w-full bg-[#07040F] flex flex-col items-center overflow-hidden select-none">
      {/* Ambient Obsidian-Violet Radial Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 36%, rgba(124, 58, 237, 0.22) 0%, rgba(46, 16, 101, 0.14) 38%, rgba(7, 4, 15, 0.98) 78%)',
        }}
      />

      {/* Subtle Top-Right Sign Out Link */}
      <div className="relative z-30 w-full max-w-[430px] shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between">
        <span className="text-[10px] font-bold tracking-[0.22em] uppercase text-purple-300/60">
          Nix Onboarding
        </span>
        <button
          type="button"
          onClick={onSignOut}
          className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-purple-200/75 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
        >
          Sign Out
        </button>
      </div>

      {/* =================================================================== */}
      {/* MORPHING HERO ORB: CENTER WELCOME (STEP 0) -> DOCKED TOP (1..4)    */}
      {/* =================================================================== */}
      <div
        className={`relative z-20 w-full max-w-[430px] flex flex-col items-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isWelcome ? 'flex-1 justify-center' : 'shrink-0 pt-2 pb-3 justify-start'
        }`}
      >
        <div className="relative flex items-center justify-center">
          {/* Ambient Breathing Halo */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute rounded-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isWelcome
                ? 'w-[280px] h-[280px] bg-[radial-gradient(circle,rgba(168,85,247,0.3)_0%,rgba(229,184,105,0.08)_48%,transparent_72%)] blur-md animate-pulse'
                : 'w-[152px] h-[152px] bg-[radial-gradient(circle,rgba(229,184,105,0.22)_0%,rgba(139,92,246,0.12)_52%,transparent_74%)] blur-sm'
            }`}
          />

          {/* Docked Radial Progress Ring (Steps 1–4) */}
          {!isWelcome && (
            <svg
              aria-hidden="true"
              viewBox="0 0 132 132"
              className="pointer-events-none absolute w-[132px] h-[132px] -rotate-90"
            >
              <circle
                cx="66"
                cy="66"
                r={PROGRESS_RING_RADIUS}
                fill="none"
                stroke="rgba(168, 85, 247, 0.22)"
                strokeWidth="3"
              />
              <circle
                cx="66"
                cy="66"
                r={PROGRESS_RING_RADIUS}
                fill="none"
                stroke="#E5B869"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={PROGRESS_RING_CIRCUMFERENCE}
                strokeDashoffset={progressOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              />
            </svg>
          )}

          {/* Core Interactive Orb */}
          <button
            type="button"
            onClick={() => {
              if (isWelcome) navigateStep(1);
            }}
            aria-label={isWelcome ? 'Welcome! Tap to Begin Venue Onboarding' : activeStepMeta?.title}
            className={`relative rounded-full overflow-hidden flex flex-col items-center justify-center text-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isWelcome
                ? 'w-[224px] h-[224px] px-6 cursor-pointer active:scale-95 border border-purple-300/45 shadow-[0_0_64px_rgba(139,92,246,0.42),inset_0_2px_22px_rgba(255,255,255,0.22)] hover:brightness-110'
                : 'w-[118px] h-[118px] px-3 cursor-default border border-amber-300/40 shadow-[0_0_32px_rgba(229,184,105,0.24),inset_0_1px_14px_rgba(255,255,255,0.16)]'
            }`}
            style={{
              background: isWelcome
                ? 'radial-gradient(circle at 50% 28%, rgba(91, 33, 182, 0.92) 0%, rgba(28, 13, 56, 0.96) 64%, rgba(10, 5, 22, 0.99) 100%)'
                : 'radial-gradient(circle at 50% 28%, rgba(58, 34, 96, 0.92) 0%, rgba(18, 10, 36, 0.96) 68%, rgba(9, 5, 19, 0.99) 100%)',
            }}
          >
            {/* Inner Hairline Ring */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1.5 rounded-full border border-white/15"
            />

            {isWelcome ? (
              <div className="relative z-10 flex flex-col items-center space-y-2">
                <h1 className="font-display font-extrabold text-[28px] tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                  Welcome!
                </h1>
                <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200/90">
                  Tap to Begin
                </span>
              </div>
            ) : (
              <div
                key={`orb-label-${step}`}
                className="relative z-10 flex flex-col items-center space-y-0.5 animate-[nixStepFade_320ms_cubic-bezier(0.22,1,0.36,1)]"
              >
                <span className="text-[8.5px] font-extrabold uppercase tracking-[0.18em] text-amber-300/95 tabular-nums">
                  Step {step} of 4
                </span>
                <span className="font-display font-extrabold text-[12.5px] leading-tight text-white">
                  {activeStepMeta?.title}
                </span>
              </div>
            )}
          </button>
        </div>

        {!isWelcome && activeStepMeta && (
          <p
            key={`orb-sub-${step}`}
            className="mt-2 text-[11px] font-medium text-purple-200/65 text-center animate-[nixStepFade_320ms_cubic-bezier(0.22,1,0.36,1)]"
          >
            {activeStepMeta.subtitle}
          </p>
        )}
      </div>

      {/* Keyframes for soft directional slide & orb text crossfade */}
      <style jsx>{`
        @keyframes nixSlideFromRight {
          from {
            opacity: 0;
            transform: translate3d(28px, 0, 0);
          }
          to {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes nixSlideFromLeft {
          from {
            opacity: 0;
            transform: translate3d(-28px, 0, 0);
          }
          to {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes nixStepFade {
          0% {
            opacity: 0;
            transform: scale(0.94);
          }
          60% {
            opacity: 1;
            transform: scale(1.03);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }
      `}</style>

      {/* =================================================================== */}
      {/* FULL-BLEED FOCUSED SLIDES (STEPS 1–4) DIRECTLY BENEATH DOCKED ORB  */}
      {/* =================================================================== */}
      {!isWelcome && (
        <div className="relative z-20 flex-1 min-h-0 w-full max-w-[430px] flex flex-col overflow-hidden px-5">
          <div
            key={`slide-${step}`}
            style={{
              animation: `${
                slideDir === 'forward' ? 'nixSlideFromRight' : 'nixSlideFromLeft'
              } 320ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
            className="flex-1 min-h-0 overflow-y-auto thin-scroll flex flex-col justify-center py-2 will-change-transform"
          >
            {/* SLIDE 1: VENUE PROFILE (AUTO-GENERATED SLUG) */}
            {step === 1 && (
              <div className="w-full space-y-4">
                <p className="text-xs text-purple-200/75 text-center">
                  Signed in as <strong className="text-white">{ownerEmail}</strong>
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-200/80 block">
                    Club / Venue Name
                  </label>
                  <input
                    type="text"
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    placeholder="e.g. Club Solaris Manila"
                    autoFocus
                    className="w-full px-3.5 py-3 rounded-xl bg-white/[0.05] border border-purple-400/30 focus:border-amber-300/75 focus:outline-none text-sm font-medium text-white placeholder:text-purple-300/35 backdrop-blur-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-200/80 block">
                      City
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white/[0.05] border border-purple-400/30 focus:border-amber-300/75 focus:outline-none text-xs font-medium text-white backdrop-blur-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-200/80 block">
                      Timezone
                    </label>
                    <input
                      type="text"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white/[0.05] border border-purple-400/30 focus:border-amber-300/75 focus:outline-none text-xs font-medium text-white backdrop-blur-xl"
                    />
                  </div>
                </div>

                {/* Optional Transparent Venue Logo Upload (Skip Allowed) */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-200/80">
                      Venue Logo (Optional)
                    </span>
                    <span className="text-[9.5px] text-purple-300/60">
                      Transparent PNG / SVG • ~3:1 (400×120)
                    </span>
                  </div>

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/svg+xml,image/webp,.png,.svg,.webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setLogoError('');
                      setLogoUploading(true);
                      try {
                        const res = await uploadVenueLogoFile(autoSlug, file);
                        if (!res.ok || !res.url) {
                          setLogoError(res.error || 'Upload failed.');
                          return;
                        }
                        setLogoUrl(res.url);
                      } finally {
                        setLogoUploading(false);
                      }
                    }}
                  />

                  {logoUrl ? (
                    <div className="px-3 py-2.5 rounded-xl bg-white/[0.04] border border-amber-300/40 flex items-center justify-between gap-3">
                      <img
                        src={logoUrl}
                        alt={venueName || 'Venue logo'}
                        className="max-h-10 max-w-[190px] w-auto object-contain"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="px-2 py-1 rounded-md bg-white/[0.08] text-[10px] font-bold text-white cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => setLogoUrl(null)}
                          className="px-2 py-1 rounded-md bg-rose-500/15 text-[10px] font-bold text-rose-200 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={logoUploading}
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full py-2.5 px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-dashed border-purple-400/35 text-xs font-semibold text-purple-200/80 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {logoUploading
                        ? 'Uploading Logo…'
                        : 'Upload Transparent Logo (or Skip with >)'}
                    </button>
                  )}

                  {logoError && (
                    <p className="text-[10.5px] font-semibold text-rose-300">{logoError}</p>
                  )}
                </div>
              </div>
            )}

            {/* SLIDE 2: VIP TABLES */}
            {step === 2 && (
              <div className="w-full space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-purple-200/85">
                    Booths &amp; Minimums
                  </span>
                  <button
                    type="button"
                    onClick={() => setBooths(STARTER_BOOTHS)}
                    className="px-2.5 py-1 rounded-lg bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/40 text-[10px] font-bold text-purple-100 cursor-pointer transition-colors"
                  >
                    Load Starter Template
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.04] border border-purple-400/25 backdrop-blur-xl space-y-2">
                  <input
                    type="text"
                    value={newBoothName}
                    onChange={(e) => setNewBoothName(e.target.value)}
                    placeholder="Table Name (e.g. VVIP 1)"
                    className="w-full px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none focus:border-purple-300"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={newBoothCap}
                      onChange={(e) => setNewBoothCap(Number(e.target.value) || 4)}
                      placeholder="Capacity"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                    />
                    <input
                      type="number"
                      value={newBoothMin}
                      onChange={(e) => setNewBoothMin(Number(e.target.value) || 5000)}
                      placeholder="Min Spend ₱"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newBoothName.trim()) return;
                      setBooths((prev) => [
                        ...prev,
                        { name: newBoothName.trim(), capacity: newBoothCap, minSpendPhp: newBoothMin },
                      ]);
                      setNewBoothName('');
                    }}
                    className="w-full py-2 rounded-lg bg-purple-600/35 hover:bg-purple-600/50 border border-purple-400/40 text-xs font-extrabold text-white cursor-pointer transition-colors"
                  >
                    + Add Table
                  </button>
                </div>

                <div className="space-y-1.5 max-h-[150px] overflow-y-auto thin-scroll">
                  {booths.map((b, idx) => (
                    <div
                      key={`${b.name}-${idx}`}
                      className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-white">{b.name}</span>
                      <span className="text-purple-200/80 tabular-nums">
                        {b.capacity}p • {formatPhpCurrency(b.minSpendPhp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SLIDE 3: BOTTLE MENU */}
            {step === 3 && (
              <div className="w-full space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-purple-200/85">
                    Initial Catalog
                  </span>
                  <button
                    type="button"
                    onClick={() => setMenuItems(STARTER_MENU)}
                    className="px-2.5 py-1 rounded-lg bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/40 text-[10px] font-bold text-purple-100 cursor-pointer transition-colors"
                  >
                    Import Starter Catalog
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.04] border border-purple-400/25 backdrop-blur-xl space-y-2">
                  <input
                    type="text"
                    value={newDrinkName}
                    onChange={(e) => setNewDrinkName(e.target.value)}
                    placeholder="Bottle or Drink Name"
                    className="w-full px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none focus:border-purple-300"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newDrinkCat}
                      onChange={(e) => setNewDrinkCat(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                    >
                      <option value="whisky">Whisky</option>
                      <option value="vodka">Vodka</option>
                      <option value="tequila">Tequila</option>
                      <option value="champagne">Champagne</option>
                      <option value="cognac">Cognac</option>
                      <option value="cocktails">Cocktails</option>
                    </select>
                    <input
                      type="number"
                      value={newDrinkPrice}
                      onChange={(e) => setNewDrinkPrice(Number(e.target.value) || 0)}
                      placeholder="Price ₱"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newDrinkName.trim()) return;
                      setMenuItems((prev) => [
                        ...prev,
                        { name: newDrinkName.trim(), category: newDrinkCat, pricePhp: newDrinkPrice },
                      ]);
                      setNewDrinkName('');
                    }}
                    className="w-full py-2 rounded-lg bg-purple-600/35 hover:bg-purple-600/50 border border-purple-400/40 text-xs font-extrabold text-white cursor-pointer transition-colors"
                  >
                    + Add Menu Item
                  </button>
                </div>

                <div className="space-y-1.5 max-h-[150px] overflow-y-auto thin-scroll">
                  {menuItems.map((m, idx) => (
                    <div
                      key={`${m.name}-${idx}`}
                      className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-white">{m.name}</span>
                      <span className="text-amber-300 tabular-nums font-bold">
                        {formatPhpCurrency(m.pricePhp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SLIDE 4: REQUIRED GM (6-DIGIT PIN) & STAFF ROSTER */}
            {step === 4 && (
              <div className="w-full space-y-2.5">
                {/* Required General Manager Card */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 backdrop-blur-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-300">
                      Required • General Manager (GM)
                    </span>
                    <span
                      className={`text-[9.5px] font-bold ${
                        isGmValid ? 'text-emerald-300' : 'text-amber-200/75'
                      }`}
                    >
                      {isGmValid ? '6-Digit PIN Ready' : '6-Digit PIN Required'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={gmName}
                      onChange={(e) => setGmName(e.target.value)}
                      placeholder="GM Full Name *"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-amber-400/35 text-xs text-white focus:outline-none focus:border-amber-300"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={gmPin}
                      onChange={(e) => setGmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-Digit PIN *"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-amber-400/35 text-xs text-white font-mono tracking-widest focus:outline-none focus:border-amber-300"
                    />
                  </div>
                  <input
                    type="email"
                    value={gmEmail}
                    onChange={(e) => setGmEmail(e.target.value)}
                    placeholder="GM Email (optional)"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                  />
                </div>

                <div className="p-3 rounded-xl bg-white/[0.04] border border-purple-400/25 backdrop-blur-xl space-y-2">
                  <input
                    type="text"
                    value={newStaffName}
                    onChange={(e) => setNewStaffName(e.target.value)}
                    placeholder="Additional Staff Full Name"
                    className="w-full px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none focus:border-purple-300"
                  />
                  <input
                    type="email"
                    value={newStaffEmail}
                    onChange={(e) => setNewStaffEmail(e.target.value)}
                    placeholder="Staff Email (optional)"
                    className="w-full px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value as VenueMemberRole)}
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white focus:outline-none"
                    >
                      <option value="server">Server</option>
                      <option value="bartender">Bartender</option>
                      <option value="manager">Manager / Host</option>
                    </select>
                    <input
                      type="text"
                      maxLength={4}
                      value={newStaffPin}
                      onChange={(e) => setNewStaffPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4-digit PIN"
                      className="px-3 py-2 rounded-lg bg-[#090514] border border-purple-400/25 text-xs text-white font-mono focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newStaffName.trim()) return;
                      setStaffRoster((prev) => [
                        ...prev,
                        {
                          full_name: newStaffName.trim(),
                          email: newStaffEmail.trim(),
                          role: newStaffRole,
                          pin_code: newStaffPin || '1234',
                        },
                      ]);
                      setNewStaffName('');
                      setNewStaffEmail('');
                    }}
                    className="w-full py-2 rounded-lg bg-purple-600/35 hover:bg-purple-600/50 border border-purple-400/40 text-xs font-extrabold text-white cursor-pointer transition-colors"
                  >
                    + Add Team Member
                  </button>
                </div>

                <div className="space-y-1.5 max-h-[128px] overflow-y-auto thin-scroll">
                  {staffRoster.map((s, idx) => (
                    <div
                      key={`${s.full_name}-${idx}`}
                      className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-white">{s.full_name}</span>
                      <span className="text-[10px] uppercase tracking-wider text-purple-200/80">
                        {s.role} • PIN {s.pin_code}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* MINIMALIST < AND > NUDGE CONTROLS (ZERO HEAVY BUTTON FILLS OR BORDERS) */}
          <div className="shrink-0 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex items-center justify-between px-1">
            <button
              type="button"
              aria-label="Previous step"
              onClick={() => navigateStep(step > 1 ? ((step - 1) as 0 | 1 | 2 | 3 | 4) : 0)}
              className="w-12 h-12 rounded-xl flex items-center justify-center text-purple-200/65 hover:text-white hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.45)] active:scale-90 transition-all cursor-pointer"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>

            {step < 4 ? (
              <button
                type="button"
                aria-label="Next step"
                disabled={step === 1 && !venueName.trim()}
                onClick={() => navigateStep(step < 4 ? ((step + 1) as 0 | 1 | 2 | 3 | 4) : 4)}
                className="w-12 h-12 rounded-xl flex items-center justify-center text-amber-200/85 hover:text-amber-100 hover:drop-shadow-[0_0_14px_rgba(229,184,105,0.65)] active:scale-90 disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                aria-label="Launch Venue"
                disabled={submitting || !venueName.trim() || !isGmValid}
                onClick={() => void handleFinish()}
                className="h-12 px-2 rounded-xl inline-flex items-center gap-1 text-emerald-300/90 hover:text-emerald-200 hover:drop-shadow-[0_0_14px_rgba(52,211,153,0.65)] active:scale-95 disabled:opacity-35 transition-all cursor-pointer"
              >
                <span className="text-[11px] font-display font-extrabold uppercase tracking-[0.2em]">
                  {submitting ? 'Launching…' : 'Launch'}
                </span>
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
