import type { Metadata, Viewport } from 'next';
import { cache, type CSSProperties } from 'react';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Wordmark } from '@/components/SpootLogo';
import { Booking } from './Booking';

// Rezerwacja stolika: /r/<slug albo id lokalu> (projekt: repo Spoot, docs/superpowers/specs/2026-12-08-rezerwacje-stolikow-design.md).
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'], variable: '--font-manrope' });

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CARD = '#eae5de';
const MANROPE = 'var(--font-manrope), sans-serif';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = { params: { slug: string } };

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#fdf5ec' };

const getPlace = cache(async (key: string) => {
  const { data } = await supabase
    .from('places')
    .select('id, slug, name, phone, district')
    .eq(UUID.test(key) ? 'id' : 'slug', key)
    .maybeSingle();
  return data as { id: string; slug: string | null; name: string; phone: string | null; district: string | null } | null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const place = await getPlace(params.slug);
  if (!place) return { title: 'Miejsce nie znalezione - Spoot' };
  return {
    title: `Rezerwacja stolika — ${place.name} | Spoot`,
    description: `Zarezerwuj stolik w ${place.name} online. Bezpłatnie, w minutę.`,
  };
}

export default async function BookingPage({ params }: Props) {
  const place = await getPlace(params.slug);
  if (!place) {
    return (
      <main className={manrope.variable} style={st.page}>
        <div style={{ ...st.column, minHeight: '100vh', padding: 24, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <Wordmark size={28} />
          <h1 style={{ margin: '24px 0 0', fontFamily: MANROPE, fontWeight: 700, fontSize: 22 }}>Nie znaleźliśmy tego miejsca</h1>
          <p style={{ margin: 0, fontSize: 14, color: INK2 }}>Mogło zostać usunięte albo link jest nieaktualny.</p>
          <Link href="/" style={{ padding: 12, fontSize: 14, color: GREEN, textDecoration: 'underline' }}>Strona główna</Link>
        </div>
      </main>
    );
  }

  // Stoliki do rezerwacji online: tylko sale, w których jest choć jeden taki stolik.
  const [settings, rooms, tables] = await Promise.all([
    supabase.from('reservation_settings').select('enabled, auto_confirm, max_days_ahead').eq('place_id', place.id).maybeSingle(),
    supabase.from('reservation_rooms').select('id, name').eq('place_id', place.id).eq('active', true).order('position'),
    supabase.from('reservation_tables').select('room_id').eq('place_id', place.id).eq('online', true).eq('archived', false),
  ]);
  const placePath = place.slug ? `/place/${place.slug}/menu` : `/place/${place.id}`;
  const tel = place.phone ? `tel:${place.phone.replace(/\s/g, '')}` : null;

  if (!settings.data?.enabled) {
    return (
      <main className={manrope.variable} style={st.page}>
        <div style={{ ...st.column, padding: '24px 16px' }}>
          <Wordmark size={22} />
          <div style={{ marginTop: 16, padding: 20, borderRadius: 20, background: CARD, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span style={{ fontSize: 13, color: INK2 }}>{place.name}</span>
            <h1 style={{ margin: 0, fontFamily: MANROPE, fontWeight: 800, fontSize: 22, lineHeight: '28px' }}>Ten lokal nie przyjmuje rezerwacji online</h1>
            {tel && <a href={tel} style={st.primary}>Zadzwoń do lokalu</a>}
          </div>
          <Link href={placePath} style={{ alignSelf: 'center', padding: 12, fontFamily: MANROPE, fontWeight: 700, fontSize: 14, color: GREEN }}>Wróć do strony lokalu</Link>
        </div>
      </main>
    );
  }

  const withTables = new Set((tables.data ?? []).map((t) => t.room_id as string));
  return (
    <main className={manrope.variable} style={st.page}>
      <Booking
        place={{ id: place.id, name: place.name, district: place.district, phone: place.phone }}
        placePath={placePath}
        autoConfirm={settings.data.auto_confirm !== false}
        maxDaysAhead={settings.data.max_days_ahead ?? 60}
        rooms={((rooms.data ?? []) as { id: string; name: string }[]).filter((r) => withTables.has(r.id))}
      />
    </main>
  );
}

const st: Record<string, CSSProperties> = {
  page: { minHeight: '100vh', background: '#fdf5ec', color: INK },
  column: { maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 },
  primary: {
    height: 48, borderRadius: 16, background: INK, color: '#fff', textDecoration: 'none', display: 'flex', alignItems: 'center',
    justifyContent: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 15,
  },
};
