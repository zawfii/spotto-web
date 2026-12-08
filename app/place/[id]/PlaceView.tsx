import type { Metadata, Viewport } from 'next';
import { cache, type CSSProperties, type ReactNode } from 'react';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import { headers } from 'next/headers';
import { getOrdering, getPlaceDeals, getPlaceExtras, getPlaceLinks, getReservable, supabase, type PlaceDeal, type PlaceReview } from '@/lib/supabase';
import { bookingPath } from '@/lib/reservations';
import { pickMenuLang } from '@/lib/menu-lang';
import { dishName, menuDishScores, menuPrice, ratingColor as circleColor, relativePl } from '@/lib/format';
import { Wordmark } from '@/components/SpootLogo';
import { AppBridge, OpenAppButton, StoreLink } from '@/components/AppBridge';
import { Avatar } from '@/components/ui';
import { ShowMore } from '../../u/[username]/ProfileClient';
import { Badges, PlaceCard, TodayHours } from './PlaceClient';
import { MenuCard } from './MenuCard';
import { OrderProvider } from './Order';

// Tyle opinii widać od razu, reszta po „Pokaż wszystkie”.
const VISIBLE_REVIEWS = 5;

// Plus Jakarta Sans z apki odpada: next/font 14.2 wywraca się na jej plikach z Google Fonts.
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-manrope' });

// ID z eas.json (submit.production.ios.ascAppId) i pakiet z app.json.
const APP_STORE_URL = 'https://apps.apple.com/pl/app/id6822473524';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.spoot.app';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CREAM = '#fdf5ec';
const CARD = '#eae5de';
const HAIR = 'rgba(3,39,26,0.15)';
const MANROPE = 'var(--font-manrope), sans-serif';
const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' } as const;

export interface PlacePageProps {
  params: { id: string };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: CREAM };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Adres to /place/<uuid> albo /place/<slug>/menu (places.slug — lokale promowane w Google).
// cache(): metadane i strona pytają bazę raz na wejście.
const getPlaceData = cache(async (key: string) => {
  try {
    const { data, error } = await supabase
      .from('places')
      .select('id, slug, name, category, venue_type, district, address, phone, hours, price_range, image_url, avg_spotto_rating, spotto_ratings_count, editorial_summary, tags, atmosphere, lat, lng')
      .eq(UUID.test(key) ? 'id' : 'slug', key)
      .maybeSingle();

    if (error || !data) return null;
    return data;
  } catch (err) {
    console.error('Error fetching place:', err);
    return null;
  }
});
const getExtras = cache(getPlaceExtras);
const getLinks = cache(getPlaceLinks);

// Jeden adres dla Google, choć ta sama strona żyje też pod /place/<uuid>/menu (kod QR).
const canonicalUrl = (place: { id: string; slug: string | null }) =>
  place.slug ? `https://spootme.pl/place/${place.slug}/menu` : `https://spootme.pl/place/${place.id}`;

const shortAddress = (address: string | null) => (address ? address.replace(/,\s*(Poland|Polska)$/, '') : null);

export async function generateMetadata({ params }: PlacePageProps): Promise<Metadata> {
  const place = await getPlaceData(params.id);

  if (!place) {
    return { title: 'Miejsce nie znalezione - Spoot' };
  }

  const [links, { menu }] = await Promise.all([getLinks(place.id), getExtras(place.id)]);
  // Z kartą: „menu” w tytule i pierwsze pozycje w opisie — tak ludzie tego szukają.
  const dishes = menu.sections.flatMap((sec) => sec.items.map((it) => it.name));
  const title = dishes.length ? `${place.name} — menu i ceny | Spoot` : `${place.name} - Spoot`;
  const description = dishes.length
    ? `Menu ${place.name} z cenami: ${dishes.slice(0, 4).join(', ')} i więcej. ${shortAddress(place.address) ?? place.district ?? ''}`.trim()
    : place.editorial_summary || `${place.name} · ${place.category} · ${place.district}`;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl(place) },
    openGraph: {
      title,
      description,
      images: links.cover || place.image_url ? [{ url: links.cover || place.image_url }] : [],
      type: 'website',
    },
  };
}

// Jak utils/plural.ts w apce.
function pluralPl(n: number, one: string, few: string, many: string) {
  const abs = Math.abs(n);
  if (abs === 1) return one;
  const last = abs % 10;
  const lastTwo = abs % 100;
  return last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? few : many;
}

// Jak ratingLabel w apce (components/RatingSlider.tsx).
function ratingLabel(v: number) {
  if (v <= 2) return 'Nie polecam';
  if (v <= 4) return 'Słabe';
  if (v <= 6) return 'Może być';
  if (v <= 8) return 'Dobre';
  return 'Rewelacja';
}

// menuFirst = wejście z linku „Menu” w Google albo z kodu QR (/place/<x>/menu): gość chce karty,
// więc okienko z apką nie wyskakuje samo, a mapy nie ma (przyszedł z Map).
export async function PlaceView({ params, menuFirst = false }: PlacePageProps & { menuFirst?: boolean }) {
  const place = await getPlaceData(params.id);
  const fonts = manrope.variable;

  if (!place) {
    return (
      <main className={fonts} style={s.page}>
        <div style={{ ...s.column, minHeight: '100vh', padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center' }}>
          <Wordmark size={28} />
          <h1 style={{ margin: '24px 0 0', fontFamily: MANROPE, fontWeight: 700, fontSize: 22 }}>Nie znaleźliśmy tego miejsca</h1>
          <p style={{ margin: 0, fontSize: 14, color: INK2 }}>Mogło zostać usunięte albo link jest nieaktualny.</p>
          <Link href="/" style={{ padding: 12, fontSize: 14, color: GREEN, textDecoration: 'underline' }}>Strona główna</Link>
        </div>
      </main>
    );
  }

  const [{ reviews, menu }, links, rawDeals, ordering, reservable] = await Promise.all([
    getExtras(place.id), getLinks(place.id), getPlaceDeals(place.id),
    // Zamawianie na odbiór tylko na karcie (link „Menu” z Google, kod QR) — tam jest koszyk.
    menuFirst ? getOrdering(place.id) : Promise.resolve(null),
    getReservable(place.id),
  ]);
  // Widać dzisiejsze promocje, reszta pod „Promocje w inne dni”. Dzień tygodnia po warszawsku — serwer chodzi w UTC.
  const todayKey = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Warsaw' }).format(new Date()).toLowerCase();
  const isToday = (d: PlaceDeal) => !d.days_of_week.length || d.days_of_week.includes(todayKey);
  const todayDeals = rawDeals.filter(isToday);
  const otherDeals = rawDeals.filter(d => !isToday(d));

  const meta = [place.district, place.venue_type && place.venue_type !== place.category ? place.venue_type : null, place.category]
    .filter(Boolean)
    .join(' · ');
  const spoot = place.avg_spotto_rating != null ? Number(place.avg_spotto_rating) : null;
  const spootText = spoot != null ? spoot.toFixed(1) : null;
  const heroMeta = [meta, place.price_range].filter(Boolean).join(' · ');
  const cafe = /kawiar|caf[eé]|coffee/i.test(`${place.category ?? ''} ${place.venue_type ?? ''}`);
  const address = shortAddress(place.address);
  const atmosphere: string[] = place.atmosphere ?? [];

  const image: string | null = links.cover || place.image_url || null;
  const bridgePlace = { id: place.id, name: place.name, meta, imageUrl: image, spootRating: spootText };

  const coords = place.lat != null && place.lng != null ? { lat: Number(place.lat), lng: Number(place.lng) } : null;
  const mapsQuery = address ? `${place.name}, ${place.address}` : `${coords?.lat},${coords?.lng}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  // Dane dla Google (schema.org): lokal z kartą i cenami; sameAs wiąże tę stronę z oficjalną stroną i Instagramem lokalu.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FoodEstablishment',
    name: place.name,
    url: canonicalUrl(place),
    image: image ?? undefined,
    address: address ?? undefined,
    telephone: place.phone ?? undefined,
    geo: coords ? { '@type': 'GeoCoordinates', latitude: coords.lat, longitude: coords.lng } : undefined,
    sameAs: [links.website?.startsWith('/') ? `https://spootme.pl${links.website}` : links.website, links.instagram].filter(Boolean),
    hasMenu: menu.sections.length ? {
      '@type': 'Menu',
      hasMenuSection: menu.sections.map((sec) => ({
        '@type': 'MenuSection',
        name: sec.name,
        hasMenuItem: sec.items.map((it) => ({
          '@type': 'MenuItem',
          name: it.name,
          description: it.description || undefined,
          offers: it.price != null ? { '@type': 'Offer', price: Number(it.price), priceCurrency: 'PLN' } : undefined,
        })),
      })),
    } : undefined,
  };

  // Tylko oceny Spoot — bez Google (decyzja z 2026-11-24). Znaczek prowadzi do opinii.
  const scoreLink = spoot != null && (
    <a href="#opinie" style={{ flexShrink: 0, display: 'flex', padding: '12px 0 0 12px' }}><Badges place={bridgePlace} /></a>
  );
  const summary = place.editorial_summary && (
    <p style={{ margin: 0, fontSize: 15, lineHeight: '22px', color: INK2 }}>{place.editorial_summary}</p>
  );

  const rows: ReactNode[] = [];
  if (address) {
    rows.push(<InfoRow key="address" icon={ICONS.pin} action={<a href={mapsUrl} style={s.rowAction}>Trasa</a>}>{address}</InfoRow>);
  }
  if (place.hours) rows.push(<TodayHours key="hours" hours={place.hours} />);
  if (place.phone) {
    rows.push(
      <InfoRow key="phone" icon={ICONS.phone} action={<a href={`tel:${String(place.phone).replace(/\s/g, '')}`} style={s.rowAction}>Zadzwoń</a>}>
        {place.phone}
      </InfoRow>,
    );
  }
  if (reservable) {
    rows.push(
      <InfoRow key="booking" icon={ICONS.calendar} action={<Link href={bookingPath(place)} style={s.rowAction}>Zarezerwuj</Link>}>
        Rezerwacja stolika online
      </InfoRow>,
    );
  }
  if (links.website) {
    // Nasza strona (/slug) w tej samej karcie, cudza w nowej.
    const own = links.website.startsWith('/');
    rows.push(
      <InfoRow key="website" icon={ICONS.globe} action={<a href={links.website} {...(own ? null : EXTERNAL)} style={s.rowAction}>Otwórz</a>}>
        {own ? `spootme.pl${links.website}` : links.website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')}
      </InfoRow>,
    );
  }

  return (
    <main className={fonts} style={{ ...s.page, paddingBottom: 'calc(100px + env(safe-area-inset-bottom))' }}>
      {/* Nazwy i opisy dań wpisuje właściciel — „<” zamieniony, żeby nie zamknął skryptu. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div style={s.column}>
        <header style={{ height: 56, padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Link href="/" aria-label="Spoot — strona główna" style={{ display: 'flex' }}><Wordmark size={22} /></Link>
          <StoreLink appStoreUrl={APP_STORE_URL} playUrl={PLAY_URL} style={{ ...s.eyebrow, color: GREEN, padding: '12px 0 12px 12px' }}>
            POBIERZ APLIKACJĘ
          </StoreLink>
        </header>

        <div style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {image ? (
            <div style={{ position: 'relative', height: 148, borderRadius: 24, overflow: 'hidden', background: CARD }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt={`Zdjęcie: ${place.name}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              <div style={{ position: 'absolute', inset: 0, padding: '14px 16px', background: 'rgba(3,39,26,0.5)', color: '#fff', display: 'flex', alignItems: 'flex-end', gap: 12 }}>
                <div style={s.heroText}>
                  <h1 style={s.h1}>{place.name}</h1>
                  <p style={{ margin: 0, fontSize: 13 }}>{heroMeta}</p>
                </div>
                {scoreLink}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, paddingTop: 8 }}>
              <div style={s.heroText}>
                <h1 style={s.h1}>{place.name}</h1>
                <p style={{ margin: 0, fontSize: 13, color: INK2 }}>{heroMeta}</p>
              </div>
              {scoreLink}
            </div>
          )}

          {!menuFirst && summary}

          {rawDeals.length > 0 && (
            <section id="promocje" aria-label="Promocje" style={s.section}>
              {!menuFirst && <h2 style={s.h2}>Promocje</h2>}
              <div style={{ background: CARD, borderRadius: 16, overflow: 'hidden' }}>
                {todayDeals.map((d, i) => <DealRow key={d.id} d={d} today first={i === 0} />)}
                {otherDeals.length > 0 && (
                  <ShowMore label={`Promocje w inne dni (${otherDeals.length})`} style={{ ...s.dealsMore, borderTop: todayDeals.length ? `1px solid ${HAIR}` : 'none' }}>
                    {otherDeals.map((d, i) => <DealRow key={d.id} d={d} today={false} first={!todayDeals.length && i === 0} />)}
                  </ShowMore>
                )}
              </div>
            </section>
          )}

          {(menu.sections.length > 0 || menu.url) && (
            <section id="menu" style={s.section}>
              {menu.sections.length > 0 ? (() => {
                const card = (
                  <MenuCard
                    menu={menu}
                    preview={!menuFirst}
                    initialLang={menu.en ? pickMenuLang(headers().get('accept-language')) : 'pl'}
                    scores={menuDishScores(menu.sections.flatMap((sec) => sec.items), reviews)}
                    place={{ name: place.name, image, rating: spootText }}
                  />
                );
                return ordering && menu.source === 'owner'
                  ? <OrderProvider ordering={ordering} place={{ name: place.name, address }}>{card}</OrderProvider>
                  : card;
              })() : (
                <>
                  <h2 style={s.h2}>Menu</h2>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <span style={{ fontSize: 13, color: INK2 }}>Kartę tego lokalu znajdziesz na jego stronie</span>
                    <a href={menu.url!} target="_blank" rel="noopener noreferrer" style={{ ...s.rowAction, padding: '12px 0 12px 8px' }}>Zobacz menu</a>
                  </div>
                </>
              )}
            </section>
          )}

          {menuFirst && summary}

          {rows.length > 0 && (
            <div style={{ background: CARD, borderRadius: 16, overflow: 'hidden' }}>
              {rows.flatMap((row, i) => (i ? [<div key={`divider-${i}`} style={{ height: 1, marginLeft: 48, background: HAIR }} />, row] : [row]))}
            </div>
          )}

          {links.instagram && (
            <a href={links.instagram} {...EXTERNAL} style={s.instagram}>
              <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" style={{ flexShrink: 0 }}>
                <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" />
              </svg>
              <span style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 12, opacity: 0.9 }}>Instagram</span>
                <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  @{links.instagram.split('/').filter(Boolean).pop()}
                </span>
              </span>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <path d="M7 17L17 7M9 7h8v8" />
              </svg>
            </a>
          )}

          <section id="opinie" style={s.section}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <h2 style={s.h2}>Opinie w Spoot</h2>
              {spoot != null && (
                <p style={{ margin: 0, fontSize: 13, color: INK2 }}>
                  {place.spotto_ratings_count != null && `${place.spotto_ratings_count} ${pluralPl(place.spotto_ratings_count, 'ocena', 'oceny', 'ocen')} · `}
                  średnia {spootText} · {ratingLabel(spoot)}
                </p>
              )}
            </div>
            {reviews.length > 0 ? (
              <div>
                {reviews.slice(0, VISIBLE_REVIEWS).map((r) => <ReviewRow key={r.id} r={r} />)}
                {reviews.length > VISIBLE_REVIEWS && (
                  <ShowMore
                    label={`Pokaż wszystkie ${reviews.length} ${pluralPl(reviews.length, 'ocenę', 'oceny', 'ocen')}`}
                    style={{ width: '100%', minHeight: 44, marginTop: 16, borderRadius: 16, background: CARD, border: `1.5px solid ${GREEN}`, color: GREEN, fontFamily: MANROPE, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
                  >
                    {reviews.slice(VISIBLE_REVIEWS).map((r) => <ReviewRow key={r.id} r={r} />)}
                  </ShowMore>
                )}
              </div>
            ) : (
              // Oceny grupowe liczą się do średniej, ale nie są publiczne — wtedy bez „nikt jeszcze”.
              <div style={{ background: CARD, borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16 }}>
                  {place.spotto_ratings_count ? `Oceń ${place.name} w Spoot` : `Nikt jeszcze nie ocenił ${place.name}`}
                </span>
                <span style={{ fontSize: 14, lineHeight: '20px', color: INK2 }}>
                  {place.spotto_ratings_count ? 'Każde danie osobno, w skali 1–10.' : 'Oceń jako pierwszy: każde danie osobno, w skali 1–10.'}
                </span>
                <OpenAppButton style={{ minHeight: 44, marginTop: 12, borderRadius: 999, border: 'none', background: GREEN, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
                  Oceń w Spoot
                </OpenAppButton>
              </div>
            )}
          </section>

          {atmosphere.length > 0 && (
            <div style={s.section}>
              <h2 style={s.h2}>Klimat</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {atmosphere.map((tag) => (
                  <span key={tag} style={{ background: CARD, borderRadius: 999, padding: '6px 12px', fontSize: 13 }}>{tag}</span>
                ))}
              </div>
            </div>
          )}

          {!menuFirst && (address || coords) && (
            <section style={s.section}>
              <h2 style={s.h2}>Lokalizacja</h2>
              {/* Nieruchoma jak w apce — dotknięcie otwiera Mapy Google (ten sam adres co „Trasa”).
                  ponytail: embed Google bez klucza (output=embed) jest nieudokumentowany; gdyby przestał działać,
                  przejść na Maps Embed API (darmowe, klucz z ograniczeniem do spootme.pl). */}
              <a href={mapsUrl} aria-label={`${place.name} na mapie — otwórz w Mapach Google`} style={{ display: 'block', borderRadius: 16, overflow: 'hidden', background: CARD }}>
                <iframe
                  title={`Mapa: ${place.name}`}
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery)}&z=16&hl=pl&output=embed`}
                  loading="lazy"
                  tabIndex={-1}
                  aria-hidden="true"
                  style={{ display: 'block', width: '100%', height: 200, border: 0, pointerEvents: 'none' }}
                />
              </a>
            </section>
          )}
        </div>
      </div>

      <AppBridge
        content={{
          appPath: `place-detail?id=${encodeURIComponent(place.id)}`,
          // Krótki tytuł — obok przycisku mieści się ok. 18 znaków.
          barTitle: menuFirst ? 'Zapisz w Spoot' : `${place.name} czeka w Spoot`,
          barText: menuFirst ? 'Oceń potem, co zjesz — w skali 1–10.' : 'Zapisz to miejsce i oceń, co zjesz.',
          // Z karty: „Zapisz” od razu pyta, jak otworzyć (pobierz / mam już Spoot / wróć do karty).
          barLabel: menuFirst ? 'Zapisz' : undefined,
          stayLabel: menuFirst ? 'Wróć do karty' : undefined,
          card: <PlaceCard place={bridgePlace} />,
          openingText: 'Za chwilę zobaczysz to miejsce tam, gdzie możesz je zapisać i ocenić.',
          browserLabel: 'Zobacz lokal w przeglądarce',
          sheetHeader: (
            <>
              {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" style={{ width: 56, height: 56, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} />
              )}
              <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16 }}>{place.name}</span>
                <span style={{ fontSize: 13, color: INK2 }}>{meta}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}><Badges place={bridgePlace} /></div>
            </>
          ),
          sheetTitle: `Zapisz ${place.name} i oceń, co zjesz`,
          benefits: [
            { title: 'Zapisz na później', text: 'Lokal trafi do Twoich zapisanych miejsc.', icon: <path d="M6 4h12v17l-6-4-6 4z" /> },
            cafe
              ? { title: 'Oceniaj, co pijesz i jesz', text: 'Kawa, matcha, ciastko — każde osobno, w skali 1–10.', icon: ICONS.star }
              : { title: 'Oceniaj, co jesz', text: 'Mięso, sos, bułka — każde osobno, w skali 1–10.', icon: ICONS.star },
            { title: 'Polecenia pod Twój gust', text: 'Im więcej ocenisz, tym trafniej podpowiadamy.', icon: ICONS.sparkle },
          ],
        }}
        appStoreUrl={APP_STORE_URL}
        playUrl={PLAY_URL}
        autoOpen={!menuFirst}
      />
    </main>
  );
}

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_PL = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd'];

// „śr”, „pon–sob · 16:00–19:00”, „pt, nd”; komplet dni = „codziennie”.
function dealWhen(d: PlaceDeal) {
  const idx = DAY_KEYS.flatMap((k, i) => (d.days_of_week.includes(k) ? [i] : []));
  const days = !idx.length || idx.length === 7 ? 'codziennie'
    : idx.length > 2 && idx[idx.length - 1] - idx[0] === idx.length - 1 ? `${DAY_PL[idx[0]]}–${DAY_PL[idx[idx.length - 1]]}`
    : idx.map(i => DAY_PL[i]).join(', ');
  return d.start_time && d.end_time ? `${days} · ${d.start_time.slice(0, 5)}–${d.end_time.slice(0, 5)}` : days;
}

function DealRow({ d, today, first }: { d: PlaceDeal; today: boolean; first: boolean }) {
  return (
    <div style={{ padding: '14px 16px', borderTop: first ? undefined : `1px solid ${HAIR}`, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <span style={{ flexGrow: 1, minWidth: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{d.dish_name}</span>
        <span style={{ flexShrink: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 15, color: GREEN }}>{menuPrice(d.price)}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 13, color: INK2 }}>
        {today && <span style={s.todayBadge}>DZIŚ</span>}
        <span>{dealWhen(d)}</span>
        {d.original_price != null && <s style={{ opacity: 0.7 }}>{menuPrice(d.original_price)}</s>}
      </div>
      {d.description && <p style={{ margin: 0, fontSize: 13, lineHeight: '19px', color: INK2 }}>{d.description}</p>}
    </div>
  );
}

function InfoRow({ icon, action, children }: { icon: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ minHeight: 52, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={GREEN} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
        {icon}
      </svg>
      <span style={{ flexGrow: 1, padding: '14px 0', fontSize: 15 }}>{children}</span>
      {action}
    </div>
  );
}

// Jak karta oceny w apce (app/place-ratings.tsx): autor, wynik, dania z wynikami, opinia, zdjęcia.
function ReviewRow({ r }: { r: PlaceReview }) {
  const dishes = r.dish_entries?.length
    ? r.dish_entries.map((d) => (d.score != null ? `${dishName(d.name)} ${d.score}` : dishName(d.name)))
    : (r.dishes ?? []).map(dishName);
  const authorStyle: CSSProperties = { flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 };
  const author = (
    <>
      <Avatar url={r.author.avatar_url} name={r.author.name} size={40} />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ ...s.ellipsis, fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{r.author.name}</span>
        <span style={{ fontSize: 13, color: INK2 }}>{relativePl(r.created_at)}</span>
      </span>
    </>
  );
  return (
    <article style={{ padding: '14px 0', borderBottom: `1px solid ${HAIR}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {r.author.username ? <Link href={`/u/${r.author.username}`} style={authorStyle}>{author}</Link> : <div style={authorStyle}>{author}</div>}
        <span role="img" aria-label={`Ocena ${r.rating} na 10`} style={{ width: 44, height: 44, borderRadius: '50%', border: `3px solid ${circleColor(r.rating)}`, background: CREAM, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 17, flexShrink: 0 }}>
          {r.rating}
        </span>
      </div>
      {dishes.length > 0 && <p style={{ margin: 0, fontSize: 14, color: INK2 }}>{dishes.join(' · ')}</p>}
      {r.opinion && <p style={{ margin: 0, fontSize: 15, lineHeight: '22px' }}>„{r.opinion}”</p>}
      {r.photos.length > 0 && (
        <div style={{ display: 'flex', gap: 8 }}>
          {r.photos.slice(0, 4).map((url) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Zdjęcie z oceny" loading="lazy" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover', display: 'block' }} />
            </a>
          ))}
        </div>
      )}
    </article>
  );
}

const ICONS = {
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
  sparkle: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>,
};

const s: Record<string, CSSProperties> = {
  page: { minHeight: '100vh', background: CREAM, color: INK, fontFamily: 'var(--font-manrope), system-ui, sans-serif' },
  column: { maxWidth: 480, margin: '0 auto' },
  eyebrow: { fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 1.2, color: INK2 },
  // Kolory Instagrama; tekst stoi na fioletowo-różowej części (biały ≥ 4,5:1), pomarańcz tylko pod strzałką.
  instagram: {
    minHeight: 60, padding: '10px 16px', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12, color: '#fff', textDecoration: 'none',
    background: 'linear-gradient(100deg, #833ab4 0%, #c13584 50%, #d62a63 78%, #f56040 100%)',
  },
  rowAction: { padding: '14px 0 14px 8px', fontFamily: MANROPE, fontWeight: 700, fontSize: 13, color: GREEN, flexShrink: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 },
  dealsMore: {
    width: '100%', minHeight: 48, padding: '0 16px', border: 'none', background: 'transparent', textAlign: 'left',
    color: GREEN, fontFamily: MANROPE, fontWeight: 700, fontSize: 14, cursor: 'pointer',
  },
  todayBadge: { padding: '2px 8px', borderRadius: 999, background: GREEN, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 0.6 },
  h1: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 22, lineHeight: '28px' },
  heroText: { flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 },
  h2: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 18 },
  ellipsis: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};
