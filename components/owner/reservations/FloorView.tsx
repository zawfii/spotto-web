'use client';

// Widok „Sala”: które stoliki są wolne teraz (albo o wybranej godzinie) i na ile, „Ktoś dzwoni?” i karta wybranego stolika.
// Na telefonie plan na całą szerokość, a „Ktoś dzwoni?” albo stolik w dolnym arkuszu.
// Projekt: repo Spoot, docs/superpowers/specs/2026-12-08-plan-sali-design.md (kanwa SalaTeraz, SalaTelefon).

import { useState } from 'react';
import { Btn, btnCls, NavIcon, NAV_ICONS } from '@/components/owner/ui';
import { durationFor, peoplePl, phoneLabel, type ReservationRow, type Room, type Rule, type Table, type VenueStatusTo } from '@/lib/reservations';
import { callList, fitFor, hm, tableState, type FloorRes } from './floor';
import { showTimes } from './sala';
import { durLabel, plural, seatsPl, warsawMinutes } from './day';
import FloorPlan from './FloorPlan';
import type { AddInitial } from './AddReservation';

const ROW_STATE: Record<string, string> = {
  pending: 'do potwierdzenia', confirmed: 'rezerwacja', seated: 'są na miejscu', finished: 'było', no_show: 'nie przyszli',
};
const NO_SHOW_Q = 'Oznaczyć, że nie przyszli? Stolik wróci do wolnych dla gości online.';
const PHONE = <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />;
const SHEET = 'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:max-h-[75dvh] max-md:overflow-y-auto max-md:rounded-t-3xl max-md:border-t-2 max-md:border-spoot-ink max-md:bg-spoot-input max-md:px-4 max-md:pb-5 max-md:pt-2.5 max-md:shadow-[0_-8px_24px_rgba(3,39,26,0.15)]';
const chip = (on: boolean) =>
  `min-h-11 shrink-0 whitespace-nowrap rounded-xl font-display text-sm font-bold ${on ? 'bg-spoot-ink text-white' : 'bg-spoot-card text-spoot-ink'}`;
/** Godzina do formularza („9:30” → „09:30”). */
const hhmm = (min: number) => hm(min).padStart(5, '0');

const ACTIVE = new Set(['pending', 'confirmed', 'seated']);

/** Sale i stoliki na planie: czynne (bez usuniętych), a nieczynne i usunięte tylko, gdy mają tego dnia aktywne rezerwacje (jak Grafik). */
function onFloor(rooms: Room[], tables: Table[], rows: ReservationRow[]) {
  const used = new Set(rows.filter((r) => ACTIVE.has(r.status)).map((r) => r.table_id));
  const active = new Set(rooms.filter((r) => r.active).map((r) => r.id));
  const shown = tables.filter((t) => (!t.archived && active.has(t.room_id)) || used.has(t.id));
  return { rooms: rooms.filter((r) => shown.some((t) => t.room_id === r.id)), tables: shown };
}

const toFloor = (rows: ReservationRow[], date: string): FloorRes[] => rows.map((r) => ({
  id: r.id, table_id: r.table_id, status: r.status, party: r.party, name: r.guest_name,
  s: warsawMinutes(Date.parse(r.starts_at), date), e: warsawMinutes(Date.parse(r.ends_at), date),
}));

/** „Teraz 18:40: 5 z 10 stolików wolnych, w ciągu godziny przychodzą 3 rezerwacje.” */
export function floorSummary(allRooms: Room[], allTables: Table[], rows: ReservationRow[], date: string, now: number): string {
  const { tables } = onFloor(allRooms, allTables, rows);
  const fr = toFloor(rows, date);
  const t = Math.floor(warsawMinutes(now, date));
  const free = tables.filter((tb) => ['free', 'soon'].includes(tableState(tb.id, fr, t, true).kind)).length;
  const soon = fr.filter((r) => (r.status === 'pending' || r.status === 'confirmed') && r.s > t && r.s - t <= 60).length;
  return `Teraz ${hm(t)}: ${free} z ${tables.length} ${plural(tables.length, 'stolika', 'stolików', 'stolików')} ${free === 1 ? 'wolny' : 'wolnych'}, `
    + (soon ? `w ciągu godziny ${plural(soon, 'przychodzi', 'przychodzą', 'przychodzi')} ${soon} ${plural(soon, 'rezerwacja', 'rezerwacje', 'rezerwacji')}.` : 'w ciągu godziny bez rezerwacji.');
}

type Props = {
  rooms: Room[];
  tables: Table[];
  /** Rezerwacje dnia (wszystkie statusy). */
  rows: ReservationRow[];
  durations: Rule[];
  /** Otwarcie i zamknięcie w minutach dnia; null = brak godzin. */
  span: [number, number] | null;
  date: string;
  today: string;
  now: number;
  selectedId: string | null;
  busy: boolean;
  planHref: string;
  onSelect: (id: string) => void;
  onStatus: (id: string, to: VenueStatusTo, question?: string) => void;
  onAdd: (initial: AddInitial) => void;
};

export default function FloorView({
  rooms: allRooms, tables: allTables, rows, durations, span, date, today, now, selectedId, busy, planHref, onSelect, onStatus, onAdd,
}: Props) {
  // null = „Teraz” (dziś) albo pierwsza godzina (inny dzień).
  const [when, setWhen] = useState<number | null>(null);
  const [party, setParty] = useState(0);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  // Dolny arkusz na telefonie.
  // Na start zamknięty: na telefonie nad planem zostaje tylko przycisk „Ktoś dzwoni?”.
  const [sheet, setSheet] = useState<'call' | 'table' | null>(null);

  const { rooms, tables } = onFloor(allRooms, allTables, rows);
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];
  if (!room) return <p className="text-spoot-ink2">Żadna czynna sala nie ma stolików. Włącz salę w „Sale i zasady”.</p>;

  const fr = toFloor(rows, date);
  const nowMin = date === today ? Math.floor(warsawMinutes(now, date)) : null;
  const times = showTimes(span, nowMin);
  const at = when != null && times.includes(when) ? when : null;
  const live = at == null && nowMin != null;
  const t = at ?? nowMin ?? times[0];
  const closeMin = span?.[1] ?? null;
  const durMin = durationFor(durations, party);
  const state = (id: string) => tableState(id, fr, t, live);
  // „Teraz” wpisuje się od najbliższego kwadransa (jak formularz), więc i „Pasuje” liczymy od niego.
  const from = live ? Math.ceil(t / 15) * 15 : t;
  const fits = new Map(tables.map((tb) => [tb.id, fitFor(tb, fr, from, party, durMin, closeMin, live)]));
  const call = party ? callList(tables, fr, from, party, durMin, closeMin, live) : null;
  const roomName = (id: string) => rooms.find((r) => r.id === id)?.name ?? '';
  const time = hhmm(from);
  const add = (initial: AddInitial) => { setSheet(null); onAdd(initial); };
  const sel = tables.find((tb) => tb.id === tableId) ?? null;

  const close = (
    <button type="button" aria-label="Zamknij" onClick={() => setSheet(null)} className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center md:hidden">
      <NavIcon>{NAV_ICONS.close}</NavIcon>
    </button>
  );

  let card = (
    <div className="flex items-start gap-2">
      <p className="flex-1 text-sm text-spoot-ink2">Kliknij stolik na planie, żeby zobaczyć jego rezerwacje.</p>
      {close}
    </div>
  );
  if (sel) {
    const st = state(sel.id);
    const r = st.res!; // brak tylko przy wolnym bez dalszych rezerwacji
    const who = st.res ? `${r.name}, ${peoplePl(r.party)}` : '';
    const line = st.kind === 'free' ? (st.res ? `Wolny do ${hm(r.s)}, potem ${who}.` : 'Wolny do końca dnia.')
      : st.kind === 'busy' ? `Zajęty: ${who}, ${t < r.e ? `do ${hm(r.e)}` : `po czasie (do ${hm(r.e)})`}.`
        : st.kind === 'soon' ? `Wolny. O ${hm(r.s)} przychodzi ${who}.`
          : `Rezerwacja na ${hm(r.s)}: ${who}. Jeszcze ich nie ma (${st.sub.slice(1)}).`;
    const list = fr.filter((x) => x.table_id === sel.id && ROW_STATE[x.status]).sort((a, b) => a.s - b.s);
    const walkin: AddInitial = { tableId: sel.id, party: party || undefined, source: 'walkin' };
    // Telefon gościa: przy spóźnionych to pierwsza rzecz do zrobienia.
    const phone = st.res ? rows.find((x) => x.id === r.id)?.guest_phone : null;
    const late = st.kind === 'late';
    card = (
      <>
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-display text-[11px] font-bold tracking-[1.2px]">
              {roomName(sel.room_id).toUpperCase()} · {live ? `TERAZ ${hm(t)}` : `O ${hm(t)}`}
            </span>
            <h2 className="font-display text-[22px] font-extrabold leading-7">Stolik {sel.name} · {seatsPl(sel.seats)}</h2>
            <p className="text-sm text-spoot-ink2">{line}</p>
          </div>
          {close}
        </div>
        <div className="flex flex-col border-t border-spoot-line">
          {list.map((x) => (
            <button key={x.id} type="button" aria-pressed={selectedId === x.id} onClick={() => { onSelect(x.id); setSheet(null); }}
              className={`flex min-h-11 items-center gap-2.5 border-b border-spoot-line text-left text-sm ${selectedId === x.id ? 'underline underline-offset-4' : ''}`}>
              <span className="w-[92px] shrink-0 whitespace-nowrap font-display font-bold">{hm(x.s)}–{hm(x.e)}</span>
              <span className="min-w-0 flex-1">{x.name} · {x.party} os.</span>
              <span className="shrink-0 text-xs text-spoot-ink2">{ROW_STATE[x.status]}</span>
            </button>
          ))}
          {!list.length && <span className="py-2.5 text-sm text-spoot-ink2">{nowMin != null ? 'Dziś' : 'Tego dnia'} bez rezerwacji na ten stolik.</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {phone && late && (
            <a href={`tel:+${phone}`} className={btnCls()}><NavIcon>{PHONE}</NavIcon>Zadzwoń {phoneLabel(phone)}</a>
          )}
          {(st.kind === 'free' || (st.kind === 'soon' && !live)) && (
            <Btn onClick={() => add({ time, party: party || undefined, tableId: sel.id, source: 'phone' })}>Wpisz rezerwację</Btn>
          )}
          {/* Z ulicy i statusy gości tylko „teraz”. */}
          {live && st.kind === 'free' && <Btn variant="outline" onClick={() => add(walkin)}>Posadź gości z ulicy</Btn>}
          {live && st.kind === 'soon' && (
            <>
              <Btn disabled={busy} onClick={() => onStatus(r.id, 'seated')}>Przyszli</Btn>
              <Btn variant="outline" onClick={() => add({ ...walkin, until: rows.find((x) => x.id === r.id)?.starts_at })}>Posadź kogoś do {hm(r.s)}</Btn>
            </>
          )}
          {st.kind === 'busy' && r.status === 'seated' && <Btn disabled={busy} onClick={() => onStatus(r.id, 'finished')}>Wyszli, zwolnij stolik</Btn>}
          {late && (
            <>
              <Btn variant={phone ? 'outline' : undefined} disabled={busy} onClick={() => onStatus(r.id, 'seated')}>Przyszli</Btn>
              {r.status === 'confirmed' && <Btn variant="outline" disabled={busy} onClick={() => onStatus(r.id, 'no_show', NO_SHOW_Q)}>Nie przyszli</Btn>}
            </>
          )}
          {phone && !late && (
            <a href={`tel:+${phone}`} className={btnCls('outline')}><NavIcon>{PHONE}</NavIcon>Zadzwoń {phoneLabel(phone)}</a>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <div role="group" aria-label="Pokaż salę na godzinę" className="flex shrink-0 items-center gap-2 overflow-x-auto overflow-y-hidden pb-1.5 [scrollbar-width:thin]">
        <span className="mr-1 hidden shrink-0 font-display text-[11px] font-bold tracking-[1.2px] md:inline">POKAŻ NA</span>
        {nowMin != null && (
          <button type="button" aria-pressed={live} onClick={() => setWhen(null)} className={`${chip(live)} px-3.5`}>Teraz {hm(nowMin)}</button>
        )}
        {times.map((m) => (
          <button key={m} type="button" aria-pressed={!live && m === t} onClick={() => setWhen(m)} className={`${chip(!live && m === t)} px-3.5`}>{hm(m)}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Plan sali" className="flex min-w-0 flex-[1_1_608px] flex-col gap-3 rounded-2xl bg-spoot-card p-3 md:p-4">
          {rooms.length > 1 && (
            <div role="group" aria-label="Sale" className="flex flex-wrap gap-2">
              {rooms.map((rm) => {
                const n = tables.filter((tb) => tb.room_id === rm.id && fits.get(tb.id)?.full).length;
                const on = rm.id === room.id;
                return (
                  <button key={rm.id} type="button" aria-pressed={on} onClick={() => setRoomId(rm.id)} className={`${chip(on)} inline-flex items-center gap-2 px-3.5`}>
                    {rm.name}
                    {n > 0 && (
                      <span className="rounded-full bg-spoot-orange px-2 py-0.5 text-[11px] font-extrabold text-spoot-ink">{n} {plural(n, 'pasuje', 'pasują', 'pasuje')}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <FloorPlan
            room={room}
            tables={tables.filter((tb) => tb.room_id === room.id)}
            state={state}
            fit={(id) => fits.get(id) ?? null}
            dim={party > 0}
            selected={tableId}
            planHref={planHref}
            onPick={(id) => { setTableId(id); setSheet('table'); }}
          />
        </section>

        <div className={`flex min-w-0 flex-col gap-5 max-md:gap-3 md:flex-[1_1_300px] ${sheet ? SHEET : 'max-md:hidden'}`}>
          <span aria-hidden="true" className="mx-auto h-1 w-10 shrink-0 rounded-full bg-spoot-chip md:hidden" />
          <section aria-label="Ktoś dzwoni" className={`flex flex-col gap-3.5 rounded-2xl border-2 border-spoot-ink bg-spoot-input p-5 max-md:rounded-none max-md:border-0 max-md:p-0 ${sheet === 'table' ? 'max-md:hidden' : ''}`}>
            <div className="flex items-center gap-2.5">
              <NavIcon>{PHONE}</NavIcon>
              <h2 className="flex-1 font-display text-xl font-extrabold leading-[26px] max-md:text-lg">Ktoś dzwoni?</h2>
              {close}
            </div>
            <div className="flex flex-col gap-2">
              <span className="font-display text-[11px] font-bold tracking-[1.2px] max-md:hidden">ILE OSÓB</span>
              <div role="group" aria-label="Ile osób" className="grid grid-cols-8 gap-1.5 md:grid-cols-4">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button key={n} type="button" aria-pressed={party === n} onClick={() => setParty(party === n ? 0 : n)} className={chip(party === n)}>
                    {n === 8 ? '8+' : n}
                  </button>
                ))}
              </div>
            </div>
            <div aria-live="polite" className="flex flex-col gap-2.5">
              {call && (
                <>
                  <p className="text-[15px] font-bold">
                    {peoplePl(party)} · {live && from === t ? 'teraz' : `o ${hm(from)}`} do {hm(call.end)} ({call.end < from + durMin ? 'do zamknięcia' : durLabel(durMin)})
                  </p>
                  {call.fits.map(({ table: tb, fit }) => (
                    <div key={tb.id} className="flex min-h-14 items-center gap-2.5 rounded-xl bg-[#e3efe8] py-2 pl-3 pr-2">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-display text-[15px] font-extrabold">{tb.name} · {seatsPl(tb.seats)}</span>
                        <span className="text-[13px] text-spoot-ink2">
                          {roomName(tb.room_id)} · {fit.until == null ? 'wolny do końca dnia' : `wolny do ${hm(fit.until)}`}
                        </span>
                      </span>
                      <Btn aria-label={`Wpisz rezerwację, stolik ${tb.name}`} onClick={() => add({ time, party, tableId: tb.id, source: 'phone' })}>Wpisz</Btn>
                    </div>
                  ))}
                  {call.shorts.length > 0 && (
                    <>
                      <span className="mt-1 font-display text-[11px] font-bold tracking-[1.2px]">NA KRÓCEJ</span>
                      {call.shorts.map(({ table: tb, fit }) => (
                        <div key={tb.id} className="flex min-h-12 flex-col justify-center rounded-xl bg-spoot-tint px-3 py-2">
                          <span className="font-display text-sm font-extrabold">{tb.name} · {seatsPl(tb.seats)}</span>
                          <span className="text-[13px] text-spoot-ink2">Tylko do {hm(fit.until!)}, potem rezerwacja</span>
                        </div>
                      ))}
                    </>
                  )}
                  {!call.fits.length && (
                    <p className="rounded-xl bg-spoot-card p-3 text-sm leading-5">
                      {call.earliest
                        ? `Na ${durLabel(durMin)} nic wolnego. Najwcześniej o ${hm(call.earliest.t)} (${call.earliest.table.name}).`
                        : `Na ${peoplePl(party)} nic się już ${nowMin != null ? 'dziś' : 'tego dnia'} nie zwolni.`}
                    </p>
                  )}
                </>
              )}
            </div>
          </section>

          <section aria-label="Wybrany stolik" className={`flex flex-col gap-3 rounded-2xl bg-spoot-card p-5 max-md:rounded-none max-md:bg-transparent max-md:p-0 ${sheet === 'call' ? 'max-md:hidden' : ''}`}>
            {card}
          </section>
        </div>
      </div>

      {!sheet && (
        <button type="button" onClick={() => setSheet('call')}
          className="fixed bottom-4 right-4 z-30 inline-flex h-12 items-center gap-2 rounded-2xl bg-spoot-ink px-5 font-display text-sm font-bold text-white shadow-lg md:hidden">
          <NavIcon>{PHONE}</NavIcon>Ktoś dzwoni?
        </button>
      )}
    </>
  );
}
