// Plan sali: rozmiary stolików i krzesła w kratkach, stan stolika o danej chwili i „Ktoś dzwoni?”.
// Bez importów, żeby test szedł w gołym node: node components/owner/reservations/floor.test.ts
// Czasy to minuty dnia biznesowego (od północy wybranego dnia; po północy > 1440), jak `minutes(iso)` w panelu.
// Projekt: repo Spoot, docs/superpowers/specs/2026-12-08-plan-sali-design.md

export type Shape = 'round' | 'square' | 'rect';
/** Element sali (bar, wejście, okna) w kratkach. */
export type Decor = { label: string; x: number; y: number; w: number; h: number; dashed?: boolean };
/** Rezerwacja przeliczona na minuty dnia. */
export type FloorRes = { id: string; table_id: string; s: number; e: number; status: string; party: number; name: string };
export type TableKind = 'free' | 'busy' | 'soon' | 'late';
export type TableState = { kind: TableKind; res: FloorRes | null; sub: string };
export type Fit = { full: boolean; until: number | null };
type FloorTable = { id: string; seats: number };

/** Piksele na kratkę na komputerze; telefon skaluje. */
export const CELL = 36;
/** Skok przy przesuwaniu (kratki). */
export const SNAP = 0.5;
/** Najmniejszy rozmiar planu w edytorze (kratki). */
export const MIN_W = 16;
export const MIN_H = 11;
/** „Goście w ciągu godziny”, „na krócej” od godziny. */
const SOON = 60;
const ACTIVE = new Set(['pending', 'confirmed', 'seated']);

/** „18:05” z minut dnia (po północy liczy od nowa). */
export function hm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

export const defaultShape = (seats: number): Shape => (seats <= 2 ? 'round' : seats <= 4 ? 'square' : 'rect');

/** Rozmiar blatu w kratkach; `rot` obraca tylko długi. */
export function tableSize(shape: Shape, seats: number, rot = 0): { w: number; h: number } {
  if (shape === 'round') {
    const d = Math.min(3.2, 1.6 + Math.max(0, seats - 2) * 0.2);
    return { w: d, h: d };
  }
  if (shape === 'square') {
    const s = seats <= 4 ? 2 : Math.min(4, 2 + Math.ceil((seats - 4) / 4) * 0.8);
    return { w: s, h: s };
  }
  const long = Math.max(3, Math.round(Math.ceil(seats / 2) * 1.3 * 2) / 2);
  return rot ? { w: 1.6, h: long } : { w: long, h: 1.6 };
}

/** Środki krzeseł w kratkach względem lewego górnego rogu blatu (krzesło ~0,4 kratki, 0,3 od krawędzi). */
export function chairs(shape: Shape, seats: number, rot = 0): { x: number; y: number }[] {
  const { w, h } = tableSize(shape, seats, rot);
  const o = 0.3;
  const pts: { x: number; y: number }[] = [];
  if (shape === 'round') {
    for (let i = 0; i < seats; i++) {
      const a = -Math.PI / 2 + (i / seats) * 2 * Math.PI;
      pts.push({ x: w / 2 + Math.cos(a) * (w / 2 + o), y: h / 2 + Math.sin(a) * (h / 2 + o) });
    }
    return pts;
  }
  // Kwadrat: po kolei góra, dół, lewo, prawo. Długi: dwa dłuższe boki.
  const per = [0, 0, 0, 0];
  if (shape === 'square') for (let i = 0; i < seats; i++) per[i % 4]++;
  else if (rot) { per[2] = Math.ceil(seats / 2); per[3] = seats - per[2]; }
  else { per[0] = Math.ceil(seats / 2); per[1] = seats - per[0]; }
  for (let i = 0; i < per[0]; i++) pts.push({ x: (w * (i + 0.5)) / per[0], y: -o });
  for (let i = 0; i < per[1]; i++) pts.push({ x: (w * (i + 0.5)) / per[1], y: h + o });
  for (let i = 0; i < per[2]; i++) pts.push({ x: -o, y: (h * (i + 0.5)) / per[2] });
  for (let i = 0; i < per[3]; i++) pts.push({ x: w + o, y: (h * (i + 0.5)) / per[3] });
  return pts;
}

const mine = (tableId: string, rows: FloorRes[]) =>
  rows.filter((r) => r.table_id === tableId && ACTIVE.has(r.status)).sort((a, b) => a.s - b.s);

/**
 * Stan stolika o chwili `t`. `live` = oglądamy „teraz”: wtedy rezerwacja, która trwa, a goście nie siedzą, to „spóźniają się”,
 * a posadzeni po czasie dalej zajmują stolik. Dla innej godziny każda trwająca rezerwacja = zajęty.
 */
export function tableState(tableId: string, rows: FloorRes[], t: number, live: boolean): TableState {
  const list = mine(tableId, rows);
  // Posadzeni na żywo zajmują stolik zawsze: także przed godziną rezerwacji (przyszli wcześniej) i po czasie.
  const seated = list.find((r) => r.status === 'seated' && (live || (r.s <= t && t < r.e)));
  if (seated) return { kind: 'busy', res: seated, sub: t < seated.e ? `do ${hm(seated.e)}` : 'po czasie' };
  const active = list.find((r) => r.s <= t && t < r.e);
  if (active) {
    if (!live) return { kind: 'busy', res: active, sub: `do ${hm(active.e)}` };
    return { kind: 'late', res: active, sub: `+${Math.round(t - active.s)} min` };
  }
  const next = list.find((r) => r.s > t);
  if (next && next.s - t <= SOON) return { kind: 'soon', res: next, sub: hm(next.s) };
  return { kind: 'free', res: next ?? null, sub: next ? `do ${hm(next.s)}` : 'wolny' };
}

/** Koniec wizyty od `t`: długość wg reguł, przycięta do zamknięcia. */
export const visitEnd = (t: number, durMin: number, closeMin: number | null) =>
  closeMin == null ? t + durMin : Math.min(t + durMin, closeMin);

/**
 * Czy stolik przyjmie `party` osób od `t`. `full` = na całą wizytę; inaczej „na krócej”, gdy wolny co najmniej godzinę.
 * `until` = początek następnej rezerwacji (null = do końca dnia).
 */
export function fitFor(table: FloorTable, rows: FloorRes[], t: number, party: number, durMin: number, closeMin: number | null, live: boolean): Fit | null {
  if (!party || table.seats < party) return null;
  if (closeMin != null && t >= closeMin) return null;
  const st = tableState(table.id, rows, t, live);
  if (st.kind === 'busy' || st.kind === 'late') return null;
  const next = mine(table.id, rows).find((r) => r.s > t);
  if (!next || next.s >= visitEnd(t, durMin, closeMin)) return { full: true, until: next?.s ?? null };
  if (next.s - t >= SOON) return { full: false, until: next.s };
  return null;
}

export type CallResult<T extends FloorTable> = {
  /** Koniec wizyty (do pokazania „teraz do 21:40”). */
  end: number;
  /** Pasujące na całą wizytę, najmniejsze stoliki najpierw (max 4). */
  fits: { table: T; fit: Fit }[];
  /** Na krócej, tylko stoliki ≤ osoby + 2 (max 2). */
  shorts: { table: T; fit: Fit }[];
  /** Gdy nic nie pasuje: najwcześniejsza chwila (co 15 min, do godziny przed zamknięciem) i stolik. */
  earliest: { t: number; table: T } | null;
};

/** „Ktoś dzwoni?”: co dać `party` osobom od `t`. */
export function callList<T extends FloorTable>(tables: T[], rows: FloorRes[], t: number, party: number, durMin: number, closeMin: number | null, live: boolean): CallResult<T> {
  const bySeats = (a: { table: T }, b: { table: T }) => a.table.seats - b.table.seats;
  const all = tables.flatMap((table) => {
    const fit = fitFor(table, rows, t, party, durMin, closeMin, live);
    return fit ? [{ table, fit }] : [];
  });
  const fits = all.filter((x) => x.fit.full).sort(bySeats).slice(0, 4);
  const shorts = all.filter((x) => !x.fit.full && x.table.seats <= party + 2).sort(bySeats).slice(0, 2);
  let earliest: CallResult<T>['earliest'] = null;
  if (party && !fits.length) {
    const last = (closeMin ?? t + 12 * 60) - SOON;
    for (let s = Math.floor(t / 15) * 15 + 15; s <= last && !earliest; s += 15) {
      // Przyszłość oglądamy „nie na żywo”: kto ma rezerwację, ten wtedy siedzi.
      const hit = tables.filter((tb) => fitFor(tb, rows, s, party, durMin, closeMin, false)?.full).sort((a, b) => a.seats - b.seats)[0];
      if (hit) earliest = { t: s, table: hit };
    }
  }
  return { end: visitEnd(t, durMin, closeMin), fits, shorts, earliest };
}

/** Rozmiar planu w kratkach: zawartość + zapas `pad`, nie mniej niż `minW`×`minH`. */
export function planSize(
  items: { x: number; y: number; w: number; h: number }[],
  pad = 1,
  minW = 0,
  minH = 0,
): { w: number; h: number } {
  let w = minW, h = minH;
  for (const it of items) { w = Math.max(w, it.x + it.w + pad); h = Math.max(h, it.y + it.h + pad); }
  return { w: Math.ceil(w), h: Math.ceil(h) };
}
