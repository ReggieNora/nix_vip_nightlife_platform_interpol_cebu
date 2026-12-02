import { isNixDemoMode, type DrinkTicket, type VipTable } from '@nix/database';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';

const SAMPLE_TICKET: DrinkTicket = {
  id: 'tkt-preview-01',
  idempotency_key: 'idem-v4-0001',
  table_id: 'V4',
  items: [
    { sku_id: 'greygoose', name: 'Grey Goose Vodka + Mixers', qty: 1, unit_price_php: 6500 },
    { sku_id: 'moet', name: 'Moët & Chandon Impérial', qty: 1, unit_price_php: 8500 },
  ],
  status: 'cached',
  created_at: '2026-12-05T23:15:00+08:00',
  venue_id: INTERPOL_CEBU_BRAND.venueId,
};

const SAMPLE_TABLE_CODE: VipTable['code'] = 'V4';

export default function StaffPosPage() {
  const demo = isNixDemoMode();

  return (
    <main className="relative h-full w-full max-w-[430px] bg-midnight sm:rounded-[2.25rem] sm:border sm:border-purple-500/25 sm:shadow-[0_0_60px_rgba(139,92,246,0.2)] flex flex-col overflow-hidden">
      <div className="absolute top-0 inset-x-0 h-44 bg-gradient-to-b from-purple-900/30 via-fuchsia-950/10 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

      <header className="relative z-10 px-4 pt-4 pb-3 border-b border-purple-500/15 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-plum border border-purple-400/35 flex items-center justify-center">
            <svg className="w-5 h-5 text-purple-300" viewBox={NIX_CAT_EMBLEM.viewBox} fill="none">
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
            <h1 className="font-display font-extrabold text-sm tracking-wide text-white">
              Nix Staff BYOD
            </h1>
            <p className="text-[10px] uppercase tracking-[0.22em] text-purple-300/80 font-semibold">
              {INTERPOL_CEBU_BRAND.name} • {INTERPOL_CEBU_BRAND.city}
            </p>
          </div>
        </div>

        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 border border-purple-400/35 text-purple-200">
          {demo ? 'DEMO' : 'LIVE'}
        </span>
      </header>

      <section className="relative z-10 flex-1 p-4 flex flex-col justify-between gap-4 overflow-y-auto">
        <div className="space-y-3">
          <div className="rounded-2xl bg-plum/90 border border-purple-500/25 p-4 space-y-1.5">
            <span className="text-[10px] uppercase tracking-widest text-purple-300 font-bold">
              Isolated Mobile Container • Port 3001
            </span>
            <h2 className="font-display font-extrabold text-base text-white">
              Tableside Runner &amp; Bottle Ticket Queue
            </h2>
            <p className="text-xs text-purple-200/75 leading-relaxed">
              Connected to <code className="text-purple-200">@nix/database</code> and{' '}
              <code className="text-purple-200">@nix/ui</code>. Ready for offline-resilient
              idempotent drink ticketing.
            </p>
          </div>

          <div className="rounded-2xl bg-velvet/75 border border-purple-400/25 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">
                Booth {SAMPLE_TABLE_CODE} • Preview Ticket
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-400/35">
                {SAMPLE_TICKET.status}
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-purple-100/85">
              {SAMPLE_TICKET.items.map((item) => (
                <li key={item.sku_id} className="flex justify-between tabular-nums">
                  <span>
                    {item.qty}× {item.name}
                  </span>
                  <span className="text-purple-300">
                    ₱{item.unit_price_php.toLocaleString('en-PH')}
                  </span>
                </li>
              ))}
            </ul>
            <p className="font-mono text-[10px] text-purple-300/60 pt-1 border-t border-purple-500/15">
              key: {SAMPLE_TICKET.idempotency_key}
            </p>
          </div>
        </div>

        <footer className="rounded-2xl bg-plum/80 border border-purple-500/20 px-3.5 py-2.5 flex items-center justify-between text-[11px] text-purple-200/80">
          <span>Venue: {INTERPOL_CEBU_BRAND.venueId}</span>
          <span className="font-mono text-purple-300">:3001</span>
        </footer>
      </section>
    </main>
  );
}
