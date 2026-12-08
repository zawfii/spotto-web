// Zamówienia na odbiór — wspólne dla strony karty, strony zamówienia (/z/<token>) i panelu.
// Wszystkie zapisy idą przez funkcję Supabase `orders` (repo Spoot: supabase/functions/orders).

export type OrderOption = { id: string; name: string; price_delta: number; is_available: boolean };
export type OrderGroup = { id: string; name: string; required: boolean; max_choices: number; options: OrderOption[] };
/** Dane do zamawiania z karty lokalu; null = lokal nie przyjmuje zamówień przez Spoot. */
export type Ordering = {
  placeId: string;
  open: boolean;
  paused: boolean;
  /** Poza godzinami (albo za blisko zamknięcia): tekst „od kiedy” do baneru, np. „Zamówisz jutro od 9:30.” */
  closed: { title: string; text: string } | null;
  prepMin: number;
  /** Godziny otwarcia (te, które liczą się do zamawiania) — do listy godzin odbioru w koszyku. */
  hours: Record<string, DayHours> | null;
  /** Dania, które da się zamówić: cena i id przypiętych grup wyborów (w kolejności). */
  items: Record<string, { price: number; groups: string[] }>;
  groups: Record<string, OrderGroup>;
};

export type OrderStatus = 'new' | 'accepted' | 'ready' | 'picked_up' | 'no_show' | 'rejected' | 'expired' | 'cancelled' | 'closed';
export type OrderItemRow = { name: string; qty: number; unit_price: number; options: { group: string; option: string; price_delta: number }[] };

export const MAX_TOTAL = 150;
export const VENUE_REASONS = ['Za duży ruch', 'Brak dania', 'Zaraz zamykamy', 'Gość zrezygnował', 'Inny powód'];

const FN_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/orders`;

export type CallResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; data: Record<string, unknown> };

export async function callOrders<T = Record<string, unknown>>(body: Record<string, unknown>, accessToken?: string): Promise<CallResult<T>> {
  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : null),
    },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { ok: false, status: 0, error: 'Brak połączenia. Spróbuj jeszcze raz.', data: {} };
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: data.error ?? 'Coś poszło nie tak. Spróbuj za chwilę.', data };
  return { ok: true, data: data as T };
}

/** 45 → „45 zł”, 45.5 → „45,50 zł”. */
export const zl = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} zł`;

/** Cena sztuki z wyborami — z aktualnej karty (serwer i tak liczy po swojemu). */
export function unitPrice(ordering: Ordering, itemId: string, optionIds: string[]): number {
  const item = ordering.items[itemId];
  if (!item) return 0;
  let grosze = Math.round(item.price * 100);
  for (const gid of item.groups) {
    for (const o of ordering.groups[gid]?.options ?? []) if (optionIds.includes(o.id)) grosze += Math.round(o.price_delta * 100);
  }
  return grosze / 100;
}

/** Ta sama reguła co w funkcji `orders` (logic.ts): otwarte i zdąży przed zamknięciem. */
type DayHours = { open?: string; close?: string; closed?: boolean };
const DAY_KEYS: Record<string, string> = { Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun' };
const PREV_DAY: Record<string, string> = { mon: 'sun', tue: 'mon', wed: 'tue', thu: 'wed', fri: 'thu', sat: 'fri', sun: 'sat' };
const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };

export function canOrderNow(hours: Record<string, DayHours> | null | undefined, prepMin: number, now = new Date()): boolean {
  if (!hours || typeof hours !== 'object') return true; // ponytail: bez godzin w panelu = otwarte, właściciel wstrzymuje ręcznie
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = DAY_KEYS[get('weekday')];
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  const today = hours[day];
  if (today && !today.closed && today.open && today.close) {
    const open = toMin(today.open);
    let close = toMin(today.close);
    if (close <= open) close += 1440;
    if (minutes >= open && minutes + prepMin <= close) return true;
  }
  const prev = hours[PREV_DAY[day]];
  if (prev && !prev.closed && prev.open && prev.close) {
    const close = toMin(prev.close);
    if (close <= toMin(prev.open) && minutes + prepMin <= close) return true;
  }
  return false;
}

/**
 * Dzisiejsze godziny odbioru co 15 min (ISO, rosnąco): od teraz + prepMin + leadMin (w górę do kwadransa)
 * do 15 min przed zamknięciem. [] = zamknięte albo zaraz zamykają. Serwer sprawdza tę samą listę z leadMin 0.
 * Kopia z funkcji orders (repo Spoot: supabase/functions/orders/logic.ts) — zmieniaj w obu miejscach.
 */
export function pickupSlots(hours: Record<string, DayHours> | null | undefined, prepMin: number, now = new Date(), leadMin = 15): string[] {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = DAY_KEYS[get('weekday')];
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  let close: number | null = null;
  if (!hours || typeof hours !== 'object') close = 1440;
  else {
    const today = hours[day];
    if (today && !today.closed && today.open && today.close) {
      const open = toMin(today.open);
      let c = toMin(today.close);
      if (c <= open) c += 1440;
      if (minutes >= open && minutes < c) close = c;
    }
    const prev = hours[PREV_DAY[day]];
    if (close === null && prev && !prev.closed && prev.open && prev.close) {
      const c = toMin(prev.close);
      if (c <= toMin(prev.open) && minutes < c) close = c;
    }
  }
  if (close === null) return [];
  // ponytail: minuty dodawane do „teraz” — przy zmianie czasu (2 noce w roku) godziny po 3:00 przesuną się o godzinę.
  const base = Math.floor(now.getTime() / 60_000) * 60_000 - minutes * 60_000;
  const out: string[] = [];
  for (let m = Math.ceil((minutes + prepMin + leadMin) / 15) * 15; m <= close - 15; m += 15) out.push(new Date(base + m * 60_000).toISOString());
  return out;
}

// Kopia z funkcji orders (repo Spoot: supabase/functions/orders/logic.ts) — zmieniaj w obu miejscach.
const PL_DAYS: Record<string, string> = {
  "poniedziałek": "mon", "wtorek": "tue", "środa": "wed", "czwartek": "thu", "piątek": "fri", "sobota": "sat", "niedziela": "sun",
};
const OSM_DAYS = ["mo", "tu", "we", "th", "fr", "sa", "su"];
const ALL_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const RANGE = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/g;

/** Godzina otwarcia z wielu przedziałów: najwcześniejsze otwarcie, najpóźniejsze zamknięcie. */
function dayFrom(text: string): DayHours | null {
  if (/zamkni|closed|\boff\b/i.test(text)) return { closed: true };
  if (/całą dobę|24\s*h|24\/7/i.test(text)) return { open: "00:00", close: "24:00" };
  const ranges = [...text.matchAll(RANGE)];
  if (!ranges.length) return null;
  // ponytail: przerwa w środku dnia (12–15, 17–22) liczona jako otwarte cały czas; rozbić, gdy trafi się taki lokal.
  const pad = (h: string, m: string) => `${h.padStart(2, "0")}:${m}`;
  return { open: pad(ranges[0][1], ranges[0][2]), close: pad(ranges[ranges.length - 1][3], ranges[ranges.length - 1][4]) };
}

/**
 * Godziny pokazywane na stronie lokalu (places.hours, tekst): „09:30 – 19:00” (codziennie),
 * „poniedziałek: 08:00–20:00; …; niedziela: Zamknięte” (Google) albo „Mo-Fr 07:00-17:00; Sa off” (OSM).
 * null = nie da się odczytać — wtedy liczą się godziny z panelu (venue_details.hours).
 */
export function parsePlaceHours(text: string | null | undefined): Record<string, DayHours> | null {
  if (!text || typeof text !== "string") return null;
  const parts = text.split(";").map((p) => p.trim()).filter(Boolean);
  const out: Record<string, DayHours> = {};
  for (const part of parts) {
    const lower = part.toLowerCase();
    const pl = Object.keys(PL_DAYS).find((d) => lower.startsWith(d));
    if (pl) {
      const h = dayFrom(part.slice(part.indexOf(":") + 1));
      if (h) out[PL_DAYS[pl]] = h;
      continue;
    }
    const osm = lower.match(/^((?:mo|tu|we|th|fr|sa|su)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?(?:\s*,\s*(?:mo|tu|we|th|fr|sa|su)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?)*)\s+(.*)$/);
    if (osm) {
      const h = dayFrom(osm[2]);
      if (!h) continue;
      for (const span of osm[1].split(",")) {
        const [a, b] = span.split("-").map((x) => OSM_DAYS.indexOf(x.trim()));
        for (let i = a; i <= (b >= 0 ? b : a); i++) out[ALL_DAYS[i]] = h;
      }
      continue;
    }
    if (parts.length === 1) {
      const h = dayFrom(part);
      if (h) for (const d of ALL_DAYS) out[d] = h;
    }
  }
  // Dni, których tekst nie wymienia, traktujemy jako zamknięte (np. „Mo-Fr 07:00-17:00”).
  if (!Object.keys(out).length) return null;
  for (const d of ALL_DAYS) out[d] ??= { closed: true };
  return out;
}

/** „18:40” po warszawsku. */
export const warsawTime = (iso: string) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const ON_DAY: Record<string, string> = {
  mon: 'w poniedziałek', tue: 'we wtorek', wed: 'w środę', thu: 'w czwartek', fri: 'w piątek', sat: 'w sobotę', sun: 'w niedzielę',
};
const hhmm = (s: string) => s.replace(/^0(\d)/, '$1');

/** Baner poza godzinami: „Lokal jest teraz zamknięty” + najbliższe otwarcie (dziś / jutro / w sobotę). */
export function closedNotice(hours: Record<string, DayHours> | null | undefined, now = new Date()): { title: string; text: string } {
  const fallback = { title: 'Lokal jest teraz zamknięty', text: 'Zamówisz, gdy lokal będzie otwarty.' };
  if (!hours) return fallback;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = DAY_KEYS[get('weekday')];
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  const today = hours[day];
  if (today && !today.closed && today.open && today.close) {
    const open = toMin(today.open);
    let close = toMin(today.close);
    if (close <= open) close += 1440;
    if (minutes < open) return { title: 'Lokal jest teraz zamknięty', text: `Zamówisz dziś od ${hhmm(today.open)}.` };
    if (minutes < close) return { title: 'Lokal zaraz zamyka', text: 'Na zamówienie na odbiór jest już za późno.' };
  }
  const start = WEEK.indexOf(day);
  for (let i = 1; i <= 7; i++) {
    const d = WEEK[(start + i) % 7];
    const h = hours[d];
    if (h && !h.closed && h.open) {
      return { title: 'Lokal jest teraz zamknięty', text: `Zamówisz ${i === 1 ? 'jutro' : ON_DAY[d]} od ${hhmm(h.open)}.` };
    }
  }
  return fallback;
}
