// Rezerwacje w panelu: daty, podpisy i zakres grafiku. Bez importów, żeby test chodził w gołym node.

export type DayHours = { open?: string; close?: string; closed?: boolean };

const WEEKDAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const WEEKDAYS_SHORT = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'];
const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const noon = (date: string) => new Date(`${date}T12:00:00Z`);
export const shiftDate = (date: string, days: number) => new Date(noon(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayKey = (date: string) => KEYS[noon(date).getUTCDay()];

/** „sobota 12 grudnia”, krótko „sob 12 gru”. */
export function dayLabel(date: string, short = false): string {
  const d = noon(date);
  const month = MONTHS[d.getUTCMonth()];
  return short
    ? `${WEEKDAYS_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${month.slice(0, 3)}`
    : `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${month}`;
}

/** „dziś” / „jutro” / „wczoraj”, inaczej pusty napis. */
export const relDay = (date: string, today: string) =>
  date === today ? 'dziś' : date === shiftDate(today, 1) ? 'jutro' : date === shiftDate(today, -1) ? 'wczoraj' : '';

/** Polska liczba mnoga: plural(5, 'miejsce', 'miejsca', 'miejsc') → 'miejsc'. */
export const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many;

export const seatsPl = (n: number) => `${n} ${plural(n, 'miejsce', 'miejsca', 'miejsc')}`;
/** Dopełniacz: „dla 1 osoby”, „dla 4 osób”. */
export const peopleGen = (n: number) => `${n} ${n === 1 ? 'osoby' : 'osób'}`;
/** 90 → „1,5 godz.”, 30 → „30 min”, 1440 → „1 dzień”. */
export const durLabel = (min: number) =>
  min === 1440 ? '1 dzień' : min < 60 ? `${min} min` : `${String(min / 60).replace('.', ',')} godz.`;

const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };

/** Otwarcie i zamknięcie w minutach od północy (zamknięcie po północy > 1440); null = zamknięte albo brak godzin. */
export function openSpan(h: DayHours | undefined): [number, number] | null {
  if (!h || h.closed || !h.open || !h.close) return null;
  const open = toMin(h.open);
  let close = toMin(h.close);
  if (close <= open) close += 1440;
  return [open, close];
}

/** Pełne godziny grafiku: od otwarcia do zamknięcia (bez godzin 10–24), zawsze z rezerwacjami dnia (minuty od północy). */
export function gridHours(span: [number, number] | null, rows: [number, number][]): [number, number] {
  let [from, to] = span ? [Math.floor(span[0] / 60), Math.ceil(span[1] / 60)] : [10, 24];
  for (const [s, e] of rows) {
    from = Math.min(from, Math.floor(s / 60));
    to = Math.max(to, Math.ceil(e / 60));
  }
  from = Math.max(0, from);
  return [from, Math.max(to, from + 1)];
}

/** Ile minut po północy dnia `date` trwa jeszcze noc poprzedniego dnia (bar czynny do 2:00 → 120). Te rezerwacje należą do wczoraj. */
export const nightTail = (hours: Record<string, DayHours> | null, date: string) =>
  Math.max(0, (openSpan(hours?.[weekdayKey(shiftDate(date, -1))])?.[1] ?? 0) - 1440);

const WAW = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
/**
 * Minuty „na zegarze” w Warszawie od północy dnia `date` (po północy > 1440). Nie odejmowanie od północy:
 * w dni zmiany czasu doba ma 23 albo 25 h, a godziny otwarcia i rezerwacji są na zegarze.
 */
export function warsawMinutes(ms: number, date: string): number {
  const p = Object.fromEntries(WAW.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) + (((ms % 60_000) + 60_000) % 60_000);
  return (wall - Date.parse(`${date}T00:00:00Z`)) / 60_000;
}
