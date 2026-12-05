'use client';

import { EVENT_NIGHTS } from '@/lib/mock-data';

interface EventPromoBannerProps {
  selectedDate: string;
}

const UPWARD_FADE_MASK_STYLE = {
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 38%, black 100%)',
  maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 38%, black 100%)',
} as const;

function LadiesNightArtwork() {
  return (
    <svg
      viewBox="0 0 430 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
    >
      <defs>
        <radialGradient id="ln-bg-glow" cx="50%" cy="62%" r="68%">
          <stop offset="0%" stopColor="#EC4899" stopOpacity="0.62" />
          <stop offset="42%" stopColor="#9333EA" stopOpacity="0.48" />
          <stop offset="78%" stopColor="#2E1065" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#090414" stopOpacity="0.96" />
        </radialGradient>
        <linearGradient id="ln-beam-pink" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F472B6" stopOpacity="0" />
          <stop offset="45%" stopColor="#F472B6" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#EC4899" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ln-beam-violet" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#C084FC" stopOpacity="0" />
          <stop offset="48%" stopColor="#A855F7" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#7E22CE" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="ln-glass-stroke" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FDF2F8" />
          <stop offset="50%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>
        <linearGradient id="ln-liquid" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#EC4899" stopOpacity="0.65" />
        </linearGradient>
        <filter id="ln-neon-blur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="ln-bokeh-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* Deep Velvet Magenta-Violet Club Canvas */}
      <rect width="430" height="220" fill="#0B0518" />
      <rect width="430" height="220" fill="url(#ln-bg-glow)" />

      {/* Sweeping Magenta & Violet Neon Laser Beams */}
      <polygon points="35,0 110,0 245,220 150,220" fill="url(#ln-beam-pink)" />
      <polygon points="395,0 320,0 185,220 280,220" fill="url(#ln-beam-violet)" />
      <line x1="0" y1="36" x2="430" y2="148" stroke="#F472B6" strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="430" y1="28" x2="0" y2="152" stroke="#C084FC" strokeWidth="1.2" strokeOpacity="0.42" />
      <line x1="72" y1="0" x2="345" y2="220" stroke="#F9A8D4" strokeWidth="0.9" strokeOpacity="0.35" />
      <line x1="358" y1="0" x2="85" y2="220" stroke="#D8B4FE" strokeWidth="0.9" strokeOpacity="0.35" />

      {/* Soft Glowing Bokeh Light Orbs */}
      <g filter="url(#ln-bokeh-blur)">
        <circle cx="58" cy="86" r="24" fill="#EC4899" fillOpacity="0.42" />
        <circle cx="132" cy="56" r="18" fill="#C084FC" fillOpacity="0.38" />
        <circle cx="308" cy="60" r="22" fill="#F472B6" fillOpacity="0.4" />
        <circle cx="378" cy="96" r="26" fill="#A855F7" fillOpacity="0.42" />
        <circle cx="215" cy="108" r="46" fill="#EC4899" fillOpacity="0.28" />
      </g>
      <circle cx="84" cy="112" r="5" fill="#FBCFE8" fillOpacity="0.65" />
      <circle cx="146" cy="94" r="3.5" fill="#E9D5FF" fillOpacity="0.7" />
      <circle cx="294" cy="96" r="4" fill="#FBCFE8" fillOpacity="0.65" />
      <circle cx="348" cy="72" r="5.5" fill="#F472B6" fillOpacity="0.55" />

      {/* Stylish Nightlife Party Silhouettes Framing Left & Right */}
      <g fill="#120726" fillOpacity="0.86">
        {/* Left VIP group silhouette */}
        <circle cx="44" cy="114" r="13" />
        <path d="M22,220 C24,168 30,142 44,132 C58,142 64,168 68,220 Z" />
        <path d="M54,148 L78,120 L84,125 L62,156 Z" />
        <circle cx="88" cy="126" r="11.5" />
        <path d="M68,220 C72,174 77,150 88,142 C100,150 105,174 109,220 Z" />

        {/* Right VIP group silhouette */}
        <circle cx="386" cy="114" r="13" />
        <path d="M362,220 C366,168 372,142 386,132 C400,142 406,168 408,220 Z" />
        <path d="M376,148 L352,120 L346,125 L368,156 Z" />
        <circle cx="342" cy="126" r="11.5" />
        <path d="M321,220 C325,174 330,150 342,142 C353,150 358,174 362,220 Z" />
      </g>

      {/* Center Stylized Clinking Neon Champagne Flutes */}
      <g filter="url(#ln-neon-blur)">
        {/* Left tilted champagne flute */}
        <g transform="translate(194, 96) rotate(-17)">
          <path
            d="M-11,-38 L11,-38 L8,2 C7,10 3,14 0,14 C-3,14 -7,10 -8,2 Z"
            fill="rgba(236,72,153,0.16)"
            stroke="url(#ln-glass-stroke)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M-8,-14 L8,-14 L6.5,1 C5.5,7 2.5,10 0,10 C-2.5,10 -5.5,7 -6.5,1 Z" fill="url(#ln-liquid)" />
          <line x1="0" y1="14" x2="0" y2="48" stroke="url(#ln-glass-stroke)" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="0" cy="49" rx="13" ry="3.2" fill="none" stroke="url(#ln-glass-stroke)" strokeWidth="1.8" />
        </g>

        {/* Right tilted champagne flute */}
        <g transform="translate(236, 96) rotate(17)">
          <path
            d="M-11,-38 L11,-38 L8,2 C7,10 3,14 0,14 C-3,14 -7,10 -8,2 Z"
            fill="rgba(168,85,247,0.18)"
            stroke="url(#ln-glass-stroke)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M-8,-14 L8,-14 L6.5,1 C5.5,7 2.5,10 0,10 C-2.5,10 -5.5,7 -6.5,1 Z" fill="url(#ln-liquid)" />
          <line x1="0" y1="14" x2="0" y2="48" stroke="url(#ln-glass-stroke)" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="0" cy="49" rx="13" ry="3.2" fill="none" stroke="url(#ln-glass-stroke)" strokeWidth="1.8" />
        </g>

        {/* Clink Spark Starburst & Rising Bubbles */}
        <g stroke="#FDF2F8" strokeWidth="1.8" strokeLinecap="round">
          <line x1="215" y1="42" x2="215" y2="54" />
          <line x1="204" y1="49" x2="211" y2="55" />
          <line x1="226" y1="49" x2="219" y2="55" />
        </g>
        <circle cx="215" cy="64" r="2.2" fill="#FDE68A" />
        <circle cx="207" cy="57" r="1.5" fill="#FBCFE8" />
        <circle cx="224" cy="56" r="1.6" fill="#E9D5FF" />
        <circle cx="215" cy="36" r="1.4" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

function DjKikoLiveArtwork() {
  const eqHeights = [22, 38, 52, 34, 64, 48, 76, 58, 42, 68, 82, 54, 46, 72, 60, 44, 66, 36, 50, 28];

  return (
    <svg
      viewBox="0 0 430 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
    >
      <defs>
        <radialGradient id="dk-bg-glow" cx="50%" cy="56%" r="72%">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.46" />
          <stop offset="36%" stopColor="#A855F7" stopOpacity="0.5" />
          <stop offset="72%" stopColor="#3B0764" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#070412" stopOpacity="0.98" />
        </radialGradient>
        <linearGradient id="dk-laser-cyan" x1="50%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="dk-laser-magenta" x1="50%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E879F9" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="dk-eq-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="50%" stopColor="#E879F9" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id="dk-deck-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="50%" stopColor="#F0ABFC" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <filter id="dk-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Deep Club Canvas & Stage Radial Glow */}
      <rect width="430" height="220" fill="#070412" />
      <rect width="430" height="220" fill="url(#dk-bg-glow)" />

      {/* Fanning Electric Cyan & Magenta Laser Beams */}
      <polygon points="215,12 18,220 96,220" fill="url(#dk-laser-cyan)" opacity="0.55" />
      <polygon points="215,12 334,220 412,220" fill="url(#dk-laser-magenta)" opacity="0.55" />
      <polygon points="215,12 135,220 295,220" fill="url(#dk-laser-cyan)" opacity="0.24" />
      <line x1="215" y1="8" x2="22" y2="180" stroke="#67E8F9" strokeWidth="1.2" strokeOpacity="0.55" />
      <line x1="215" y1="8" x2="408" y2="180" stroke="#F0ABFC" strokeWidth="1.2" strokeOpacity="0.55" />
      <line x1="215" y1="8" x2="98" y2="220" stroke="#A855F7" strokeWidth="1" strokeOpacity="0.45" />
      <line x1="215" y1="8" x2="332" y2="220" stroke="#22D3EE" strokeWidth="1" strokeOpacity="0.45" />

      {/* Equalizer Spectrum Bars Across Mid-Ground */}
      <g opacity="0.55">
        {eqHeights.map((h, idx) => {
          const x = 18 + idx * 20;
          return (
            <rect
              key={idx}
              x={x}
              y={142 - h}
              width="11"
              height={h}
              rx="3"
              fill="url(#dk-eq-grad)"
            />
          );
        })}
      </g>

      {/* Flowing Neon Audio Waveform Ribbons */}
      <path
        d="M0,122 Q54,88 108,118 T215,112 T322,120 T430,104"
        fill="none"
        stroke="#67E8F9"
        strokeWidth="1.6"
        strokeOpacity="0.65"
        filter="url(#dk-glow)"
      />
      <path
        d="M0,130 Q62,152 124,124 T248,128 T366,112 T430,128"
        fill="none"
        stroke="#E879F9"
        strokeWidth="1.4"
        strokeOpacity="0.55"
      />

      {/* DJ Silhouette Wearing Glowing Headphones */}
      <g>
        {/* Head & Shoulders */}
        <path
          d="M174,142 C178,114 192,102 215,102 C238,102 252,114 256,142 Z"
          fill="#0E0720"
          stroke="#C084FC"
          strokeWidth="1.2"
          strokeOpacity="0.55"
        />
        <circle cx="215" cy="84" r="15" fill="#0E0720" stroke="#67E8F9" strokeWidth="1.2" strokeOpacity="0.6" />
        {/* Neon Headphones */}
        <path
          d="M198,84 C198,66 232,66 232,84"
          fill="none"
          stroke="#67E8F9"
          strokeWidth="2.8"
          strokeLinecap="round"
          filter="url(#dk-glow)"
        />
        <rect x="194" y="79" width="6" height="13" rx="3" fill="#22D3EE" filter="url(#dk-glow)" />
        <rect x="230" y="79" width="6" height="13" rx="3" fill="#E879F9" filter="url(#dk-glow)" />
      </g>

      {/* Neon DJ Booth & Twin Illuminated Turntables */}
      <g filter="url(#dk-glow)">
        <path
          d="M118,142 L312,142 L326,168 L104,168 Z"
          fill="#100824"
          fillOpacity="0.92"
          stroke="url(#dk-deck-stroke)"
          strokeWidth="1.8"
        />
        {/* Left Jog Wheel */}
        <ellipse cx="162" cy="155" rx="24" ry="7.5" fill="#090418" stroke="#22D3EE" strokeWidth="1.8" />
        <ellipse cx="162" cy="155" rx="9" ry="2.8" fill="#22D3EE" fillOpacity="0.4" stroke="#67E8F9" strokeWidth="1.2" />
        {/* Center Mixer Faders */}
        <rect x="200" y="148" width="30" height="14" rx="2.5" fill="#1B0E38" stroke="#E879F9" strokeWidth="1.2" />
        <line x1="207" y1="150" x2="207" y2="160" stroke="#67E8F9" strokeWidth="1.5" />
        <line x1="215" y1="150" x2="215" y2="160" stroke="#F0ABFC" strokeWidth="1.5" />
        <line x1="223" y1="150" x2="223" y2="160" stroke="#67E8F9" strokeWidth="1.5" />
        {/* Right Jog Wheel */}
        <ellipse cx="268" cy="155" rx="24" ry="7.5" fill="#090418" stroke="#E879F9" strokeWidth="1.8" />
        <ellipse cx="268" cy="155" rx="9" ry="2.8" fill="#E879F9" fillOpacity="0.4" stroke="#F5D0FE" strokeWidth="1.2" />
      </g>

      {/* Energized Crowd & Raised-Hands Silhouette Horizon */}
      <path
        d="M0,220 L0,178 L14,172 L24,150 L31,152 L28,176 L46,166 L54,145 L62,147 L58,174 L78,169 L92,154 L99,157 L96,180 L122,178 L142,188 L288,188 L308,178 L334,180 L331,157 L338,154 L352,169 L372,174 L368,147 L376,145 L384,166 L402,176 L399,152 L406,150 L416,172 L430,178 L430,220 Z"
        fill="#080414"
        fillOpacity="0.92"
      />
    </svg>
  );
}

function MidnightBassArtwork() {
  return (
    <svg
      viewBox="0 0 430 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
    >
      <defs>
        <radialGradient id="mb-bg-glow" cx="50%" cy="54%" r="72%">
          <stop offset="0%" stopColor="#6366F1" stopOpacity="0.56" />
          <stop offset="38%" stopColor="#7C3AED" stopOpacity="0.48" />
          <stop offset="72%" stopColor="#1E1B4B" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#050311" stopOpacity="0.98" />
        </radialGradient>
        <linearGradient id="mb-strobe-left" x1="25%" y1="0%" x2="55%" y2="100%">
          <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mb-strobe-right" x1="75%" y1="0%" x2="45%" y2="100%">
          <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#6D28D9" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mb-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="50%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <filter id="mb-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Deep Underground Indigo-Violet Canvas */}
      <rect width="430" height="220" fill="#050311" />
      <rect width="430" height="220" fill="url(#mb-bg-glow)" />

      {/* Dramatic Strobe Light Cones */}
      <polygon points="88,0 132,0 240,220 120,220" fill="url(#mb-strobe-left)" opacity="0.72" />
      <polygon points="342,0 298,0 190,220 310,220" fill="url(#mb-strobe-right)" opacity="0.72" />
      <polygon points="196,0 234,0 278,220 152,220" fill="url(#mb-strobe-left)" opacity="0.34" />

      {/* Concentric Glowing Subwoofer Soundwave Rings (Center Pulse) */}
      <g fill="none" filter="url(#mb-glow)">
        <circle cx="215" cy="110" r="102" stroke="#4F46E5" strokeWidth="1.2" strokeOpacity="0.38" strokeDasharray="6 6" />
        <circle cx="215" cy="110" r="78" stroke="url(#mb-ring-grad)" strokeWidth="1.8" strokeOpacity="0.58" />
        <circle cx="215" cy="110" r="54" stroke="#818CF8" strokeWidth="2.2" strokeOpacity="0.78" />
        <circle cx="215" cy="110" r="32" stroke="#C4B5FD" strokeWidth="2.4" strokeOpacity="0.9" />
        <circle cx="215" cy="110" r="14" fill="#312E81" fillOpacity="0.7" stroke="#93C5FD" strokeWidth="1.8" />
      </g>

      {/* Dual Flanking Bass Speaker Cones */}
      <g opacity="0.72">
        <circle cx="62" cy="114" r="34" fill="#0C0A24" stroke="#6366F1" strokeWidth="1.6" />
        <circle cx="62" cy="114" r="22" fill="none" stroke="#8B5CF6" strokeWidth="1.3" strokeOpacity="0.75" />
        <circle cx="62" cy="114" r="9" fill="#1E1B4B" stroke="#93C5FD" strokeWidth="1.4" />

        <circle cx="368" cy="114" r="34" fill="#0C0A24" stroke="#8B5CF6" strokeWidth="1.6" />
        <circle cx="368" cy="114" r="22" fill="none" stroke="#60A5FA" strokeWidth="1.3" strokeOpacity="0.75" />
        <circle cx="368" cy="114" r="9" fill="#1E1B4B" stroke="#C4B5FD" strokeWidth="1.4" />
      </g>

      {/* Deep Sub-Bass Oscilloscope Frequency Waves */}
      <path
        d="M0,110 C28,74 56,146 84,110 C112,74 140,146 168,110 C196,62 234,158 262,110 C290,74 318,146 346,110 C374,74 402,146 430,110"
        fill="none"
        stroke="#93C5FD"
        strokeWidth="1.8"
        strokeOpacity="0.75"
        filter="url(#mb-glow)"
      />
      <path
        d="M0,118 C36,142 72,94 108,118 C144,142 180,94 215,118 C250,142 286,94 322,118 C358,142 394,94 430,118"
        fill="none"
        stroke="#A78BFA"
        strokeWidth="1.3"
        strokeOpacity="0.58"
      />

      {/* Underground Rave Floor Horizon */}
      <path
        d="M0,220 L0,182 Q44,166 86,184 Q124,174 162,190 L268,190 Q306,174 344,184 Q386,166 430,182 L430,220 Z"
        fill="#060314"
        fillOpacity="0.92"
      />
    </svg>
  );
}

function EventNightArtwork({ nightId }: { nightId: string }) {
  if (nightId === 'fri-4') return <LadiesNightArtwork />;
  if (nightId === 'fri-11') return <MidnightBassArtwork />;
  return <DjKikoLiveArtwork />;
}

export function EventPromoBanner({ selectedDate }: EventPromoBannerProps) {
  const activeNightId = EVENT_NIGHTS.some((n) => n.id === selectedDate)
    ? selectedDate
    : EVENT_NIGHTS[1].id;

  return (
    <section
      aria-label="Featured event promotion"
      data-testid="event-promo-banner"
      className="relative shrink-0 min-h-[190px] h-[190px] md:h-[220px] w-full overflow-hidden -mt-1 select-none"
    >
      {/* Pre-mounted Self-Contained Neon Club Promo Slides (Zero external file dependencies) */}
      {EVENT_NIGHTS.map((night) => {
        const isActive = night.id === activeNightId;

        return (
          <div
            key={night.id}
            aria-hidden={!isActive}
            data-event-slide={night.id}
            className={`absolute inset-0 transition-opacity duration-300 ease-out ${
              isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            {/* Upward-Faded Layered SVG + CSS Neon Club Visuals */}
            <div className="absolute inset-0" style={UPWARD_FADE_MASK_STYLE}>
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{ background: night.promoFallbackGradient }}
              />
              <EventNightArtwork nightId={night.id} />
            </div>

            {/* Subtle Bottom Contrast Anchor (Keeps typography crisp right above the VIP map) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
              style={{
                background:
                  'linear-gradient(to top, #07040F 0%, rgba(16, 12, 28, 0.82) 42%, transparent 100%)',
              }}
            />

            {/* Glowing Stylized Promotional Headline & Subtitle */}
            <div className="relative z-10 h-full w-full flex flex-col items-center justify-end pb-3 px-4 text-center">
              <h2
                className="font-display font-black text-[23px] sm:text-[26px] leading-none tracking-[0.15em] uppercase text-white pl-[0.15em]"
                style={{ textShadow: night.promoGlowCss }}
              >
                {night.promoTitle}
              </h2>
              <p className="mt-1.5 text-[9px] sm:text-[9.5px] font-extrabold tracking-[0.14em] uppercase text-purple-100/95 leading-snug max-w-[368px] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {night.promoSubtitle}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
