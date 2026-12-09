import type { Metadata, Viewport } from 'next';
import { cache, type CSSProperties } from 'react';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { pluralPl } from '@/lib/format';
import { maxTierStamps, nextRewardLabel, type LoyaltyCardDesign, type LoyaltyTier } from '@/lib/owner-loyalty';
import LoyaltyCardFace from '@/components/owner/LoyaltyCardFace';
import { Wordmark } from '@/components/SpootLogo';
import AddCardForm from './AddCardForm';

// Tu prowadzi kod QR z plakatu w lokalu: gość dodaje kartę stałego gościa bez aplikacji i bez konta.
// Adres: /karta/<slug> albo /karta/<id lokalu> (lokale bez sluga).

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-manrope' });

const INK = '#03271a';
const INK2 = '#1e3028';
const CREAM = '#fdf5ec';
const CARD = '#eae5de';
const MANROPE = 'var(--font-manrope), sans-serif';

type Props = { params: { key: string } };

type WalletVenue = {
  place_id: string;
  place_name: string;
  slug: string | null;
  place_image_url: string | null;
  tiers: LoyaltyTier[] | null;
  design: LoyaltyCardDesign | null;
  consent_gift: string | null;
  active: boolean | null;
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: CREAM };

// cache: generateMetadata i strona pytają bazę raz.
const getVenue = cache(async (key: string) => {
  const { data, error } = await supabase.rpc('get_wallet_card_venue', { p_key: key });
  if (error) throw error;
  return data as WalletVenue | null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = await getVenue(params.key);
  return {
    title: venue ? `Karta stałego gościa — ${venue.place_name}` : 'Karta stałego gościa · Spoot',
    robots: { index: false },
  };
}

export default async function WalletCardPage({ params }: Props) {
  const venue = await getVenue(params.key);
  if (!venue) notFound();

  const tiers = [...(venue.tiers ?? [])].sort((a, b) => a.stamps - b.stamps);

  return (
    <main className={manrope.variable} style={s.page}>
      <div style={s.column}>
        <header style={{ height: 56, display: 'flex', alignItems: 'center' }}>
          <Link href="/" aria-label="Spoot — strona główna" style={{ display: 'flex' }}><Wordmark size={22} /></Link>
        </header>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={s.eyebrow}>KARTA STAŁEGO GOŚCIA</span>
          <h1 style={s.h1}>{venue.place_name}</h1>
        </div>

        {!venue.active ? (
          <p style={s.note}>Karta stałego gościa jest teraz niedostępna.</p>
        ) : (
          <>
            <p style={{ margin: 0, fontSize: 15, lineHeight: '22px', color: INK2 }}>
              Zbieraj pieczątki za wizyty i odbieraj nagrody. Bez aplikacji i bez zakładania konta.
            </p>
            <LoyaltyCardFace
              name={venue.place_name}
              meta=""
              progress={`0 / ${maxTierStamps(tiers)}`}
              nextLabel={nextRewardLabel(0, tiers)}
              design={venue.design}
              placeImageUrl={venue.place_image_url}
            />
            <AddCardForm placeId={venue.place_id} placeName={venue.place_name} gift={venue.consent_gift} />
            <section style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
              <h2 style={s.h2}>Nagrody</h2>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {tiers.map((t) => (
                  <li key={`${t.stamps}-${t.reward}`} style={s.tier}>
                    <span style={{ fontFamily: MANROPE, fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {t.stamps} {pluralPl(t.stamps, 'pieczątka', 'pieczątki', 'pieczątek')}
                    </span>
                    <span style={{ textAlign: 'right' }}>{t.reward}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

const s: Record<string, CSSProperties> = {
  page: { minHeight: '100vh', background: CREAM, color: INK, fontFamily: 'var(--font-manrope), system-ui, sans-serif', paddingBottom: 'calc(32px + env(safe-area-inset-bottom))' },
  column: { maxWidth: 480, margin: '0 auto', padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 16 },
  eyebrow: { fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 1.2, color: INK2 },
  h1: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 28, lineHeight: '34px' },
  h2: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 18 },
  note: { margin: 0, background: CARD, borderRadius: 16, padding: 20, fontSize: 15, lineHeight: '22px' },
  tier: { background: CARD, borderRadius: 16, padding: '14px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 15 },
};
