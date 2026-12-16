'use client';

import { useState } from 'react';
import {
  formatPhpCurrency,
  type PlatformLedgerEntry,
  type VenueFeatureFlags,
  type VenueRecord,
  type VenueStatus,
} from '@nix/database';

interface SuperAdminTenantsPanelProps {
  actorEmail: string;
  venues: VenueRecord[];
  ledger: PlatformLedgerEntry[];
  onToggleFeatureFlag: (venueId: string, key: keyof VenueFeatureFlags) => Promise<void>;
  onUpdateVenueStatus: (venueId: string, status: VenueStatus) => Promise<void>;
  onUpdateVenuePricing: (
    venueId: string,
    feeRateBps: number,
    setupFeePhp: number
  ) => Promise<void>;
  onDeleteTenant: (venueId: string) => Promise<void>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warn') => void;
}

const FLAG_LABELS: Array<{ key: keyof VenueFeatureFlags; label: string }> = [
  { key: 'wallet_passes', label: 'Wallet Passes' },
  { key: 'live_payments', label: 'Live Payments' },
  { key: 'bar_kds', label: 'Bar KDS' },
  { key: 'staff_push', label: 'Staff Push' },
];

export function SuperAdminTenantsPanel({
  actorEmail,
  venues,
  ledger,
  onToggleFeatureFlag,
  onUpdateVenueStatus,
  onUpdateVenuePricing,
  onDeleteTenant,
  onToast,
}: SuperAdminTenantsPanelProps) {
  const [transferTargetVenueId, setTransferTargetVenueId] = useState<string | null>(null);
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [pricingVenueId, setPricingVenueId] = useState<string | null>(null);
  const [feePctInput, setFeePctInput] = useState('2.5');
  const [setupFeeInput, setSetupFeeInput] = useState('0');
  const [busyVenueId, setBusyVenueId] = useState<string | null>(null);

  const visibleVenues = venues.filter(
    (v) => !(v.slug === 'interpol' && !v.owner_email && !v.is_demo)
  );

  const handleServerAdminAction = async (
    venueId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyVenueId(venueId);
    try {
      const res = await fetch('/api/admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorEmail, venueId, ...payload }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        onToast(data.error || 'Admin action failed.', 'warn');
        return;
      }
      onToast(successMsg, 'success');
    } catch {
      onToast('Network error contacting tenant admin API.', 'warn');
    } finally {
      setBusyVenueId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90 block">
            Master Control • Tenants
          </span>
          <h3 className="font-display font-extrabold text-sm text-white">
            Onboarded Clubs &amp; Demo Sandbox ({visibleVenues.length})
          </h3>
        </div>
      </div>

      <div className="space-y-2.5">
        {visibleVenues.map((venue) => {
          const venueEarnings = ledger
            .filter((e) => e.venue_id === venue.id)
            .reduce((s, e) => s + e.nix_fee_php, 0);
          const isBusy = busyVenueId === venue.id;

          return (
            <div
              key={venue.id}
              className={`rounded-xl border p-3 space-y-2.5 ${
                venue.is_demo
                  ? 'bg-[#161108]/90 border-[#E5B869]/55'
                  : venue.status === 'revoked'
                    ? 'bg-rose-950/25 border-rose-500/40'
                    : venue.status === 'suspended'
                      ? 'bg-amber-950/25 border-amber-500/40'
                      : 'bg-[#120A24]/90 border-purple-400/30'
              }`}
            >
              {/* Venue Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-display font-extrabold text-xs text-white truncate">
                      {venue.name}
                    </span>
                    {venue.is_demo && (
                      <span className="px-1.5 py-0.5 rounded bg-[#E5B869]/20 border border-[#E5B869]/50 text-[8.5px] font-extrabold uppercase tracking-wider text-[#F7DC9E]">
                        Demo Sandbox
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[8.5px] font-extrabold uppercase tracking-wider border ${
                        venue.status === 'active'
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : venue.status === 'suspended'
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                            : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                      }`}
                    >
                      {venue.status}
                    </span>
                  </div>
                  <p className="text-[10px] text-purple-200/70 truncate mt-0.5">
                    /{venue.slug} • {venue.owner_email || 'Sandbox Only'} •{' '}
                    {(venue.fee_rate_bps / 100).toFixed(2)}% cut •{' '}
                    {formatPhpCurrency(venue.setup_fee_php || 0)} setup
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[8.5px] uppercase tracking-wider text-purple-300/65 block">
                    Nix Earnings
                  </span>
                  <span className="font-display font-extrabold text-xs text-amber-300 tabular-nums">
                    {formatPhpCurrency(venueEarnings + (venue.setup_fee_php || 0))}
                  </span>
                </div>
              </div>

              {/* Per-Venue Feature Flags */}
              <div className="grid grid-cols-2 gap-1.5">
                {FLAG_LABELS.map((flag) => {
                  const enabled = Boolean(venue.feature_flags?.[flag.key]);
                  return (
                    <button
                      key={flag.key}
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        await onToggleFeatureFlag(venue.id, flag.key);
                        const nextFlags = {
                          ...venue.feature_flags,
                          [flag.key]: !enabled,
                        };
                        void handleServerAdminAction(
                          venue.id,
                          { action: 'toggle_flag', featureFlags: nextFlags },
                          `${venue.name}: ${flag.label} ${!enabled ? 'enabled' : 'disabled'}`
                        );
                      }}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-between transition-colors cursor-pointer ${
                        enabled
                          ? 'bg-purple-600/25 border-purple-400/45 text-white'
                          : 'bg-black/30 border-white/10 text-purple-300/50'
                      }`}
                    >
                      <span>{flag.label}</span>
                      <span className={enabled ? 'text-emerald-300' : 'text-rose-300/70'}>
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Tenant Pricing & Lifecycle Actions */}
              {!venue.is_demo && (
                <div className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setPricingVenueId((prev) => (prev === venue.id ? null : venue.id));
                      setFeePctInput((venue.fee_rate_bps / 100).toFixed(2));
                      setSetupFeeInput(String(venue.setup_fee_php || 0));
                    }}
                    className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[9.5px] font-bold text-amber-200 cursor-pointer"
                  >
                    Fee &amp; Setup
                  </button>

                  {venue.status === 'active' ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          await onUpdateVenueStatus(venue.id, 'suspended');
                          void handleServerAdminAction(
                            venue.id,
                            { action: 'set_status', status: 'suspended' },
                            `${venue.name} suspended`
                          );
                        }}
                        className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[9.5px] font-bold text-amber-200 cursor-pointer"
                      >
                        Suspend
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          await onUpdateVenueStatus(venue.id, 'revoked');
                          void handleServerAdminAction(
                            venue.id,
                            { action: 'set_status', status: 'revoked' },
                            `${venue.name} revoked`
                          );
                        }}
                        className="px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[9.5px] font-bold text-rose-200 cursor-pointer"
                      >
                        Revoke
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        await onUpdateVenueStatus(venue.id, 'active');
                        void handleServerAdminAction(
                          venue.id,
                          { action: 'set_status', status: 'active' },
                          `${venue.name} reactivated`
                        );
                      }}
                      className="px-2 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[9.5px] font-bold text-emerald-200 cursor-pointer"
                    >
                      Reactivate
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleServerAdminAction(
                        venue.id,
                        { action: 'force_reauth' },
                        `Forced re-authentication for ${venue.name}`
                      )
                    }
                    className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-purple-400/30 text-[9.5px] font-bold text-purple-100 cursor-pointer"
                  >
                    Force Re-Auth
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTransferTargetVenueId((prev) => (prev === venue.id ? null : venue.id));
                      setNewOwnerEmail(venue.owner_email || '');
                    }}
                    className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-purple-400/30 text-[9.5px] font-bold text-purple-100 cursor-pointer"
                  >
                    Transfer Owner
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await onDeleteTenant(venue.id);
                      void handleServerAdminAction(
                        venue.id,
                        { action: 'delete_tenant' },
                        `Deleted tenant ${venue.name}`
                      );
                    }}
                    className="px-2 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-[9.5px] font-bold text-rose-200 cursor-pointer"
                  >
                    Delete Tenant
                  </button>
                </div>
              )}

              {pricingVenueId === venue.id && (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <div>
                    <span className="text-[8.5px] uppercase text-purple-300/75 block mb-0.5">
                      Fee Cut %
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      value={feePctInput}
                      onChange={(e) => setFeePctInput(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-md bg-[#080412] border border-amber-400/35 text-[11px] text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="text-[8.5px] uppercase text-purple-300/75 block mb-0.5">
                      Setup Fee ₱
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={setupFeeInput}
                      onChange={(e) => setSetupFeeInput(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-md bg-[#080412] border border-amber-400/35 text-[11px] text-white tabular-nums"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        const bps = Math.round((parseFloat(feePctInput) || 0) * 100);
                        const setup = Math.max(0, parseFloat(setupFeeInput) || 0);
                        await onUpdateVenuePricing(venue.id, bps, setup);
                        void handleServerAdminAction(
                          venue.id,
                          { action: 'update_pricing', feeRateBps: bps, setupFeePhp: setup },
                          `Updated ${venue.name}: ${(bps / 100).toFixed(2)}% cut + ${formatPhpCurrency(setup)} setup`
                        );
                        setPricingVenueId(null);
                      }}
                      className="w-full py-1.5 rounded-md bg-amber-500 text-[#140D04] text-[10px] font-extrabold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              {transferTargetVenueId === venue.id && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="email"
                    value={newOwnerEmail}
                    onChange={(e) => setNewOwnerEmail(e.target.value)}
                    placeholder="new-owner@club.com"
                    className="flex-1 px-2.5 py-1.5 rounded-md bg-[#080412] border border-purple-400/35 text-[11px] text-white"
                  />
                  <button
                    type="button"
                    disabled={!newOwnerEmail.trim() || isBusy}
                    onClick={() => {
                      void handleServerAdminAction(
                        venue.id,
                        { action: 'transfer_owner', newOwnerEmail: newOwnerEmail.trim() },
                        `Owner transferred to ${newOwnerEmail.trim()}`
                      );
                      setTransferTargetVenueId(null);
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-amber-500 text-[#140D04] text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
