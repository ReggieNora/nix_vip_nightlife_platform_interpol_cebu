'use client';

import { useState } from 'react';
import {
  formatPhpCurrency,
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
  onComplete: (params: {
    venue: {
      ownerEmail: string;
      name: string;
      slug: string;
      city: string;
      timezone: string;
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

export function OwnerOnboardingWizard({
  ownerEmail,
  initialVenueName = '',
  onComplete,
  onSignOut,
}: OwnerOnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submitting, setSubmitting] = useState(false);

  // Step 1: Venue Profile
  const [venueName, setVenueName] = useState(initialVenueName);
  const [venueSlug, setVenueSlug] = useState('');
  const [city, setCity] = useState('Cebu City');
  const [timezone, setTimezone] = useState('Asia/Manila');

  // Step 2: Floorplan & Tables
  const [booths, setBooths] = useState<DraftBooth[]>([]);
  const [newBoothName, setNewBoothName] = useState('');
  const [newBoothCap, setNewBoothCap] = useState(8);
  const [newBoothMin, setNewBoothMin] = useState(8000);

  // Step 3: Menu & Pricing
  const [menuItems, setMenuItems] = useState<DraftMenuItem[]>([]);
  const [newDrinkName, setNewDrinkName] = useState('');
  const [newDrinkCat, setNewDrinkCat] = useState('whisky');
  const [newDrinkPrice, setNewDrinkPrice] = useState(3500);

  // Step 4: Staff Roster
  const [staffRoster, setStaffRoster] = useState<DraftStaffMember[]>([]);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<VenueMemberRole>('server');
  const [newStaffPin, setNewStaffPin] = useState('1234');

  const derivedSlug =
    venueSlug.trim() ||
    venueName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

  const handleFinish = async () => {
    if (!venueName.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onComplete({
        venue: {
          ownerEmail,
          name: venueName.trim(),
          slug: derivedSlug || `club-${Date.now()}`,
          city,
          timezone,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-[#07040F]/95 backdrop-blur-2xl">
      <div className="w-full max-w-[420px] h-[min(92dvh,740px)] rounded-xl bg-gradient-to-b from-[#150C2A] via-[#0C0619] to-[#07040F] border border-amber-300/35 shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 p-4 border-b border-purple-500/20 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                Nix Venue Onboarding • Blank Tenant
              </span>
              <h2 className="font-display font-extrabold text-base text-white">
                Set Up Your Nightclub
              </h2>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] border border-white/15 text-[10px] font-bold text-purple-200 cursor-pointer"
            >
              Sign Out
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { n: 1, label: 'Profile' },
              { n: 2, label: 'Tables' },
              { n: 3, label: 'Menu' },
              { n: 4, label: 'Team' },
            ].map((item) => (
              <div
                key={item.n}
                className={`py-1 px-2 rounded-md border text-[9.5px] font-extrabold uppercase tracking-wider text-center ${
                  step === item.n
                    ? 'bg-amber-500/20 border-amber-300/65 text-amber-200'
                    : step > item.n
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-white/[0.03] border-white/10 text-purple-300/45'
                }`}
              >
                0{item.n} {item.label}
              </div>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-xs text-purple-200/80">
                Signed in as <strong className="text-white">{ownerEmail}</strong>. Configure your venue profile to initialize an isolated tenant starting at ₱0.
              </p>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200/85 block">
                  Club / Venue Name
                </label>
                <input
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="e.g. Club Solaris Manila"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#080412] border border-purple-400/35 text-sm text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200/85 block">
                  URL Slug
                </label>
                <input
                  type="text"
                  value={venueSlug}
                  onChange={(e) => setVenueSlug(e.target.value)}
                  placeholder={derivedSlug || 'club-solaris-manila'}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#080412] border border-purple-400/35 text-sm font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200/85 block">
                    City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/35 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200/85 block">
                    Timezone
                  </label>
                  <input
                    type="text"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/35 text-xs text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">VIP Booths &amp; Tables</span>
                <button
                  type="button"
                  onClick={() => setBooths(STARTER_BOOTHS)}
                  className="px-2.5 py-1 rounded-md bg-purple-600/30 border border-purple-400/45 text-[10px] font-bold text-purple-100 cursor-pointer"
                >
                  Load Starter Template
                </button>
              </div>

              <div className="p-3 rounded-xl bg-[#090514] border border-purple-400/25 space-y-2">
                <input
                  type="text"
                  value={newBoothName}
                  onChange={(e) => setNewBoothName(e.target.value)}
                  placeholder="Table Name (e.g. VVIP 1)"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={newBoothCap}
                    onChange={(e) => setNewBoothCap(Number(e.target.value) || 4)}
                    placeholder="Capacity"
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={newBoothMin}
                    onChange={(e) => setNewBoothMin(Number(e.target.value) || 5000)}
                    placeholder="Min Spend PHP"
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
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
                  className="w-full py-2 rounded-lg bg-purple-600/35 border border-purple-400/45 text-xs font-extrabold text-white cursor-pointer"
                >
                  + Add Table
                </button>
              </div>

              <div className="space-y-1.5">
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

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">Menu &amp; Pricing</span>
                <button
                  type="button"
                  onClick={() => setMenuItems(STARTER_MENU)}
                  className="px-2.5 py-1 rounded-md bg-purple-600/30 border border-purple-400/45 text-[10px] font-bold text-purple-100 cursor-pointer"
                >
                  Import Starter Catalog
                </button>
              </div>

              <div className="p-3 rounded-xl bg-[#090514] border border-purple-400/25 space-y-2">
                <input
                  type="text"
                  value={newDrinkName}
                  onChange={(e) => setNewDrinkName(e.target.value)}
                  placeholder="Bottle or Drink Name"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newDrinkCat}
                    onChange={(e) => setNewDrinkCat(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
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
                    placeholder="Price PHP"
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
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
                  className="w-full py-2 rounded-lg bg-purple-600/35 border border-purple-400/45 text-xs font-extrabold text-white cursor-pointer"
                >
                  + Add Menu Item
                </button>
              </div>

              <div className="space-y-1.5">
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

          {step === 4 && (
            <div className="space-y-3">
              <p className="text-xs text-purple-200/80">
                Add your initial Servers, Bartenders, and Managers. You can edit this anytime in <strong>Settings → Team</strong>.
              </p>

              <div className="p-3 rounded-xl bg-[#090514] border border-purple-400/25 space-y-2">
                <input
                  type="text"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="Staff Full Name"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
                />
                <input
                  type="email"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  placeholder="Staff Email (optional)"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value as VenueMemberRole)}
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white"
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
                    className="px-2.5 py-2 rounded-lg bg-[#120A24] border border-purple-400/30 text-xs text-white font-mono"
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
                  className="w-full py-2 rounded-lg bg-purple-600/35 border border-purple-400/45 text-xs font-extrabold text-white cursor-pointer"
                >
                  + Add Team Member
                </button>
              </div>

              <div className="space-y-1.5">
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

        {/* Footer */}
        <div className="shrink-0 p-4 border-t border-purple-500/20 flex items-center justify-between gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
              className="px-4 py-2.5 rounded-lg bg-white/[0.06] border border-purple-400/30 text-xs font-bold text-purple-100 cursor-pointer"
            >
              ← Back
            </button>
          ) : (
            <span />
          )}

          {step < 4 ? (
            <button
              type="button"
              disabled={step === 1 && !venueName.trim()}
              onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 text-[#140D04] text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              Next Step →
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !venueName.trim()}
              onClick={() => void handleFinish()}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 text-[#04140D] text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Launching Venue…' : 'Launch Dashboard ✓'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
