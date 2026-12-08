import { createClient } from '@supabase/supabase-js';
import { instagramUrl } from '@/lib/format';
import { canOrderNow, closedNotice, parsePlaceHours, type Ordering } from '@/lib/order';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

// Next 14 zapisuje odpowiedzi fetch w komponentach serwerowych na stałe — bez no-store zmiana menu
// czy ceny w panelu nie pokazałaby się na stronach publicznych aż do następnego wdrożenia.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
});

export async function getProfileByUsername(username: string) {
  try {
    const { data, error } = await supabase.rpc('get_public_profile_by_username', { p_username: username });
    if (error || !data) return null;
    return data as {
      username: string;
      display_name: string;
      avatar_url: string | null;
      bio: string | null;
      lists: Array<{ id: string; name: string; slug: string; icon: string; place_count: number }>;
      topki: Array<{ id: string; title: string; total_count: number; places: Array<{ rank: number; name: string; image: string }> }>;
    };
  } catch {
    return null;
  }
}

export async function getRatingGroupPreview(groupId: string) {
  try {
    const { data, error } = await supabase.rpc('get_rating_group_preview', { p_group_id: groupId });
    if (error || !data || data.length === 0) return null;
    return data[0] as { id: string; name: string; member_count: number };
  } catch {
    return null;
  }
}

export type Rating = {
  id: string;
  place_id: string;
  place_name: string;
  place_image: string | null;
  place_category: string | null;
  rating: number;
  opinion: string | null;
  dishes: string[] | null;
  dish_entries: { name: string; score?: number }[] | null;
  created_at: string;
};

// To samo co ekran profilu znajomego w apce (app/user-profile.tsx) — profiles, ratings i follows są czytelne dla anon.
export async function getProfileExtras(username: string) {
  const { data: p } = await supabase.from('profiles').select('id, city').eq('username', username.toLowerCase()).maybeSingle();
  if (!p) return null;
  const [ratings, followers, following] = await Promise.all([
    supabase
      .from('ratings')
      .select('id, place_id, place_name, place_image, place_category, rating, opinion, dishes, dish_entries, created_at', { count: 'exact' })
      .eq('user_id', p.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', p.id),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', p.id),
  ]);
  const rows = (ratings.data ?? []) as Rating[];
  // Ocena trzyma zdjęcie z chwili oceniania (bywa zastępcze), lokal ma aktualne z Google.
  const { data: places } = rows.length
    ? await supabase.from('places').select('id, image_url').in('id', Array.from(new Set(rows.map((r) => r.place_id))))
    : { data: [] };
  const placeImage = new Map((places ?? []).map((pl) => [pl.id as string, pl.image_url as string | null]));
  return {
    city: (p.city as string | null) ?? null,
    ratings: rows.map((r) => ({ ...r, place_image: [placeImage.get(r.place_id), r.place_image].find(isRealPhoto) ?? null })),
    ratingsCount: ratings.count ?? ratings.data?.length ?? 0,
    followers: followers.count ?? 0,
    following: following.count ?? 0,
  };
}

// Zastępcze zdjęcia z mocków apki to stock z Unsplash — wtedy lepiej ikona niż cudze wnętrze.
// ponytail: rozpoznaje tylko host Unsplash; gdyby doszły inne zastępcze źródła, dopisać tutaj.
export function isRealPhoto(url: string | null | undefined): url is string {
  return !!url && !url.includes('images.unsplash.com');
}

// URL-e z bazy pochodzą ze scrapingu stron i od użytkowników — do linków i <img> tylko http(s).
function safeUrl(url: string | null | undefined) {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** Strona i Instagram lokalu na karcie z kodu QR. Nasza strona (spootme.pl/<slug>) wygrywa z adresem z Google,
 *  Instagram z panelu właściciela z tym, który wpisaliśmy my (places.instagram, lokale bez właściciela). */
export async function getPlaceLinks(placeId: string) {
  const [site, place, venue] = await Promise.all([
    supabase.rpc('get_site_slug', { p_place_id: placeId }),
    supabase.from('places').select('website_uri, instagram').eq('id', placeId).maybeSingle(),
    supabase.from('venue_details').select('instagram, cover_url').eq('place_id', placeId).maybeSingle(),
  ]);
  return {
    website: typeof site.data === 'string' && site.data ? `/${site.data}` : safeUrl(place.data?.website_uri),
    instagram: instagramUrl(venue.data?.instagram) ?? instagramUrl(place.data?.instagram),
    // Zdjęcie w tle z panelu (Menu → Zdjęcie w tle); bez niego strona bierze places.image_url z Google.
    cover: (venue.data?.cover_url as string | null | undefined) ?? null,
  };
}

export type PlaceReview = {
  id: string;
  rating: number;
  opinion: string | null;
  dishes: string[] | null;
  dish_entries: { name: string; score?: number }[] | null;
  created_at: string;
  photos: string[];
  author: { name: string; username: string | null; avatar_url: string | null };
};

export type PlaceMenuSection = {
  id: string;
  name: string;
  name_en: string | null;
  items: {
    id: string; name: string; price: number; description: string | null; is_vege: boolean; spice_level: number | null;
    image_url: string | null; allergens: string[] | null; name_en: string | null; description_en: string | null;
  }[];
};

export type PlaceDeal = {
  id: string; dish_name: string; description: string | null; price: number; original_price: number | null;
  days_of_week: string[]; start_time: string | null; end_time: string | null;
};

// Promocje lokalu, jak lista ofert na karcie lokalu w apce (app/place-detail.tsx). RLS przepuszcza tylko
// zatwierdzone i niewygasłe; lunch (kind='lunch') to nie promocja.
export async function getPlaceDeals(placeId: string): Promise<PlaceDeal[]> {
  const { data } = await supabase
    .from('deals')
    .select('id, dish_name, description, price, original_price, days_of_week, start_time, end_time')
    .eq('place_id', placeId)
    .eq('kind', 'promo')
    .order('created_at', { ascending: true });
  return (data ?? []) as PlaceDeal[];
}

// Opinie i menu lokalu — jak app/place-ratings.tsx i hooks/useMenu.ts w apce. Oceny grupowe ukrywa RLS.
export async function getPlaceExtras(placeId: string) {
  const [ratings, menu, link, venue, en] = await Promise.all([
    supabase
      .from('ratings')
      .select('id, user_id, rating, opinion, dishes, dish_entries, created_at, rating_photos(url)')
      .eq('place_id', placeId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('menu_sections')
      .select('id, name, name_en, source, source_url, updated_at, menu_items(id, name, name_en, price, description, description_en, is_vege, spice_level, image_url, allergens, is_available)')
      .eq('place_id', placeId)
      .order('position', { ascending: true })
      .order('position', { ascending: true, referencedTable: 'menu_items' }),
    supabase.from('place_menu_links').select('url').eq('place_id', placeId).maybeSingle(),
    supabase.from('venue_details').select('menu_url').eq('place_id', placeId).maybeSingle(),
    supabase.from('menu_en_places').select('place_id').eq('place_id', placeId).maybeSingle(),
  ]);

  const rows = ratings.data ?? [];
  const userIds = Array.from(new Set(rows.map((r) => r.user_id as string)));
  const { data: profiles } = userIds.length
    ? await supabase.from('profiles').select('id, display_name, username, avatar_url').in('id', userIds)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));

  const reviews: PlaceReview[] = rows.map((r) => {
    const p = byId.get(r.user_id as string);
    return {
      id: r.id,
      rating: r.rating,
      opinion: r.opinion,
      dishes: r.dishes,
      dish_entries: r.dish_entries,
      created_at: r.created_at,
      photos: ((r.rating_photos ?? []) as { url: string }[]).map((ph) => safeUrl(ph.url)).filter((u): u is string => !!u),
      author: {
        name: p?.display_name?.trim() || (p?.username ? `@${p.username}` : 'Użytkownik Spoot'),
        username: p?.username ?? null,
        avatar_url: safeUrl(p?.avatar_url),
      },
    };
  });

  // Menu właściciela wygrywa z importem ze strony/zdjęcia — nie mieszamy dwóch kart.
  const all = menu.data ?? [];
  const own = all.filter((sec) => sec.source === 'owner');
  const shown = own.length ? own : all;
  const sections: PlaceMenuSection[] = shown
    .map((sec) => ({
      id: sec.id,
      name: sec.name,
      name_en: sec.name_en,
      // Pozycje wyłączone przez właściciela („niedostępne”) nie pokazują się gościom.
      items: ((sec.menu_items ?? []) as (PlaceMenuSection['items'][number] & { is_available: boolean | null })[])
        .filter((it) => it.is_available !== false)
        .map(({ is_available: _hidden, ...it }) => ({ ...it, image_url: safeUrl(it.image_url) })),
    }))
    .filter((sec) => sec.items.length > 0);

  return {
    reviews,
    menu: {
      sections,
      source: (shown[0]?.source as 'owner' | 'website' | 'photo' | undefined) ?? null,
      updatedAt: shown.reduce<string | null>((max, sec) => (!max || sec.updated_at > max ? sec.updated_at : max), null),
      url: safeUrl(venue.data?.menu_url) || safeUrl(link.data?.url) || safeUrl(shown[0]?.source_url),
      /** Lokal wskazany do karty po angielsku — tylko wtedy strona ma przełącznik PL | EN. */
      en: !!en.data,
    },
  };
}

// Zamawianie na odbiór z karty lokalu (lib/order.ts). null = lokal nie przyjmuje zamówień przez Spoot.
export async function getOrdering(placeId: string): Promise<Ordering | null> {
  const { data: v } = await supabase
    .from('venue_details')
    .select('orders_enabled, orders_paused, orders_prep_min, hours')
    .eq('place_id', placeId)
    .maybeSingle();
  if (!v?.orders_enabled) return null;
  const [items, groups, placeRow] = await Promise.all([
    supabase
      .from('menu_items')
      .select('id, price, menu_sections!inner(place_id, source)')
      .eq('menu_sections.place_id', placeId)
      .eq('menu_sections.source', 'owner')
      .eq('is_available', true)
      .eq('orderable', true)
      .gt('price', 0), // cena 0 = „u obsługi”, karta jej nie pokazuje
    supabase
      .from('option_groups')
      .select('id, name, required, max_choices, position, option_group_options(id, name, price_delta, is_available, position), menu_item_option_groups(item_id, position)')
      .eq('place_id', placeId)
      .order('position'),
    supabase.from('places').select('hours').eq('id', placeId).maybeSingle(),
  ]);
  // Godziny ze strony lokalu mają pierwszeństwo (te widzi gość), panel tylko gdy ich brak — jak w funkcji orders.
  const hours = parsePlaceHours(placeRow.data?.hours) ?? v.hours;
  const ordering: Ordering = {
    placeId,
    paused: !!v.orders_paused,
    open: !v.orders_paused && canOrderNow(hours, v.orders_prep_min),
    // Poza godzinami baner mówi „zamknięte” (nawet gdy zamówienia są też wstrzymane).
    closed: canOrderNow(hours, v.orders_prep_min) ? null : closedNotice(hours),
    prepMin: v.orders_prep_min,
    hours: hours ?? null,
    items: {},
    groups: {},
  };
  for (const it of items.data ?? []) ordering.items[it.id] = { price: Number(it.price), groups: [] };
  const links: { item_id: string; group_id: string; position: number }[] = [];
  for (const g of groups.data ?? []) {
    ordering.groups[g.id] = {
      id: g.id,
      name: g.name,
      required: g.required,
      max_choices: g.max_choices,
      options: [...(g.option_group_options ?? [])]
        .sort((a, b) => a.position - b.position)
        .map((o) => ({ id: o.id, name: o.name, price_delta: Number(o.price_delta), is_available: o.is_available })),
    };
    for (const l of g.menu_item_option_groups ?? []) links.push({ item_id: l.item_id, group_id: g.id, position: l.position });
  }
  for (const l of links.sort((a, b) => a.position - b.position)) ordering.items[l.item_id]?.groups.push(l.group_id);
  return ordering;
}

// Rezerwacje stolików (lib/reservations.ts): lokal włączył je w panelu. Błąd = brak przycisku.
export async function getReservable(placeId: string): Promise<boolean> {
  const { data } = await supabase.from('reservation_settings').select('enabled').eq('place_id', placeId).maybeSingle();
  return !!data?.enabled;
}
