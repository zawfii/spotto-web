import { maxTierStamps, resolveCardDesign, type LoyaltyCardDesign, type LoyaltyTier } from '@/lib/owner-loyalty';
import { labelColor, stampLayout } from '@/lib/wallet-card';

// Pieczątki jak na pasku karty w Apple Wallet (guest-pass/images.ts w repo Spoot), żeby karta na
// Androidzie wyglądała tak samo: zebrana = logo lokalu albo ptaszek, pusta = obwódka, na pustym progu
// prezent. Ptaszek i prezent rysowane w jednostkach kółka o promieniu 23 (jak w Wallet).
const SURFACE = '#fdf5ec'; // pod logo, jak kółko z logo w LoyaltyCardFace

type Props = { count: number; tiers: LoyaltyTier[]; design: LoyaltyCardDesign | null; placeImageUrl: string | null };

export default function StampStrip({ count, tiers, design, placeImageUrl }: Props) {
  const max = maxTierStamps(tiers);
  if (!max || max > 50) return null; // ponytail: jak w guest-pass stripStamps — powyżej 50 kółek nie rysujemy
  const { palette, logo } = resolveCardDesign(design, placeImageUrl);
  const mark = labelColor(palette);
  const n = Math.max(0, Math.min(count, max));
  const inner = 23 * 0.86;

  return (
    <svg
      viewBox="0 0 375 144"
      role="img"
      aria-label={`Pieczątki: ${n} z ${max}`}
      className="mx-auto block w-full max-w-[358px] rounded-2xl border border-spoot-ink/10"
      style={{ background: palette.bg }}
    >
      <defs>
        <clipPath id="stamp-logo" clipPathUnits="objectBoundingBox">
          <circle cx="0.5" cy="0.5" r="0.5" />
        </clipPath>
      </defs>
      {stampLayout(max).map(({ x, y, r }, i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${r / 23})`}>
          {i < n ? (
            <>
              <circle r="23" fill={mark} />
              {logo ? (
                <>
                  <circle r={inner} fill={SURFACE} />
                  <image href={logo} x={-inner} y={-inner} width={2 * inner} height={2 * inner} preserveAspectRatio="xMidYMid slice" clipPath="url(#stamp-logo)" />
                </>
              ) : (
                <path d="M-9 .5L-3 6.5L9 -6.5" fill="none" stroke={palette.bg} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              )}
            </>
          ) : (
            <>
              <circle r="21.5" fill={mark} fillOpacity="0.1" stroke={mark} strokeOpacity="0.45" strokeWidth="2.5" />
              {tiers.some(t => t.stamps === i + 1) && (
                <g transform="translate(-10 -10)" fill="none" stroke={mark} strokeWidth="2.4" strokeLinejoin="round">
                  <rect x="1" y="7" width="18" height="12" rx="1.5" />
                  <rect x="0" y="4" width="20" height="4" rx="1" />
                  <path d="M10 4v15" />
                  <path d="M10 4c-2-4-7-4-6 0M10 4c2-4 7-4 6 0" strokeLinecap="round" />
                </g>
              )}
            </>
          )}
        </g>
      ))}
    </svg>
  );
}
