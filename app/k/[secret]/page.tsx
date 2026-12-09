import type { Metadata, Viewport } from 'next';
import { cache, type CSSProperties } from 'react';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { supabase } from '@/lib/supabase';
import { pluralPl } from '@/lib/format';
import { maxTierStamps, nextRewardLabel, UUID_RE, type LoyaltyCardDesign, type LoyaltyTier } from '@/lib/owner-loyalty';
import { giftReady, shortCode } from '@/lib/wallet-card';
import LoyaltyCardFace from '@/components/owner/LoyaltyCardFace';
import { Wordmark } from '@/components/SpootLogo';
import CardClient from './CardClient';
import StampStrip from './StampStrip';

// Osobista karta stałego gościa bez konta. Adres zawiera tajny klucz karty (guest_secret), więc strona
// jest tylko dla gościa: kod QR pokazuje publiczne id (SPK:<id>), którym obsługa nabija pieczątkę.

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-manrope' });

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CREAM = '#fdf5ec';
const CARD = '#eae5de';
const MANROPE = 'var(--font-manrope), sans-serif';

type Props = { params: { secret: string } };

type GuestCard = {
  id: string;
  secret: string;
  place_id: string;
  place_name: string;
  slug: string | null;
  place_image_url: string | null;
  stamp_count: number;
  tiers: LoyaltyTier[] | null;
  design: LoyaltyCardDesign | null;
  messages_consent: boolean;
  last_message: { body: string; created_at: string } | null;
  consent_gift: { reward: string; from: string | null } | null;
  active: boolean;
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: CREAM };

// cache: generateMetadata i strona pytają bazę raz. Nie-UUID od razu 404 (baza rzuciłaby błąd rzutowania).
const getCard = cache(async (secret: string) => {
  if (!UUID_RE.test(secret)) return null;
  const { data, error } = await supabase.rpc('get_guest_card', { p_guest_secret: secret });
  if (error) throw error;
  return data as GuestCard | null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const card = await getCard(params.secret);
  return {
    title: card ? `Karta · ${card.place_name}` : 'Karta stałego gościa · Spoot',
    robots: { index: false },
    // Nazwa skrótu na ekranie głównym iPhone'a. capable: false — skrót otwiera Safari, nie tryb
    // pełnoekranowy (bez przycisku wstecz, a link do .pkpass by się nie otworzył).
    appleWebApp: card ? { title: card.place_name, capable: false } : undefined,
  };
}

export default async function GuestCardPage({ params }: Props) {
  const card = await getCard(params.secret);
  if (!card) notFound();

  const tiers = [...(card.tiers ?? [])].sort((a, b) => a.stamps - b.stamps);
  const qr = await QRCode.toString(`SPK:${card.id}`, { type: 'svg', margin: 2, width: 216, color: { dark: '#000000', light: '#ffffff' } });
  const message = card.messages_consent ? card.last_message : null;
  // null = brak prezentu albo wydany; from null = oferta przy przełączniku zgody; z datą = do odbioru.
  const gift = card.consent_gift;
  const messageDate = message
    ? new Date(message.created_at).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Warsaw' })
    : null;

  return (
    <main className={manrope.variable} style={s.page}>
      <div style={s.column}>
        <header style={{ height: 56, display: 'flex', alignItems: 'center' }}>
          <Link href="/" aria-label="Spoot — strona główna" style={{ display: 'flex' }}><Wordmark size={22} /></Link>
        </header>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={s.eyebrow}>KARTA STAŁEGO GOŚCIA</span>
          <h1 style={s.h1}>{card.place_name}</h1>
        </div>

        {!card.active && <p style={s.note}>Program jest teraz wstrzymany.</p>}

        <LoyaltyCardFace
          name={card.place_name}
          meta=""
          progress={`${card.stamp_count} / ${maxTierStamps(tiers)}`}
          nextLabel={nextRewardLabel(card.stamp_count, tiers)}
          design={card.design}
          placeImageUrl={card.place_image_url}
        />
        <StampStrip count={card.stamp_count} tiers={tiers} design={card.design} placeImageUrl={card.place_image_url} />

        {card.active && gift?.from && (
          <section aria-label="Prezent" style={s.gift}>
            <span style={s.eyebrow}>PREZENT ZA ZGODĘ NA WIADOMOŚCI</span>
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 18 }}>{gift.reward}</span>
            <span style={{ fontSize: 14, color: INK2 }}>
              {giftReady(gift.from) ? 'Pokaż kod przy kasie, obsługa wyda prezent.' : 'Do odbioru od jutra. Pokaż wtedy kod przy kasie.'}
            </span>
          </section>
        )}

        {card.active && (
          <section aria-label="Kod karty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            {/* SVG z biblioteki qrcode, z naszego id — bez treści od użytkownika. */}
            <div style={{ background: '#ffffff', borderRadius: 16, padding: 12, lineHeight: 0 }} role="img" aria-label="Kod QR karty" dangerouslySetInnerHTML={{ __html: qr }} />
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 22, letterSpacing: 2 }}>{shortCode(card.id)}</span>
            <span style={{ fontSize: 14, color: INK2 }}>Pokaż kod przy kasie. Obsługa doda pieczątkę.</span>
          </section>
        )}

        <CardClient placeId={card.place_id} placeName={card.place_name} secret={card.secret} consent={card.messages_consent} giftOffer={gift && !gift.from ? gift.reward : null} />

        {message && (
          <section style={s.section}>
            <h2 style={s.h2}>Wiadomość · {messageDate}</h2>
            <p style={{ ...s.note, background: '#ffffff' }}>{message.body}</p>
          </section>
        )}

        {tiers.length > 0 && (
          <section style={s.section}>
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
        )}

        <p style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: INK2 }}>
          Dodaj tę stronę do ekranu głównego, żeby mieć kartę pod ręką.
        </p>

        <Link href={`/place/${card.slug ?? card.place_id}/menu`} style={{ alignSelf: 'flex-start', padding: '12px 0', fontFamily: MANROPE, fontWeight: 700, fontSize: 14, color: GREEN, textDecoration: 'underline' }}>
          Menu i opinie w Spoot
        </Link>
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
  section: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 },
  note: { margin: 0, background: CARD, borderRadius: 16, padding: 20, fontSize: 15, lineHeight: '22px' },
  gift: { display: 'flex', flexDirection: 'column', gap: 4, background: '#ffffff', border: `2px solid ${GREEN}`, borderRadius: 16, padding: '16px 20px' },
  tier: { background: CARD, borderRadius: 16, padding: '14px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 15 },
};
