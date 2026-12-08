'use client';

// „Ułóż salę”: stoliki i elementy sali (bar, wejście, okna) na planie w kratkach. Wszystko to szkic w stanie strony;
// „Zapisz układ” zapisuje zmienione stoliki, wstawia nowe i zapisuje `decor` zmienionych sal, „Cofnij zmiany” wraca do bazy.
// Usunięcie zapisanego stolika (archiwum przez RPC, historia zostaje) działa od razu, jak w „Sale i zasady”.
// Projekt: repo Spoot, docs/superpowers/specs/2026-12-08-plan-sali-design.md

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOwnerVenue } from '@/lib/owner-client';
import { Btn, Loading, NavIcon, NAV_ICONS, labelCls } from '@/components/owner/ui';
import { seatsPl } from '@/components/owner/reservations/day';
import { CELL, MIN_H, MIN_W, SNAP, chairs, planSize, tableSize, type Decor, type Shape } from '@/components/owner/reservations/floor';
import { firstFree, nextName, type Rect } from '@/components/owner/reservations/plan';

type DTable = { id: string; room_id: string; name: string; seats: number; online: boolean; shape: Shape; pos_x: number | null; pos_y: number | null; rot: number; position: number };
type DRoom = { id: string; name: string; active: boolean; decor: Decor[] };
type Sel = { kind: 't'; id: string } | { kind: 'd'; i: number };
type Drag = { sel: Sel; px: number; py: number; r: Rect; resize: boolean; moved: boolean };

const NEW = 'new-';
let newSeq = 0;
/** Kolumny stolika, które zapisuje ten ekran. */
const KEYS = ['name', 'seats', 'online', 'shape', 'rot', 'pos_x', 'pos_y'] as const;
/** pos_x/pos_y w bazie: 0–200 kratek. */
const MAX = 200;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const clamp = (v: number, size: number) => Math.min(Math.max(0, v), MAX - size);
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const ADD_TABLES: [Shape, number, string, ReactNode][] = [
  ['round', 2, 'Okrągły', <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="6" /><circle cx="3.5" cy="12" r="1.5" /><circle cx="20.5" cy="12" r="1.5" /></svg>],
  ['square', 4, 'Kwadratowy', <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="6" y="6" width="12" height="12" rx="2" /><circle cx="12" cy="2.5" r="1.5" /><circle cx="12" cy="21.5" r="1.5" /><circle cx="2.5" cy="12" r="1.5" /><circle cx="21.5" cy="12" r="1.5" /></svg>],
  ['rect', 6, 'Długi', <svg aria-hidden="true" width="28" height="22" viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="8" width="24" height="8" rx="2" /><circle cx="8" cy="3.5" r="1.5" /><circle cx="15" cy="3.5" r="1.5" /><circle cx="22" cy="3.5" r="1.5" /><circle cx="8" cy="20.5" r="1.5" /><circle cx="15" cy="20.5" r="1.5" /><circle cx="22" cy="20.5" r="1.5" /></svg>],
];
const SHAPES: [Shape, string][] = [['round', 'Okrągły'], ['square', 'Kwadratowy'], ['rect', 'Długi']];
/** Nowy element sali: napis, szerokość i wysokość w kratkach, przerywana ramka. */
const ADD_DECOR: [string, number, number, boolean][] = [
  ['Bar', 2.5, 5, false], ['Wejście', 3, 1, true], ['Okna', 8, 0.5, false], ['Kuchnia', 4, 3, false], ['Toalety', 2.5, 2, false], ['Schody', 3, 2.5, true],
];
const chipCls = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-spoot-input px-3 font-display text-[13px] font-bold';
const fieldCls = 'h-11 rounded-xl border border-spoot-ink/25 bg-spoot-surface px-3 font-body text-base font-semibold normal-case tracking-normal text-spoot-ink focus:border-spoot-ink focus:outline-none';
const squareCls = 'flex h-11 w-11 items-center justify-center rounded-xl bg-spoot-card font-display text-xl font-extrabold disabled:opacity-40';
const selCls = 'outline outline-[3px] outline-offset-4 outline-spoot-orange';

function Toggle({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex min-h-12 items-center gap-3 pr-1 text-left">
      <span className="flex grow flex-col">
        <span className="font-display text-[15px] font-bold">{title}</span>
        {sub && <span className="text-[13px] text-spoot-ink2">{sub}</span>}
      </span>
      <span aria-hidden="true" className={`flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] ${on ? 'justify-end bg-spoot-green' : 'justify-start bg-spoot-chip'}`}>
        <span className="h-5 w-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

export default function ReservationPlanPage() {
  const { supabase, venue, loading } = useOwnerVenue();
  const placeId = venue?.place_id;
  const pathname = usePathname();
  const back = pathname.replace(/\/plan$/, '');
  const [orig, setOrig] = useState<{ rooms: DRoom[]; tables: DTable[] } | null>(null);
  const [rooms, setRooms] = useState<DRoom[]>([]);
  const [tables, setTables] = useState<DTable[]>([]);
  const [roomId, setRoomId] = useState('');
  const [sel, setSel] = useState<Sel | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);

  const load = useCallback(async () => {
    if (!placeId) return;
    const [rs, ts] = await Promise.all([
      supabase.from('reservation_rooms').select('id, name, active, decor').eq('place_id', placeId).order('position'),
      supabase.from('reservation_tables').select('id, room_id, name, seats, online, shape, pos_x, pos_y, rot, position').eq('place_id', placeId).eq('archived', false).order('position'),
    ]);
    if (rs.error || ts.error) {
      setError('Nie udało się wczytać sal. Odśwież stronę.');
      return;
    }
    const data = { rooms: (rs.data ?? []).map((r: DRoom) => ({ ...r, decor: r.decor ?? [] })), tables: (ts.data ?? []) as DTable[] };
    setOrig(data);
    setRooms(data.rooms);
    setTables(data.tables);
    setRoomId((id) => id || data.rooms[0]?.id || '');
  }, [supabase, placeId]);

  useEffect(() => { load(); }, [load]);

  const was = new Map(orig?.tables.map((t) => [t.id, t] as const));
  const tableChanged = (t: DTable) => { const o = was.get(t.id); return !o || KEYS.some((k) => o[k] !== t[k]); };
  const decorChanged = (r: DRoom) => JSON.stringify(r.decor) !== JSON.stringify(orig?.rooms.find((o) => o.id === r.id)?.decor);
  const dirty = !!orig && (tables.some(tableChanged) || rooms.some(decorChanged));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const room = rooms.find((r) => r.id === roomId);
  const here = tables.filter((t) => t.room_id === roomId);
  const placed = here.filter((t) => t.pos_x != null && t.pos_y != null);
  const unplaced = here.filter((t) => t.pos_x == null || t.pos_y == null);
  const rectOf = (t: DTable): Rect => ({ x: t.pos_x ?? 0, y: t.pos_y ?? 0, ...tableSize(t.shape, t.seats, t.rot) });
  const taken = [...placed.map(rectOf), ...(room?.decor ?? [])];
  const size = planSize(taken, 2, MIN_W, MIN_H);
  const selT = sel?.kind === 't' ? placed.find((t) => t.id === sel.id) : undefined;
  const selD = sel?.kind === 'd' ? room?.decor[sel.i] : undefined;

  const patchT = (id: string, p: Partial<DTable>) => setTables((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const patchD = (i: number, p: Partial<Decor>) =>
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, decor: r.decor.map((d, k) => (k === i ? { ...d, ...p } : d)) } : r)));

  function moveTo(s: Sel, x: number, y: number, w: number, h: number) {
    const p = { x: clamp(x, w), y: clamp(y, h) };
    if (s.kind === 't') patchT(s.id, { pos_x: p.x, pos_y: p.y });
    else patchD(s.i, p);
  }
  function nudge(dx: number, dy: number) {
    const r = selT ? rectOf(selT) : selD;
    if (sel && r) moveTo(sel, snap(r.x + dx), snap(r.y + dy), r.w, r.h);
  }
  const resize = (i: number, w: number, h: number) => patchD(i, { w: Math.max(SNAP, snap(w)), h: Math.max(SNAP, snap(h)) });

  // Przeciąganie myszą i palcem: przechwycony wskaźnik, ruch liczony od miejsca chwycenia, skok co SNAP.
  function down(e: PointerEvent<HTMLElement>, s: Sel, r: Rect, isResize = false) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!isResize) e.currentTarget.focus({ preventScroll: true }); // Safari nie daje fokusu po kliknięciu, a strzałki go potrzebują
    drag.current = { sel: s, px: e.clientX, py: e.clientY, r, resize: isResize, moved: false };
    setSel(s);
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 4) return; // samo kliknięcie nie przesuwa
    d.moved = true;
    const dx = (e.clientX - d.px) / CELL, dy = (e.clientY - d.py) / CELL;
    if (d.resize && d.sel.kind === 'd') resize(d.sel.i, d.r.w + dx, d.r.h + dy);
    else moveTo(d.sel, snap(d.r.x + dx), snap(d.r.y + dy), d.r.w, d.r.h);
  }
  const up = () => { drag.current = null; };

  function onKey(e: KeyboardEvent) {
    if (saving) return;
    const a = ARROWS[e.key];
    if (!a || !sel) return;
    e.preventDefault();
    if (e.shiftKey && sel.kind === 'd' && selD) resize(sel.i, selD.w + a[0] * SNAP, selD.h + a[1] * SNAP);
    else nudge(a[0] * SNAP, a[1] * SNAP);
  }

  function putOnPlan(t: DTable) {
    const s = tableSize(t.shape, t.seats, t.rot);
    const p = firstFree(taken, s.w, s.h, size.w);
    patchT(t.id, { pos_x: p.x, pos_y: p.y });
    setSel({ kind: 't', id: t.id });
  }

  function addTable(shape: Shape, seats: number) {
    const s = tableSize(shape, seats);
    const p = firstFree(taken, s.w, s.h, size.w);
    const id = `${NEW}${++newSeq}`;
    const name = nextName(here.map((t) => t.name), tables.map((t) => t.name));
    setTables((ts) => [...ts, { id, room_id: roomId, name, seats, online: true, shape, rot: 0, pos_x: p.x, pos_y: p.y, position: 0 }]);
    setSel({ kind: 't', id });
  }

  function addDecor(label: string) {
    const preset = ADD_DECOR.find((d) => d[0] === label);
    if (!room || !preset) return;
    if (room.decor.length >= 30) {
      setError('Na jednej sali mieści się do 30 elementów.');
      return;
    }
    const [, w, h, dashed] = preset;
    const item: Decor = { label, ...firstFree(taken, w, h, size.w), w, h, ...(dashed ? { dashed } : null) };
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, decor: [...r.decor, item] } : r)));
    setSel({ kind: 'd', i: room.decor.length });
  }

  function removeDecor(i: number) {
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, decor: r.decor.filter((_, k) => k !== i) } : r)));
    setSel(null);
  }

  async function removeTable(t: DTable) {
    setError(null);
    if (!t.id.startsWith(NEW)) {
      if (!window.confirm(`Usunąć stolik ${t.name}? Historia jego rezerwacji zostaje.`)) return;
      const { data, error: e } = await supabase.rpc('reservations_archive_table', { p_table: t.id });
      if (e || data !== 'ok') {
        setError(data === 'busy'
          ? `Stolik ${t.name} ma przyszłe rezerwacje. Najpierw przenieś je na inny stolik albo odwołaj w grafiku.`
          : 'Nie udało się usunąć stolika. Spróbuj jeszcze raz.');
        return;
      }
      setOrig((o) => o && { ...o, tables: o.tables.filter((x) => x.id !== t.id) });
    }
    setTables((ts) => ts.filter((x) => x.id !== t.id));
    setSel(null);
  }

  function reset() {
    if (!orig) return;
    setRooms(orig.rooms);
    setTables(orig.tables);
    setSel(null);
    setError(null);
  }

  function validate(): string | null {
    for (const t of tables) {
      const n = t.name.trim();
      if (!n || n.length > 12) return `Sala ${rooms.find((r) => r.id === t.room_id)?.name ?? ''}: nazwa stolika od 1 do 12 znaków, np. S1.`;
    }
    const names = tables.map((t) => t.name.trim().toLowerCase());
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) return `Nazwa ${dup.toUpperCase()} się powtarza. Każdy stolik musi mieć inną nazwę.`;
    if (rooms.some((r) => r.decor.some((d) => !d.label.trim()))) return 'Każdy element sali potrzebuje napisu, np. Bar.';
    return null;
  }

  async function save() {
    if (!orig || !placeId) return;
    const problem = validate();
    setError(problem);
    setSaved(false);
    if (problem) return;
    setSaving(true);
    const nextRooms = rooms.map((r) => ({ ...r, decor: r.decor.map((d) => ({ ...d, label: d.label.trim() })) }));
    const nextTables = tables.map((t) => ({ ...t, name: t.name.trim() }));
    // Co już jest w bazie — także po błędzie w połowie, żeby ponowny zapis nie zdublował nowych stolików.
    let doneRooms = orig.rooms;
    const doneTables = new Map(orig.tables.map((t) => [t.id, t] as const));
    const ids = new Map<string, string>();
    const pos = new Map<string, number>(); // nowe stoliki na koniec sali
    for (const t of orig.tables) pos.set(t.room_id, Math.max(pos.get(t.room_id) ?? 0, t.position + 1));
    let ok = true;
    try {
      for (const r of nextRooms) {
        if (!decorChanged(r)) continue;
        const { error: e } = await supabase.from('reservation_rooms').update({ decor: r.decor }).eq('id', r.id);
        if (e) throw e;
        doneRooms = doneRooms.map((o) => (o.id === r.id ? r : o));
      }
      for (const t of nextTables) {
        if (!tableChanged(t)) continue;
        const row = { name: t.name, seats: t.seats, online: t.online, shape: t.shape, rot: t.rot, pos_x: t.pos_x, pos_y: t.pos_y };
        if (t.id.startsWith(NEW)) {
          t.position = pos.get(t.room_id) ?? 0;
          pos.set(t.room_id, t.position + 1);
          const { data, error: e } = await supabase.from('reservation_tables')
            .insert({ ...row, room_id: t.room_id, place_id: placeId, position: t.position }).select('id').single();
          if (e) throw e;
          ids.set(t.id, data.id);
          t.id = data.id;
        } else {
          // Tylko zmienione kolumny: nie nadpisuj nazwy czy miejsc zmienionych w międzyczasie w „Sale i zasady”.
          const base = doneTables.get(t.id);
          const patch = Object.fromEntries(KEYS.filter((k) => !base || base[k] !== t[k]).map((k) => [k, t[k]]));
          const { error: e } = await supabase.from('reservation_tables').update(patch).eq('id', t.id);
          if (e) throw e;
        }
        doneTables.set(t.id, t);
      }
    } catch {
      ok = false;
    }
    setRooms(nextRooms);
    setTables(nextTables);
    setOrig({ rooms: doneRooms, tables: [...doneTables.values()] });
    setSel((s) => (s?.kind === 't' && ids.has(s.id) ? { kind: 't', id: ids.get(s.id)! } : s));
    setSaving(false);
    if (!ok) {
      setError('Nie udało się zapisać wszystkiego. Sprawdź połączenie i kliknij „Zapisz układ” jeszcze raz.');
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  // W trakcie zapisu plan stoi: zmiana zrobiona teraz zginęłaby po nadpisaniu stanu wynikiem zapisu.
  const lock = saving ? ' pointer-events-none opacity-60' : '';

  // Linki na tej stronie pytają przed wyjściem bez zapisu (beforeunload łapie tylko przeładowanie i zamknięcie karty).
  const leave = (e: MouseEvent) => {
    if (dirty && !window.confirm('Układ sali nie jest zapisany. Wyjść bez zapisu?')) e.preventDefault();
  };

  if (loading) return <Loading />;
  if (!placeId) return null;
  if (!orig) return error ? <div role="alert" className="rounded-2xl border-[1.5px] border-spoot-danger p-4 text-spoot-danger">{error}</div> : <Loading />;

  const arrow = (label: string, dx: number, dy: number, d: string) => (
    <button type="button" aria-label={label} onClick={() => nudge(dx * SNAP, dy * SNAP)} className="flex items-center justify-center rounded-[10px] bg-spoot-card">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </button>
  );

  return (
    <>
      <header className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-1">
          <Link href={back} onClick={leave} className="inline-flex min-h-11 items-center gap-1 self-start font-display text-[13px] font-bold">
            <span className="rotate-180"><NavIcon>{NAV_ICONS.chevron}</NavIcon></span>
            Rezerwacje
          </Link>
          <h1 className="font-display text-[32px] font-bold leading-10">Ułóż salę</h1>
          <p className="text-spoot-ink2">Postaw stoliki tak, jak stoją naprawdę. Jedna kratka to mniej więcej pół metra.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="font-display text-[13px] font-bold">{saved ? 'Zapisano' : ''}</span>
          <button type="button" onClick={reset} disabled={!dirty || saving}
            className="h-11 rounded-2xl bg-spoot-card px-4 font-display text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-50">
            Cofnij zmiany
          </button>
          <Btn onClick={save} disabled={!dirty || saving}>{saving ? 'Zapisuję…' : 'Zapisz układ'}</Btn>
        </div>
      </header>

      <p className="rounded-2xl bg-spoot-tint px-4 py-3 text-sm md:hidden">
        Wygodniej ułożysz salę na komputerze. Tu przeciągaj stoliki palcem, a plan przewijaj w bok.
      </p>

      {error && <div role="alert" className="rounded-2xl border-[1.5px] border-spoot-danger p-4 text-spoot-danger">{error}</div>}

      <div className={`flex flex-wrap gap-2${lock}`}>
        <div role="tablist" aria-label="Sale" className="flex flex-wrap gap-2">
          {rooms.map((r) => (
            <button key={r.id} type="button" role="tab" aria-selected={r.id === roomId} onClick={() => { setRoomId(r.id); setSel(null); }}
              className={`min-h-11 rounded-xl px-3.5 font-display text-sm font-bold ${r.id === roomId ? 'bg-spoot-ink text-white' : 'bg-spoot-card'}`}>
              {r.name}{!r.active && <span className="font-semibold opacity-80"> · nieczynna</span>}
            </button>
          ))}
        </div>
        <Link href={`${back}/settings`} onClick={leave}
          className="inline-flex min-h-11 items-center rounded-xl border-[1.5px] border-dashed border-spoot-ink/45 px-3.5 font-display text-sm font-bold">
          + Nowa sala
        </Link>
      </div>

      {!room ? (
        <p className="rounded-2xl bg-spoot-card p-5">
          Najpierw dodaj salę i stoliki w <Link href={`${back}/settings`} className="font-bold underline underline-offset-4">Sale i zasady</Link>.
        </p>
      ) : (
        <>
          <section aria-label="Dodaj na plan" className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-spoot-card px-4 py-3${lock}`}>
            <span className="font-display text-[11px] font-bold tracking-[1.2px]">DODAJ</span>
            {ADD_TABLES.map(([shape, seats, label, icon]) => (
              <button key={shape} type="button" onClick={() => addTable(shape, seats)} className={chipCls}>{icon}{label} · {seats}</button>
            ))}
            <label className={chipCls}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="6" width="18" height="12" rx="2" strokeDasharray="3 2.5" /><path d="M8 12h8" /></svg>
              <select aria-label="Dodaj element sali" value="" onChange={(e) => addDecor(e.target.value)} className="h-11 cursor-pointer appearance-none bg-transparent pr-1">
                <option value="" disabled>Bar, wejście, okno</option>
                {ADD_DECOR.map(([l]) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            {unplaced.length > 0 && (
              <>
                <span className="flex-[1_1_24px]" />
                <span className="text-[13px] text-spoot-ink2">Bez miejsca na planie:</span>
                {unplaced.map((t) => (
                  <button key={t.id} type="button" onClick={() => putOnPlan(t)}
                    className="min-h-11 rounded-xl border-[1.5px] border-dashed border-spoot-ink bg-spoot-input px-3 font-display text-[13px] font-bold">
                    {t.name} · {seatsPl(t.seats)}
                  </button>
                ))}
              </>
            )}
          </section>

          <div className={`flex flex-wrap items-start gap-5${lock}`}>
            <section aria-label="Plan sali do ułożenia" className="flex min-w-0 flex-[1_1_608px] flex-col gap-2.5 rounded-2xl bg-spoot-card p-[18px]">
              {/* Zapas wokół planu, żeby krzesła stolika przy krawędzi nie były ucięte przez przewijanie. */}
              <div className="-mx-[18px] -mt-[18px] overflow-x-auto overflow-y-hidden p-[18px]">
                <div onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={onKey}
                  onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null); }}
                  className="relative select-none rounded-xl bg-spoot-input shadow-[inset_0_0_0_2px_rgba(3,39,26,0.35)]"
                  style={{
                    width: size.w * CELL, height: size.h * CELL,
                    backgroundImage: 'radial-gradient(circle, rgba(3,39,26,0.22) 1.2px, transparent 1.6px)',
                    backgroundSize: `${CELL / 2}px ${CELL / 2}px`, backgroundPosition: `${CELL / 4}px ${CELL / 4}px`,
                  }}>
                  {room.decor.map((d, i) => {
                    const s: Sel = { kind: 'd', i };
                    const on = sel?.kind === 'd' && sel.i === i;
                    return (
                      <button key={i} type="button" aria-pressed={on} onPointerDown={(e) => down(e, s, d)} onFocus={() => setSel(s)} onClick={() => setSel(s)}
                        className={`absolute flex cursor-move touch-none items-center justify-center overflow-hidden rounded-lg font-display text-xs font-bold text-spoot-ink2 ${d.dashed ? 'border-[1.5px] border-dashed border-spoot-ink/45' : 'bg-spoot-card'} ${on ? selCls : ''}`}
                        style={{ left: d.x * CELL, top: d.y * CELL, width: d.w * CELL, height: d.h * CELL }}>
                        {d.label || <span className="sr-only">Element sali bez napisu</span>}
                      </button>
                    );
                  })}
                  {placed.flatMap((t) => chairs(t.shape, t.seats, t.rot).map((c, k) => (
                    <span key={`${t.id}-${k}`} aria-hidden="true" className="pointer-events-none absolute h-3.5 w-3.5 rounded-full bg-spoot-chip"
                      style={{ left: ((t.pos_x ?? 0) + c.x) * CELL - 7, top: ((t.pos_y ?? 0) + c.y) * CELL - 7 }} />
                  )))}
                  {placed.map((t) => {
                    const r = rectOf(t);
                    const s: Sel = { kind: 't', id: t.id };
                    const on = sel?.kind === 't' && sel.id === t.id;
                    return (
                      <button key={t.id} type="button" aria-pressed={on} aria-label={`${t.name}, ${seatsPl(t.seats)}`}
                        onPointerDown={(e) => down(e, s, r)} onFocus={() => setSel(s)} onClick={() => setSel(s)}
                        className={`absolute flex cursor-move touch-none flex-col items-center justify-center border-2 border-solid border-spoot-green text-spoot-ink ${t.shape === 'round' ? 'rounded-full' : 'rounded-xl'} ${on ? `bg-spoot-tint ${selCls}` : 'bg-spoot-input'}`}
                        style={{ left: r.x * CELL, top: r.y * CELL, width: r.w * CELL, height: r.h * CELL }}>
                        <span className="font-display text-[15px] font-extrabold leading-[18px]">{t.name}</span>
                        <span className="text-xs font-semibold leading-[15px]">{t.seats} os.</span>
                      </button>
                    );
                  })}
                  {sel?.kind === 'd' && selD && (
                    <span aria-hidden="true" onPointerDown={(e) => down(e, sel, selD, true)}
                      className="absolute h-5 w-5 cursor-nwse-resize touch-none rounded-full border-2 border-solid border-white bg-spoot-ink before:absolute before:-inset-3"
                      style={{ left: (selD.x + selD.w) * CELL - 10, top: (selD.y + selD.h) * CELL - 10 }} />
                  )}
                </div>
              </div>
              <span className="text-[13px] leading-[18px] text-spoot-ink2">Przeciągnij stolik myszką albo palcem. Napisy (bar, wejście, okna) rozciągasz za róg.</span>
            </section>

            <section aria-label={selT ? 'Wybrany stolik' : selD ? 'Wybrany element sali' : 'Wybrane na planie'}
              className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 rounded-2xl border border-spoot-line bg-spoot-input p-5">
              {selT ? (
                <>
                  <span className="font-display text-[22px] font-extrabold leading-7">Stolik {selT.name}</span>
                  <label className={labelCls}>
                    Nazwa
                    <input type="text" maxLength={12} value={selT.name} onChange={(e) => patchT(selT.id, { name: e.target.value })} className={fieldCls} />
                  </label>
                  <div className="flex flex-col gap-1.5">
                    <span className={labelCls}>Miejsca</span>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="Mniej miejsc" disabled={selT.seats <= 1} onClick={() => patchT(selT.id, { seats: selT.seats - 1 })} className={squareCls}>−</button>
                      <span aria-live="polite" className="min-w-[40px] text-center font-display text-xl font-extrabold">{selT.seats}</span>
                      <button type="button" aria-label="Więcej miejsc" disabled={selT.seats >= 30} onClick={() => patchT(selT.id, { seats: selT.seats + 1 })} className={squareCls}>+</button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className={labelCls}>Kształt</span>
                    <div role="group" aria-label="Kształt" className="grid grid-cols-3 gap-1 rounded-[14px] bg-spoot-card p-1">
                      {SHAPES.map(([sh, label]) => (
                        <button key={sh} type="button" aria-pressed={selT.shape === sh} onClick={() => patchT(selT.id, { shape: sh, rot: 0 })}
                          className={`min-h-11 rounded-[10px] font-display text-[13px] font-bold ${selT.shape === sh ? 'bg-spoot-ink text-white' : ''}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className={labelCls}>Przesuń o kratkę</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="grid grid-cols-[repeat(3,44px)] grid-rows-[repeat(2,44px)] gap-1">
                        <span />
                        {arrow('W górę', 0, -1, 'M5 15l7-7 7 7')}
                        <span />
                        {arrow('W lewo', -1, 0, 'M15 5l-7 7 7 7')}
                        {arrow('W dół', 0, 1, 'M5 9l7 7 7-7')}
                        {arrow('W prawo', 1, 0, 'M9 5l7 7-7 7')}
                      </div>
                      {selT.shape === 'rect' && (
                        <button type="button" onClick={() => patchT(selT.id, { rot: selT.rot ? 0 : 1 })}
                          className="inline-flex h-11 items-center gap-2 rounded-xl border-[1.5px] border-solid border-spoot-ink px-3.5 font-display text-sm font-bold">
                          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4.5h-4.5" /></svg>
                          Obróć
                        </button>
                      )}
                    </div>
                  </div>
                  <Toggle on={selT.online} onClick={() => patchT(selT.id, { online: !selT.online })}
                    title="Rezerwacje online" sub="Wyłącz, jeśli stolik jest tylko dla gości z ulicy." />
                  <button type="button" onClick={() => removeTable(selT)}
                    className="h-11 self-start rounded-xl border-[1.5px] border-solid border-spoot-danger px-4 font-display text-sm font-bold text-spoot-danger">
                    Usuń stolik
                  </button>
                </>
              ) : sel?.kind === 'd' && selD ? (
                <>
                  <span className="font-display text-[22px] font-extrabold leading-7">{selD.label || 'Element sali'}</span>
                  <label className={labelCls}>
                    Napis
                    <input type="text" maxLength={20} value={selD.label} onChange={(e) => patchD(sel.i, { label: e.target.value })} className={fieldCls} />
                  </label>
                  <Toggle on={!!selD.dashed} onClick={() => patchD(sel.i, { dashed: !selD.dashed || undefined })} title="Przerywana ramka" />
                  <span className="text-[13px] leading-[18px] text-spoot-ink2">Przeciągnij, żeby przesunąć. Rozciągasz za róg albo strzałkami z Shift.</span>
                  <button type="button" onClick={() => removeDecor(sel.i)}
                    className="h-11 self-start rounded-xl border-[1.5px] border-solid border-spoot-danger px-4 font-display text-sm font-bold text-spoot-danger">
                    Usuń
                  </button>
                </>
              ) : (
                <p className="text-[15px] text-spoot-ink2">Kliknij stolik albo napis na planie, żeby go zmienić. Strzałki przesuwają wybrany o pół kratki.</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
