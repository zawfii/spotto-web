// Zamówienia na odbiór — wspólne dla strony karty, strony zamówienia (/z/<token>) i panelu.
// Wszystkie zapisy idą przez funkcję Supabase `orders` (repo Spoot: supabase/functions/orders).

export type OrderOption = { id: string; name: string; price_delta: number; is_available: boolean };
export type OrderGroup = { id: string; name: string; required: boolean; max_choices: number; options: OrderOption[] };
/** Dane do zamawiania z karty lokalu; null = lokal nie przyjmuje zamówień przez Spoot. */
export type Ordering = {
  placeId: string;
  open: boolean;
  paused: boolean;
  prepMin: number;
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

/** „18:40” po warszawsku. */
export const warsawTime = (iso: string) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
