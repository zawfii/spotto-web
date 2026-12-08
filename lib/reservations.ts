// Rezerwacje stolików — wspólne dla strony gościa (/r/<lokal>, /rezerwacja/<token>) i panelu (/reservations).
// Wszystkie zapisy rezerwacji idą przez funkcję Supabase `reservations` (repo Spoot: supabase/functions/reservations).
// Projekt: repo Spoot, docs/superpowers/specs/2026-12-08-rezerwacje-stolikow-design.md

import type { CallResult } from '@/lib/order';

export type ResStatus = 'pending' | 'confirmed' | 'seated' | 'finished' | 'no_show' | 'cancelled' | 'rejected';
export type ResSource = 'online' | 'phone' | 'walkin';
/** Próg długości wizyty: od `from` osób wizyta trwa `min` minut. */
export type Rule = { from: number; min: number };

/** Statusy, które zajmują stolik. */
export const ACTIVE_STATUSES: ResStatus[] = ['pending', 'confirmed', 'seated'];
export const DEFAULT_RULES: Rule[] = [{ from: 1, min: 120 }, { from: 4, min: 180 }];

export type ReservationSettings = {
  place_id: string;
  enabled: boolean;
  auto_confirm: boolean;
  slot_min: number;
  last_before_close_min: number;
  min_lead_min: number;
  max_days_ahead: number;
  durations: Rule[];
};
/** `decor`: elementy sali na planie (bar, wejście, okna) w kratkach — zob. components/owner/reservations/floor.ts. */
export type Room = {
  id: string; place_id: string; name: string; active: boolean; position: number;
  decor: { label: string; x: number; y: number; w: number; h: number; dashed?: boolean }[];
};
/** `pos_x`/`pos_y` w kratkach planu (null = jeszcze bez miejsca), `rot` = 1 → długi stolik obrócony. */
export type Table = {
  id: string; place_id: string; room_id: string; name: string; seats: number; online: boolean; archived: boolean; position: number;
  shape: 'round' | 'square' | 'rect'; pos_x: number | null; pos_y: number | null; rot: number;
};
/** Wiersz rezerwacji, jak go czyta panel (RLS: tylko właściciel lokalu). */
export type ReservationRow = {
  id: string;
  table_id: string;
  starts_at: string;
  ends_at: string;
  party: number;
  status: ResStatus;
  source: ResSource;
  guest_name: string;
  guest_phone: string | null;
  note: string | null;
  overlap_ok: boolean;
  seen_at: string | null;
  cancelled_by: 'guest' | 'venue' | null;
  created_at: string;
};

/** Wynik akcji `slots`. `closed` = lokal tego dnia nie przyjmuje (zamknięty, za daleko, brak godzin). */
export type SlotsResult = {
  closed?: boolean;
  too_big?: boolean;
  max_party: number;
  duration_min: number;
  /** `until` = koniec wizyty („22:00”), przycięty do zamknięcia lokalu. */
  times: { time: string; until: string; free: boolean }[];
};

/** Wynik akcji `get` (strona rezerwacji gościa). */
export type GuestReservation = {
  status: ResStatus;
  starts_at: string;
  ends_at: string;
  party: number;
  guest_name: string;
  note: string | null;
  room: string | null;
  can_cancel: boolean;
  place: { id: string; name: string; address: string | null; slug: string | null; phone: string | null; lat: number | null; lng: number | null };
};

/** Operacje lokalu w akcji `venue` (`status` → `to`). */
export type VenueStatusTo = 'confirmed' | 'rejected' | 'seated' | 'no_show' | 'finished' | 'cancelled' | 'undo_seat' | 'undo_no_show';

const FN_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/reservations`;

export async function callReservations<T = Record<string, unknown>>(body: Record<string, unknown>, accessToken?: string): Promise<CallResult<T>> {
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

/** Długość wizyty w minutach: próg z największym `from` ≤ liczba osób (jak w funkcji). */
export function durationFor(rules: Rule[] | null | undefined, party: number): number {
  const list = (rules?.length ? rules : DEFAULT_RULES).slice().sort((a, b) => a.from - b.from);
  let min = list[0].min;
  for (const r of list) if (r.from <= party) min = r.min;
  return min;
}

/** Chwila „minuty od północy” dnia `date` (YYYY-MM-DD) w Warszawie; minuty mogą przekraczać 1440 (po północy). */
export function warsawInstant(date: string, minutes: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * 60_000;
  const offset = (t: number) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(t));
    const get = (k: string) => Number(parts.find((p) => p.type === k)?.value);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')) - Math.floor(t / 60_000) * 60_000;
  };
  // Dwa przebiegi: offset liczony w przybliżonej chwili, potem poprawiony (granice zmiany czasu).
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

/** Dzień w Warszawie jako „2026-12-12”. */
export const warsawDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** „1 osoba”, „3 osoby”, „5 osób”, „22 osoby”. */
export function peoplePl(n: number): string {
  if (n === 1) return '1 osoba';
  const last = n % 10;
  const lastTwo = n % 100;
  return `${n} ${last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 'osoby' : 'osób'}`;
}

/** „48600123456” → „600 123 456”. */
export const phoneLabel = (p: string) => (p.startsWith('48') ? p.slice(2).replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : p);

/** Adres rezerwacji lokalu: ładny adres, jeśli lokal go ma. */
export const bookingPath = (place: { id: string; slug: string | null }) => `/r/${place.slug ?? place.id}`;
