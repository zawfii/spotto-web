'use client';

// Rezerwacje stolików: grafik dnia (stoliki × godziny) albo lista, nowe rezerwacje online na żywo (Realtime + co 30 s),
// dźwięk po „Włącz dźwięk”. Czytamy wprost z bazy (RLS: właściciel), każda zmiana idzie przez funkcję `reservations`.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOwnerVenue } from '@/lib/owner-client';
import { Btn, Card, CardTitle, Loading, NavIcon, NAV_ICONS, PageHeader, btnCls, inputCls, labelCls } from '@/components/owner/ui';
import { parsePlaceHours, warsawTime } from '@/lib/order';
import {
  ACTIVE_STATUSES, DEFAULT_RULES, callReservations, peoplePl, phoneLabel, warsawDate, warsawInstant,
  type ReservationRow, type ResStatus, type Room, type Rule, type Table, type VenueStatusTo,
} from '@/lib/reservations';
import DayGrid from '@/components/owner/reservations/DayGrid';
import DayList from '@/components/owner/reservations/DayList';
import AddReservation, { type AddInitial } from '@/components/owner/reservations/AddReservation';
import FloorView, { floorSummary } from '@/components/owner/reservations/FloorView';
import { dayLabel, gridHours, nightTail, openSpan, plural, relDay, seatsPl, shiftDate, warsawMinutes, weekdayKey, type DayHours } from '@/components/owner/reservations/day';

const COLS = 'id, table_id, starts_at, ends_at, party, status, source, guest_name, guest_phone, note, overlap_ok, seen_at, cancelled_by, created_at';
const COUNTED: ResStatus[] = ['pending', 'confirmed', 'seated', 'finished'];
const STATUS_LABEL: Record<ResStatus, string> = {
  pending: 'DO POTWIERDZENIA', confirmed: 'ZAREZERWOWANE', seated: 'SĄ NA MIEJSCU', finished: 'ZAKOŃCZONE',
  no_show: 'NIE PRZYSZLI', cancelled: 'ODWOŁANE', rejected: 'ODRZUCONE',
};
const SOURCE_LABEL = { online: 'Online, przez Spoot', phone: 'Telefonicznie', walkin: 'Z ulicy' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const VIEWS = { grid: 'Grafik', floor: 'Sala', list: 'Lista' } as const;
type View = keyof typeof VIEWS;
const VIEW_KEY = 'spoot.res.view';

type Setup = { enabled: boolean; durations: Rule[]; rooms: Room[]; tables: Table[]; hours: Record<string, DayHours> | null };

export default function ReservationsPage() {
  const { supabase, venue, place, loading } = useOwnerVenue();
  const placeId = venue?.place_id;
  const pathname = usePathname();
  const base = pathname.replace(/\/reservations$/, '');
  const [now, setNow] = useState(() => Date.now());
  // null = „dziś”, które przesuwa się samo (także po północy).
  const [picked, setDate] = useState<string | null>(null);
  const [view, setView] = useState<View>('grid');
  const [setup, setSetup] = useState<Setup | null>(null);
  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [attention, setAttention] = useState<ReservationRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<AddInitial | null>(null);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const seq = useRef(0);

  // Zapamiętany widok; bez niego telefon zaczyna od listy.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(VIEW_KEY); } catch { /* tryb prywatny */ }
    if (saved && Object.keys(VIEWS).includes(saved)) setView(saved as View);
    else if (window.innerWidth < 768) setView('list');
  }, []);
  const pickView = (v: View) => {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* tryb prywatny */ }
  };

  const loadSetup = useCallback(async () => {
    if (!placeId || !venue) return;
    const [{ data: s }, { data: rooms }, { data: tables }, { data: p }, { data: vd }] = await Promise.all([
      supabase.from('reservation_settings').select('enabled, durations').eq('place_id', placeId).maybeSingle(),
      supabase.from('reservation_rooms').select('id, place_id, name, active, position, decor').eq('place_id', placeId).order('position'),
      supabase.from('reservation_tables').select('id, place_id, room_id, name, seats, online, archived, position, shape, pos_x, pos_y, rot').eq('place_id', placeId).order('position'),
      supabase.from('places').select('hours').eq('id', placeId).maybeSingle(),
      supabase.from('venue_details').select('hours').eq('id', venue.id).maybeSingle(),
    ]);
    setSetup({
      enabled: !!s?.enabled,
      durations: s?.durations?.length ? s.durations : DEFAULT_RULES,
      rooms: (rooms ?? []) as Room[],
      tables: (tables ?? []) as Table[],
      hours: parsePlaceHours(p?.hours) ?? vd?.hours ?? null,
    });
  }, [supabase, placeId, venue]);

  useEffect(() => { loadSetup(); }, [loadSetup]);

  // Dzień lokalu, nie kalendarza: bar czynny do 2:00 ma noc 0:00–2:00 jeszcze „wczoraj” (tak jak godziny u gościa).
  const hoursMap = setup?.hours ?? null;
  const bizDate = (ms: number) => {
    const d = warsawDate(new Date(ms));
    return warsawMinutes(ms, d) < nightTail(hoursMap, d) ? shiftDate(d, -1) : d;
  };
  const today = bizDate(now);
  const date = picked ?? today;
  const span = openSpan(hoursMap?.[weekdayKey(date)]);
  const startMin = nightTail(hoursMap, date);
  const endMin = Math.max(1440, span?.[1] ?? 0);
  const ready = !!setup;

  const loadRows = useCallback(async () => {
    if (!placeId || !ready) return;
    const my = ++seq.current;
    const [{ data: day }, { data: att }] = await Promise.all([
      supabase.from('reservations').select(COLS).eq('place_id', placeId)
        .gte('starts_at', warsawInstant(date, startMin).toISOString())
        .lt('starts_at', warsawInstant(date, endMin).toISOString())
        .order('starts_at'),
      // Nowe online (nieoglądane) i czekające na potwierdzenie — z każdego dnia.
      supabase.from('reservations').select(COLS).eq('place_id', placeId)
        .in('status', ['pending', 'confirmed'])
        .gt('ends_at', new Date().toISOString())
        .or('status.eq.pending,and(source.eq.online,seen_at.is.null)')
        .order('starts_at'),
    ]);
    if (my !== seq.current) return; // starsza odpowiedź (np. po szybkiej zmianie dnia)
    setRows((day ?? []) as ReservationRow[]);
    setAttention((att ?? []) as ReservationRow[]);
  }, [supabase, placeId, ready, date, startMin, endMin]);

  useEffect(() => { loadRows(); }, [loadRows]);

  // Na żywo + zapas co 30 s (zerwane połączenie) + przesunięcie linii „teraz”.
  const loadRef = useRef(loadRows);
  loadRef.current = loadRows;
  useEffect(() => {
    if (!placeId) return;
    const channel = supabase
      .channel(`reservations-${placeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations', filter: `place_id=eq.${placeId}` }, () => loadRef.current())
      .subscribe();
    const poll = setInterval(() => { loadRef.current(); setNow(Date.now()); }, 30_000);
    return () => { supabase.removeChannel(channel); clearInterval(poll); };
  }, [supabase, placeId]);

  const unseen = attention.filter((r) => r.source === 'online' && !r.seen_at);
  const pending = attention.filter((r) => r.status === 'pending');

  // Dźwięk jak w Zamówieniach; przeglądarka gra dopiero po kliknięciu „Włącz dźwięk”.
  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.25].forEach((at, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 1046 : 784;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.25);
    });
  }, []);
  const seenCount = useRef(0);
  useEffect(() => {
    if (sound && unseen.length > seenCount.current) beep();
    seenCount.current = unseen.length;
  }, [sound, unseen.length, beep]);
  useEffect(() => {
    document.title = unseen.length ? `(${unseen.length}) Nowa rezerwacja · Spoot` : 'Rezerwacje · Spoot';
  }, [unseen.length]);

  async function enableSound() {
    audio.current ??= new AudioContext();
    await audio.current.resume();
    setSound(true);
    beep();
  }

  /** Operacja `venue`; przy zajętym stoliku pyta i ponawia z `force`. null = właściciel się wycofał. */
  async function venueCall(body: Record<string, unknown>, overlapQuestion?: string) {
    const { data: { session } } = await supabase.auth.getSession();
    const send = (force?: boolean) =>
      callReservations<{ ok: boolean; id?: string }>({ action: 'venue', ...body, ...(force ? { force: true } : null) }, session?.access_token);
    const r = await send();
    if (r.ok || r.data.code !== 'overlap' || !overlapQuestion) return r;
    return window.confirm(overlapQuestion) ? send(true) : null;
  }

  async function act(body: Record<string, unknown>, overlapQuestion?: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await venueCall(body, overlapQuestion);
    setBusy(false);
    if (r && !r.ok) setError(r.error);
    loadRows();
  }

  const setStatus = (id: string, to: VenueStatusTo, question?: string) => {
    if (!question || window.confirm(question)) act({ op: 'status', id, to });
  };

  async function add(body: Record<string, unknown>): Promise<string | null> {
    // Formularz podaje dzień lokalu; godzina z nocy po północy (bar do 2:00, „00:45”) to już następny dzień kalendarza.
    let calDate = body.date;
    if (body.source === 'phone' && typeof body.date === 'string' && typeof body.time === 'string') {
      const min = Number(body.time.slice(0, 2)) * 60 + Number(body.time.slice(3, 5));
      // Dzień czynny po północy (18:00–2:00): godzina przed otwarciem to noc po północy, także sama 2:00.
      const sp = openSpan(hoursMap?.[weekdayKey(body.date)]);
      if (sp && sp[1] > 1440 && min < sp[0]) calDate = shiftDate(body.date, 1);
    }
    const r = await venueCall({ ...body, date: calDate, place_id: placeId }, 'Ten stolik jest wtedy zajęty. Dopisać mimo to?');
    if (!r) return '';
    if (!r.ok) return r.data.code === 'no_table' ? 'Brak wolnego stolika dla tylu osób. Wybierz stolik ręcznie.' : r.error;
    setAdding(null);
    setDate(body.source === 'walkin' || body.date === today ? null : String(body.date));
    if (r.data.id) setSelectedId(r.data.id);
    loadRows();
    return null;
  }

  async function toggleOnline() {
    if (!setup || !placeId) return;
    const enabled = !setup.enabled;
    const activeRooms = new Set(setup.rooms.filter((r) => r.active).map((r) => r.id));
    if (enabled && !setup.tables.some((t) => t.online && !t.archived && activeRooms.has(t.room_id))) {
      setError('Najpierw dodaj stoliki z rezerwacjami online w „Sale i zasady”.');
      return;
    }
    setSetup({ ...setup, enabled });
    const { error: e } = await supabase.from('reservation_settings').upsert({ place_id: placeId, enabled }, { onConflict: 'place_id' });
    if (e) {
      setSetup((s) => s && { ...s, enabled: !enabled });
      setError('Nie udało się przełączyć rezerwacji online. Spróbuj jeszcze raz.');
    }
  }

  if (loading || (placeId && !setup)) return <Loading />;
  if (!setup || !placeId) return null;

  const liveTables = setup.tables.filter((t) => !t.archived);
  const tableName = (id: string) => setup.tables.find((t) => t.id === id)?.name ?? '?';
  const counted = rows.filter((r) => COUNTED.includes(r.status));
  const guests = counted.reduce((sum, r) => sum + r.party, 0);
  const rel = relDay(date, today);
  const minutes = (iso: string) => warsawMinutes(Date.parse(iso), date);
  const hours = gridHours(span, rows.filter((r) => r.status !== 'cancelled' && r.status !== 'rejected').map((r) => [minutes(r.starts_at), minutes(r.ends_at)]));
  const when = (r: ReservationRow) => {
    const d = warsawDate(new Date(r.starts_at));
    return `${relDay(d, today) || dayLabel(d, true)} ${warsawTime(r.starts_at)}–${warsawTime(r.ends_at)}`;
  };
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        eyebrow={place?.name?.toUpperCase() ?? ''}
        title="Rezerwacje"
        sub={view === 'floor' && date === today && liveTables.length > 0
          ? floorSummary(setup.rooms, setup.tables, rows, date, now)
          : `${rel ? cap(rel) : cap(dayLabel(date))}: ${counted.length} ${plural(counted.length, 'rezerwacja', 'rezerwacje', 'rezerwacji')}, razem ${guests} ${guests === 1 ? 'gość' : 'gości'}.`}
      >
        {sound ? (
          <span className="inline-flex h-11 items-center gap-2 rounded-2xl bg-spoot-card px-3.5 font-display text-[13px] font-bold">Dźwięk włączony</span>
        ) : (
          <Btn variant="outline" onClick={enableSound}>Włącz dźwięk</Btn>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={setup.enabled}
          onClick={toggleOnline}
          className={`inline-flex h-11 items-center gap-2.5 rounded-2xl pl-3.5 pr-2 font-display text-[13px] font-bold ${setup.enabled ? 'bg-spoot-green text-white' : 'bg-spoot-card text-spoot-ink'}`}
        >
          Rezerwacje online
          <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full p-0.5 ${setup.enabled ? 'justify-end bg-white/30' : 'justify-start bg-spoot-chip'}`}>
            <span className="h-5 w-5 rounded-full bg-white" />
          </span>
        </button>
        <Link href={`${pathname}/settings`} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-spoot-card px-3.5 font-display text-[13px] font-bold">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
          Sale i zasady
        </Link>
        <Link href={`${pathname}/plan`} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-spoot-card px-3.5 font-display text-[13px] font-bold">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M3.5 12h6M14 3.5v6M14 20.5v-5" /></svg>
          Ułóż salę
        </Link>
        {liveTables.length > 0 && (
          <Btn onClick={() => setAdding({})} aria-label="Nowa rezerwacja"><NavIcon>{NAV_ICONS.plus}</NavIcon>Rezerwacja</Btn>
        )}
      </PageHeader>

      {!setup.hours && (
        <div role="alert" className="rounded-2xl bg-spoot-tint p-4 font-display font-bold">
          Uzupełnij godziny otwarcia w <Link href={`${base}/settings`} className="underline underline-offset-4">Profilu lokalu</Link> — bez nich goście nie zobaczą wolnych godzin.
        </div>
      )}

      {unseen.length > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border-2 border-spoot-orange bg-spoot-tint px-4 py-3.5">
          <ul className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
            {unseen.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 text-[15px]">
                <span className="rounded-full bg-spoot-orange px-2 py-0.5 font-display text-[11px] font-extrabold tracking-[0.5px]">NOWA</span>
                <span className="min-w-0 flex-1">
                  <button type="button" className="font-bold underline underline-offset-4" onClick={() => { const d = bizDate(Date.parse(r.starts_at)); setDate(d === today ? null : d); setSelectedId(r.id); }}>
                    {r.guest_name}
                  </button>
                  , {peoplePl(r.party)}, {when(r)}, stolik {tableName(r.table_id)}. Online o {warsawTime(r.created_at)}.
                </span>
              </li>
            ))}
          </ul>
          <Btn disabled={busy} onClick={() => act({ op: 'seen', place_id: placeId })}>Widzę</Btn>
        </div>
      )}

      {pending.length > 0 && (
        <section aria-label="Do potwierdzenia" className="flex flex-col gap-3">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">DO POTWIERDZENIA · {pending.length}</h2>
          {pending.map((r) => (
            <article key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-spoot-card px-[18px] py-4">
              <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-0.5">
                <span className="font-display text-lg font-bold">{r.guest_name}</span>
                <span><b>{when(r)}</b> · {peoplePl(r.party)} · stolik {tableName(r.table_id)}</span>
                {r.guest_phone && <a className="self-start underline underline-offset-4" href={`tel:+${r.guest_phone}`}>{phoneLabel(r.guest_phone)}</a>}
                {r.note && <span>Uwagi: {r.note}</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn disabled={busy} onClick={() => setStatus(r.id, 'confirmed')}>Potwierdź</Btn>
                <Btn variant="outline" disabled={busy} onClick={() => setStatus(r.id, 'rejected', `Odrzucić rezerwację: ${r.guest_name}, ${when(r)}?`)}>Odrzuć</Btn>
              </div>
            </article>
          ))}
        </section>
      )}

      {liveTables.length === 0 ? (
        <Card className="flex flex-col items-start gap-3">
          <CardTitle>Zacznij od sal i stolików</CardTitle>
          <p className="text-spoot-ink2">Dodaj sale i stoliki z liczbą miejsc. Grafik dnia pokaże, które są wolne, a goście zarezerwują online tylko wolny stolik.</p>
          <Link href={`${pathname}/settings`} className={btnCls()}>Sale i zasady</Link>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Poprzedni dzień" onClick={() => setDate(shiftDate(date, -1))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-spoot-card">
              <span className="rotate-180"><NavIcon>{NAV_ICONS.chevron}</NavIcon></span>
            </button>
            <span className="inline-flex min-h-11 items-center rounded-xl bg-spoot-ink px-4 font-display text-sm font-bold text-white">
              {rel ? `${cap(rel)}, ${dayLabel(date)}` : cap(dayLabel(date))}
            </span>
            <button type="button" aria-label="Następny dzień" onClick={() => setDate(shiftDate(date, 1))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-spoot-card">
              <NavIcon>{NAV_ICONS.chevron}</NavIcon>
            </button>
            {date !== today && <Btn variant="ghost" onClick={() => setDate(null)}>Dziś</Btn>}
            <label className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-spoot-card px-3 font-display text-[13px] font-bold">
              Inny dzień
              <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-transparent font-body text-sm font-normal" />
            </label>
            <div role="group" aria-label="Widok" className="grid grid-cols-3 gap-1 rounded-[14px] bg-spoot-card p-1 sm:ml-auto">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => pickView(v)}
                  className={`h-11 rounded-[10px] px-4 font-display text-sm font-bold ${view === v ? 'bg-spoot-ink text-white' : ''}`}>
                  {VIEWS[v]}
                </button>
              ))}
            </div>
          </div>

          {view === 'grid' ? (
            <DayGrid
              rooms={setup.rooms}
              tables={setup.tables}
              rows={rows}
              date={date}
              hours={hours}
              nowMin={date === today ? warsawMinutes(now, date) : null}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          ) : view === 'floor' ? (
            <FloorView
              rooms={setup.rooms}
              tables={setup.tables}
              rows={rows}
              durations={setup.durations}
              span={span}
              date={date}
              today={today}
              now={now}
              selectedId={selectedId}
              busy={busy}
              planHref={`${pathname}/plan`}
              onSelect={setSelectedId}
              onStatus={setStatus}
              onAdd={setAdding}
            />
          ) : (
            <DayList rows={rows} tableName={tableName} selectedId={selectedId} busy={busy} onSelect={setSelectedId} onStatus={(id, to) => setStatus(id, to)} />
          )}

          {selected && (
            <Details
              r={selected}
              rows={rows}
              tables={setup.tables.filter((t) => !t.archived || t.id === selected.table_id)}
              tableName={tableName}
              today={today}
              busy={busy}
              onStatus={(to, question) => setStatus(selected.id, to, question)}
              onMove={(tableId) => act({ op: 'move', id: selected.id, table_id: tableId }, 'Ten stolik jest wtedy zajęty. Przenieść mimo to?')}
            />
          )}
        </>
      )}

      {adding && (
        <AddReservation
          date={date}
          initial={adding}
          rooms={setup.rooms}
          tables={liveTables}
          durations={setup.durations}
          onSubmit={add}
          onClose={() => setAdding(null)}
        />
      )}

      {error && (
        <div role="alert" className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border-[1.5px] border-spoot-danger bg-spoot-input p-4 text-spoot-danger shadow-lg">
          <span className="grow">{error}</span>
          <Btn variant="ghost" onClick={() => setError(null)}>Zamknij</Btn>
        </div>
      )}
    </>
  );
}

function Details({ r, rows, tables, tableName, today, busy, onStatus, onMove }: {
  r: ReservationRow;
  rows: ReservationRow[];
  tables: Table[];
  tableName: (id: string) => string;
  today: string;
  busy: boolean;
  onStatus: (to: VenueStatusTo, question?: string) => void;
  onMove: (tableId: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [r.id]);

  const isNew = r.source === 'online' && !r.seen_at && (r.status === 'pending' || r.status === 'confirmed');
  const status = r.status === 'cancelled' ? `ODWOŁANE PRZEZ ${r.cancelled_by === 'guest' ? 'GOŚCIA' : 'LOKAL'}` : STATUS_LABEL[r.status];
  const created = warsawDate(new Date(r.created_at));
  const [s, e] = [Date.parse(r.starts_at), Date.parse(r.ends_at)];
  const taken = (tableId: string) => rows.some((o) =>
    o.id !== r.id && o.table_id === tableId && ACTIVE_STATUSES.includes(o.status) && Date.parse(o.starts_at) < e && Date.parse(o.ends_at) > s);

  const move = (r.status === 'confirmed' || r.status === 'seated') && (
    <label className={labelCls}>
      Przenieś na stolik
      <select value={r.table_id} onChange={(ev) => !busy && ev.target.value !== r.table_id && onMove(ev.target.value)} className={`${inputCls} text-[15px]`}>
        {tables.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {seatsPl(t.seats)}{t.id === r.table_id ? ' (teraz)' : taken(t.id) ? ' · zajęty' : ''}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section ref={ref} aria-label="Wybrana rezerwacja" className="flex scroll-mb-4 flex-wrap gap-x-8 gap-y-5 rounded-2xl bg-spoot-card p-5">
      <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-1.5 text-[15px]">
        <span className="font-display text-[11px] font-bold tracking-[1.2px]">{isNew ? `NOWA · ${status}` : status}</span>
        <span className="font-display text-2xl font-extrabold leading-[30px]">{r.guest_name}</span>
        <span><b>{warsawTime(r.starts_at)}–{warsawTime(r.ends_at)}</b> · {peoplePl(r.party)} · stolik {tableName(r.table_id)}</span>
        {r.guest_phone && <span>Telefon: <a href={`tel:+${r.guest_phone}`} className="font-bold underline underline-offset-4">{phoneLabel(r.guest_phone)}</a></span>}
        <span>{r.note ? `Uwagi: ${r.note}` : 'Bez uwag'}</span>
        <span className="text-[13px] text-spoot-ink2">
          {SOURCE_LABEL[r.source]} · {relDay(created, today) || dayLabel(created, true)} o {warsawTime(r.created_at)}
        </span>
      </div>

      <div className="flex flex-[1_1_300px] flex-col gap-2.5">
        {r.status === 'pending' && (
          <div className="flex flex-wrap gap-2">
            <Btn disabled={busy} onClick={() => onStatus('confirmed')}>Potwierdź</Btn>
            <Btn variant="outline" disabled={busy} onClick={() => onStatus('rejected', 'Odrzucić tę rezerwację?')}>Odrzuć</Btn>
          </div>
        )}
        {r.status === 'confirmed' && (
          <>
            <div className="flex flex-wrap gap-2">
              <Btn disabled={busy} onClick={() => onStatus('seated')}>Przyszli</Btn>
              <Btn variant="outline" disabled={busy} onClick={() => onStatus('no_show', 'Oznaczyć, że nie przyszli? Stolik wróci do wolnych dla gości online.')}>Nie przyszli</Btn>
            </div>
            {move}
            <Btn variant="danger" disabled={busy} className="self-start border-[1.5px] border-spoot-danger"
              onClick={() => onStatus('cancelled', 'Odwołać tę rezerwację? Stolik wróci do wolnych.')}>
              Odwołaj…
            </Btn>
          </>
        )}
        {r.status === 'seated' && (
          <>
            <div className="flex flex-wrap gap-2">
              <Btn disabled={busy} onClick={() => onStatus('finished')}>Wyszli, zwolnij stolik</Btn>
              <Btn variant="ghost" disabled={busy} onClick={() => onStatus('undo_seat')}>Cofnij</Btn>
            </div>
            <span className="text-[13px] leading-[18px] text-spoot-ink2">Wcześniejsze wyjście zwalnia stolik dla kolejnych gości online.</span>
            {move}
          </>
        )}
        {r.status === 'no_show' && (
          <>
            <Btn variant="outline" disabled={busy} className="self-start" onClick={() => onStatus('undo_no_show')}>Cofnij: jednak przyszli</Btn>
            <span className="text-[13px] leading-[18px] text-spoot-ink2">Stolik jest znowu wolny dla gości online.</span>
          </>
        )}
      </div>
    </section>
  );
}
