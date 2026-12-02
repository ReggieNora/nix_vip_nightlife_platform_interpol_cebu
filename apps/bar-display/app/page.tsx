import { isNixDemoMode, type DrinkTicket, type PromoterAttribution } from '@nix/database';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';

const KIOSK_LANES: Array<{ label: string; status: DrinkTicket['status']; count: number }> = [
  { label: 'Incoming / Pending', status: 'pending', count: 0 },
  { label: 'Dispatched to Bar', status: 'sent', count: 0 },
  { label: 'Fulfilled by Bar', status: 'fulfilled_bar', count: 0 },
];

const SAMPLE_PROMOTER_REF: PromoterAttribution['ref_code'] = 'marco';

export default function BarDisplayPage() {
  const demo = isNixDemoMode();

  return (
    <main className="relative min-h-[100dvh] w-full bg-midnight text-purple-50 flex flex-col overflow-hidden">
      <div className="absolute top-0 inset-x-0 h-56 bg-gradient-to-b from-purple-900/30 via-fuchsia-950/10 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 inset-x-0 h-36 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

      <header className="relative z-10 px-6 py-4 border-b border-purple-500/20 bg-plum/80 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-velvet border border-purple-400/40 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.28)]">
            <svg className="w-6 h-6 text-purple-300" viewBox={NIX_CAT_EMBLEM.viewBox} fill="none">
              <path
                d={NIX_CAT_EMBLEM.silhouettePath}
                fill="currentColor"
                stroke={NIX_CAT_EMBLEM.strokeColor}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
              <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
            </svg>
          </div>
          <div>
            <h1 className="font-display font-extrabold text-xl tracking-wide text-white">
              Nix Bar Dispatch
            </h1>
            <p className="text-xs uppercase tracking-[0.26em] text-purple-300/80 font-semibold">
              {INTERPOL_CEBU_BRAND.name} • {INTERPOL_CEBU_BRAND.city} Kiosk
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-purple-500/20 border border-purple-400/40 text-purple-200">
            {demo ? 'DEMO MODE' : 'REALTIME LIVE'}
          </span>
          <span className="font-mono text-xs text-purple-300/80">PORT 3002</span>
        </div>
      </header>

      <section className="relative z-10 flex-1 p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        {KIOSK_LANES.map((lane) => (
          <div
            key={lane.status}
            className="rounded-3xl bg-plum/85 border border-purple-500/25 p-5 flex flex-col justify-between min-h-[260px]"
          >
            <div className="flex items-center justify-between border-b border-purple-500/15 pb-3">
              <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
                {lane.label}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-velvet border border-purple-400/35 text-xs font-extrabold text-purple-200 tabular-nums">
                {lane.count}
              </span>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
              <p className="text-sm font-semibold text-purple-100">Queue Ready</p>
              <p className="text-xs text-purple-300/70 mt-1">
                Listening for <code className="text-purple-200">DrinkTicket</code> status{' '}
                <code className="text-purple-200">{lane.status}</code>
              </p>
            </div>

            <div className="pt-3 border-t border-purple-500/15 flex items-center justify-between text-[11px] text-purple-300/70">
              <span>Venue: {INTERPOL_CEBU_BRAND.venueId}</span>
              <span className="font-mono">?ref={SAMPLE_PROMOTER_REF}</span>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
