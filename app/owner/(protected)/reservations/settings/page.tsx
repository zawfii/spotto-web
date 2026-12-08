'use client';

// Sale, stoliki i zasady rezerwacji. „Zapisz zmiany” zapisuje po kolei ustawienia, sale i stoliki (nowe dostają id z bazy).
// Usunięcie stolika (archiwum przez RPC, historia zostaje) i pustej sali działa od razu.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOwnerVenue } from '@/lib/owner-client';
import { Btn, Loading, NavIcon, NAV_ICONS, checkCls } from '@/components/owner/ui';
import MenuQr from '@/components/owner/MenuQr';
import { DEFAULT_RULES, bookingPath, type ReservationSettings } from '@/lib/reservations';
import { durLabel, peopleGen } from '@/components/owner/reservations/day';
import { defaultShape } from '@/components/owner/reservations/floor';

type DraftTable = { id: string; name: string; seats: number; online: boolean };
type DraftRoom = { id: string; name: string; active: boolean; tables: DraftTable[] };
type Rules = Omit<ReservationSettings, 'place_id' | 'enabled'>;

const DEFAULTS: Rules = { auto_confirm: true, slot_min: 15, last_before_close_min: 60, min_lead_min: 60, max_days_ahead: 60, durations: DEFAULT_RULES };
const VISIT_STEPS = [60, 90, 120, 150, 180, 210, 240, 270, 300];
const RULE_SELECTS: { key: 'slot_min' | 'last_before_close_min' | 'min_lead_min' | 'max_days_ahead'; label: string; options: number[]; text: (n: number) => string }[] = [
  { key: 'slot_min', label: 'Godziny do wyboru', options: [15, 30, 60], text: (n) => `co ${durLabel(n)}` },
  { key: 'last_before_close_min', label: 'Ostatnia rezerwacja', options: [0, 30, 60, 90, 120], text: (n) => (n ? `${durLabel(n)} przed zamknięciem` : 'Do samego zamknięcia') },
  { key: 'min_lead_min', label: 'Najpóźniej rezerwacja na', options: [0, 30, 60, 120, 180, 1440], text: (n) => (n ? `${durLabel(n)} przed wizytą` : 'Tuż przed wizytą') },
  { key: 'max_days_ahead', label: 'Najdalej naprzód', options: [14, 30, 60, 90, 180], text: (n) => `${n} dni` },
];
const BOOKING_QR = {
  title: 'Kod QR do rezerwacji',
  text: 'Wydrukuj i powieś przy wejściu albo przy kasie. Gość skanuje kod i rezerwuje stolik bez dzwonienia.',
  print: 'Zeskanuj i zarezerwuj stolik',
  file: 'spoot-rezerwacje-qr.png',
};
const NEW = 'new-';
let newSeq = 0;
const newId = () => `${NEW}${++newSeq}`;
const sortRules = (list: Rules['durations']) => {
  const out = [...list].sort((a, b) => a.from - b.from);
  out[0] = { ...out[0], from: 1 }; // pierwszy próg zawsze od 1 osoby
  return out;
};
const smallCls = 'h-11 rounded-xl border border-spoot-line bg-spoot-input px-3 text-[15px] text-spoot-ink focus:border-spoot-ink focus:outline-none';

export default function ReservationSettingsPage() {
  const { supabase, venue, loading } = useOwnerVenue();
  const placeId = venue?.place_id;
  const pathname = usePathname();
  const back = pathname.replace(/\/settings$/, '');
  const base = back.replace(/\/reservations$/, '');
  const [rules, setRules] = useState<Rules | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [rooms, setRooms] = useState<DraftRoom[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const load = useCallback(async () => {
    if (!placeId) return;
    const [s, rs, ts, p] = await Promise.all([
      supabase.from('reservation_settings').select('enabled, auto_confirm, slot_min, last_before_close_min, min_lead_min, max_days_ahead, durations').eq('place_id', placeId).maybeSingle(),
      supabase.from('reservation_rooms').select('id, name, active').eq('place_id', placeId).order('position'),
      supabase.from('reservation_tables').select('id, room_id, name, seats, online').eq('place_id', placeId).eq('archived', false).order('position'),
      supabase.from('places').select('slug').eq('id', placeId).maybeSingle(),
    ]);
    // Bez wczytanych ustawień nie pokazujemy formularza — zapis domyślnych nadpisałby prawdziwe.
    if (s.error || rs.error || ts.error) {
      setError('Nie udało się wczytać ustawień. Odśwież stronę.');
      return;
    }
    if (s.data) {
      const { enabled: on, ...stored } = s.data;
      setEnabled(!!on);
      setRules({ ...stored, durations: sortRules(stored.durations?.length ? stored.durations : DEFAULT_RULES) });
    } else setRules(DEFAULTS);
    const tables = (ts.data ?? []) as (DraftTable & { room_id: string })[];
    const list: DraftRoom[] = (rs.data ?? []).map((r: Omit<DraftRoom, 'tables'>) => ({
      ...r,
      tables: tables.filter((t) => t.room_id === r.id).map(({ id, name, seats, online }) => ({ id, name, seats, online })),
    }));
    // Pierwsza wizyta: jedna sala na start, właściciel tylko dodaje stoliki.
    setRooms(list.length ? list : [{ id: newId(), name: 'Sala główna', active: true, tables: [] }]);
    setSlug(p.data?.slug ?? null);
  }, [supabase, placeId]);

  useEffect(() => { load(); }, [load]);

  const patchRoom = (id: string, patch: Partial<DraftRoom>) => setRooms((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const patchTable = (roomId: string, id: string, patch: Partial<DraftTable>) =>
    setRooms((rs) => rs.map((r) => (r.id === roomId ? { ...r, tables: r.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) } : r)));

  // Podpowiedź nazwy z pierwszej litery sali: S1, S2… w „Sala główna”, A1… w „Antresola”.
  function addTable(room: DraftRoom) {
    const prefix = (room.name.trim()[0] ?? 'S').toUpperCase();
    const taken = new Set(rooms.flatMap((r) => r.tables.map((t) => t.name.trim().toUpperCase())));
    let n = room.tables.length + 1;
    while (taken.has(`${prefix}${n}`)) n++;
    patchRoom(room.id, { tables: [...room.tables, { id: newId(), name: `${prefix}${n}`, seats: 4, online: true }] });
  }

  async function removeTable(room: DraftRoom, t: DraftTable) {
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
    }
    setRooms((rs) => rs.map((r) => (r.id === room.id ? { ...r, tables: r.tables.filter((x) => x.id !== t.id) } : r)));
  }

  async function removeRoom(room: DraftRoom) {
    setError(null);
    if (room.tables.length) {
      setError(`Sala ${room.name} ma stoliki. Najpierw je usuń albo oznacz salę jako nieczynną.`);
      return;
    }
    if (!room.id.startsWith(NEW)) {
      if (!window.confirm(`Usunąć salę ${room.name}?`)) return;
      const { error: e } = await supabase.from('reservation_rooms').delete().eq('id', room.id);
      if (e) {
        setError('Tej sali nie da się usunąć, bo ma historię rezerwacji. Oznacz ją jako nieczynną.');
        return;
      }
    }
    setRooms((rs) => rs.filter((r) => r.id !== room.id));
  }

  function validate(r: Rules): string | null {
    for (const room of rooms) {
      if (!room.name.trim() || room.name.trim().length > 40) return 'Nazwa sali: od 1 do 40 znaków.';
      for (const t of room.tables) {
        if (!t.name.trim() || t.name.trim().length > 12) return `Sala ${room.name}: nazwa stolika od 1 do 12 znaków, np. S1.`;
        if (!Number.isInteger(t.seats) || t.seats < 1 || t.seats > 30) return `Stolik ${t.name}: od 1 do 30 miejsc.`;
      }
    }
    const names = rooms.flatMap((room) => room.tables.map((t) => t.name.trim().toLowerCase()));
    if (new Set(names).size !== names.length) return 'Każdy stolik musi mieć inną nazwę.';
    const froms = r.durations.slice(1).map((d) => d.from);
    if (froms.some((f) => !Number.isInteger(f) || f < 2 || f > 50)) return 'Próg długości wizyty: od 2 do 50 osób.';
    if (new Set(froms).size !== froms.length) return 'Progi długości wizyty nie mogą się powtarzać.';
    return null;
  }

  // Wstawia nowy wiersz (zwraca id z bazy) albo poprawia istniejący.
  async function write(table: 'reservation_rooms' | 'reservation_tables', id: string, row: Record<string, unknown>): Promise<string> {
    if (id.startsWith(NEW)) {
      const { data, error: e } = await supabase.from(table).insert({ ...row, place_id: placeId }).select('id').single();
      if (e) throw e;
      return data.id;
    }
    const { error: e } = await supabase.from(table).update(row).eq('id', id);
    if (e) throw e;
    return id;
  }

  async function save() {
    if (!rules || !placeId) return;
    const problem = validate(rules);
    setError(problem);
    setSaved(false);
    if (problem) return;
    setSaving(true);
    const nextRules = { ...rules, durations: sortRules(rules.durations) };
    const next = rooms.map((r) => ({ ...r, name: r.name.trim(), tables: r.tables.map((t) => ({ ...t, name: t.name.trim() })) }));
    let ok = true;
    try {
      const { error: e } = await supabase.from('reservation_settings').upsert({ place_id: placeId, ...nextRules }, { onConflict: 'place_id' });
      if (e) throw e;
      for (const [i, room] of next.entries()) {
        room.id = await write('reservation_rooms', room.id, { name: room.name, active: room.active, position: i });
        for (const [j, t] of room.tables.entries()) {
          // Nowy stolik dostaje kształt z liczby miejsc (potem zmienia się go w „Ułóż salę”).
          const shape = t.id.startsWith(NEW) ? { shape: defaultShape(t.seats) } : null;
          t.id = await write('reservation_tables', t.id, { room_id: room.id, name: t.name, seats: t.seats, online: t.online, position: j, ...shape });
        }
      }
    } catch {
      ok = false;
    }
    // Także po błędzie: zapisane już wiersze mają id z bazy, więc ponowny zapis ich nie zdubluje.
    setRooms(next);
    setRules(nextRules);
    setSaving(false);
    if (!ok) {
      setError('Nie udało się zapisać wszystkiego. Sprawdź połączenie i kliknij „Zapisz zmiany” jeszcze raz.');
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  if (loading) return <Loading />;
  if (!placeId) return null;
  if (!rules) return error ? <div role="alert" className="rounded-2xl border-[1.5px] border-spoot-danger p-4 text-spoot-danger">{error}</div> : <Loading />;

  const url = `https://spootme.pl${bookingPath({ id: placeId, slug })}`;
  const maxParty = Math.max(0, ...rooms.filter((r) => r.active).flatMap((r) => r.tables.filter((t) => t.online).map((t) => t.seats || 0)));

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <header className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <Link href={back} className="inline-flex min-h-11 items-center gap-1 self-start font-display text-[13px] font-bold">
            <span className="rotate-180"><NavIcon>{NAV_ICONS.chevron}</NavIcon></span>
            Rezerwacje
          </Link>
          <h1 className="font-display text-[32px] font-bold leading-10">Sale i zasady</h1>
          <p className="text-spoot-ink2">To, co tu ustawisz, decyduje o wolnych godzinach, które gość widzi online.</p>
        </div>
        <div className="flex items-center gap-3">
          <span role="status" className="font-display text-[13px] font-bold">{saved ? 'Zapisano' : ''}</span>
          <Btn onClick={save} disabled={saving}>{saving ? 'Zapisuję…' : 'Zapisz zmiany'}</Btn>
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl border-[1.5px] border-spoot-danger p-4 text-spoot-danger">{error}</div>}

      <section aria-label="Link do rezerwacji" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-spoot-green p-5 text-white">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-1">
          <span className="font-display text-[11px] font-bold tracking-[1.2px]">TWÓJ LINK DO REZERWACJI</span>
          <span className="break-all font-display text-xl font-extrabold leading-7">{url.replace('https://', '')}</span>
          <span className="text-[13px] leading-[18px]">
            Wklej go w wizytówce Google (pole „Rezerwacje”), na Instagramie i na swojej stronie.
            {!enabled && <> Zadziała, gdy włączysz „Rezerwacje online” na ekranie <Link href={back} className="font-bold underline underline-offset-4">Rezerwacje</Link>.</>}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} className="h-11 rounded-xl bg-white px-4 font-display text-sm font-bold text-spoot-ink">{copied ? 'Skopiowano' : 'Kopiuj link'}</button>
          <button type="button" aria-expanded={showQr} onClick={() => setShowQr(!showQr)} className="h-11 rounded-xl border-[1.5px] border-white px-4 font-display text-sm font-bold">Kod QR</button>
        </div>
      </section>
      {showQr && <MenuQr placeId={placeId} url={url} texts={BOOKING_QR} />}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[3_1_520px] flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">SALE I STOLIKI</h2>
            <Link href={`${back}/plan`} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-spoot-card px-3.5 font-display text-[13px] font-bold">
              <NavIcon><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M3.5 12h6M14 3.5v6M14 20.5v-5" /></NavIcon>
              Ułóż salę
            </Link>
          </div>
          {rooms.map((room) => (
            <section key={room.id} aria-label={`Sala ${room.name}`} className={`flex flex-col gap-2.5 rounded-2xl bg-spoot-card px-5 py-4 ${room.active ? '' : 'opacity-70'}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <input aria-label="Nazwa sali" maxLength={40} value={room.name} onChange={(e) => patchRoom(room.id, { name: e.target.value })}
                  className={`${smallCls} min-w-0 flex-[1_1_200px] font-display font-bold`} />
                <button type="button" role="switch" aria-checked={room.active} onClick={() => patchRoom(room.id, { active: !room.active })}
                  className="inline-flex min-h-11 items-center gap-2.5 rounded-[14px] pl-3 pr-1.5 font-display text-[13px] font-bold">
                  {room.active ? 'Czynna' : 'Nieczynna'}
                  <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full p-0.5 ${room.active ? 'justify-end bg-spoot-green' : 'justify-start bg-spoot-chip'}`}>
                    <span className="h-5 w-5 rounded-full bg-white" />
                  </span>
                </button>
                <Btn variant="ghost" onClick={() => removeRoom(room)}>Usuń salę</Btn>
              </div>
              <span className="text-[13px] leading-[18px] text-spoot-ink2">
                {room.active ? 'Gość może wybrać tę salę albo „Bez znaczenia”.' : 'Nieczynna. Goście jej nie widzą, a rezerwacje już przyjęte zostają.'}
              </span>
              {room.tables.length > 0 && (
                <div className="flex flex-col">
                  <div className="flex h-7 items-center gap-3 font-display text-[11px] font-bold tracking-[0.5px] text-spoot-ink2" aria-hidden="true">
                    <span className="w-[110px]">STOLIK</span><span className="w-24">MIEJSCA</span><span className="grow">REZERWACJE ONLINE</span>
                  </div>
                  {room.tables.map((t) => (
                    <div key={t.id} className="flex min-h-[52px] flex-wrap items-center gap-x-3 border-t border-spoot-ink/[0.12] py-1">
                      <input aria-label="Nazwa stolika" maxLength={12} value={t.name} onChange={(e) => patchTable(room.id, t.id, { name: e.target.value })}
                        className={`${smallCls} w-[110px] font-display font-bold`} />
                      <input type="number" aria-label={`Liczba miejsc, stolik ${t.name}`} min={1} max={30} value={t.seats || ''}
                        onChange={(e) => patchTable(room.id, t.id, { seats: Number(e.target.value) })} className={`${smallCls} w-24`} />
                      <label className="flex min-h-11 grow items-center gap-2 text-sm">
                        <input type="checkbox" checked={t.online} onChange={(e) => patchTable(room.id, t.id, { online: e.target.checked })} className={checkCls} />
                        <span className="sr-only">Rezerwacje online: </span>{t.online ? 'Tak' : 'Nie, tylko dla gości z ulicy'}
                      </label>
                      <button type="button" aria-label={`Usuń stolik ${t.name}`} onClick={() => removeTable(room, t)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-spoot-chip/70">
                        <NavIcon><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></NavIcon>
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => addTable(room)} className="inline-flex min-h-11 items-center gap-1.5 self-start px-1 font-display text-sm font-bold text-spoot-green">
                <NavIcon>{NAV_ICONS.plus}</NavIcon>Dodaj stolik
              </button>
            </section>
          ))}
          <button type="button" onClick={() => setRooms([...rooms, { id: newId(), name: '', active: true, tables: [] }])}
            className="h-[52px] rounded-2xl border-[1.5px] border-dashed border-spoot-ink/40 font-display text-[15px] font-bold">
            + Dodaj salę
          </button>
        </div>

        <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-4">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">DŁUGOŚĆ WIZYTY</h2>
          <section aria-label="Długość wizyty" className="flex flex-col gap-1 rounded-2xl bg-spoot-card px-5 py-4">
            {rules.durations.map((d, i) => (
              <div key={i} className={`flex min-h-[52px] items-center gap-3 ${i ? 'border-t border-spoot-line' : ''}`}>
                <span className="flex grow items-center gap-1.5 text-[15px]">
                  od {i === 0 ? <b>1</b> : (
                    <input type="number" aria-label="Próg liczby osób" min={2} max={50} value={d.from || ''}
                      onChange={(e) => setRules({ ...rules, durations: rules.durations.map((x, k) => (k === i ? { ...x, from: Number(e.target.value) } : x)) })}
                      className={`${smallCls} w-16 font-bold`} />
                  )} {d.from === 1 ? 'osoby' : 'osób'}
                </span>
                <select aria-label={`Czas wizyty od ${peopleGen(d.from)}`} value={d.min}
                  onChange={(e) => setRules({ ...rules, durations: rules.durations.map((x, k) => (k === i ? { ...x, min: Number(e.target.value) } : x)) })}
                  className={smallCls}>
                  {VISIT_STEPS.map((m) => <option key={m} value={m}>{durLabel(m)}</option>)}
                </select>
                {i > 0 && (
                  <button type="button" aria-label={`Usuń próg od ${peopleGen(d.from)}`} onClick={() => setRules({ ...rules, durations: rules.durations.filter((_, k) => k !== i) })}
                    className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-spoot-chip/70">
                    <NavIcon>{NAV_ICONS.close}</NavIcon>
                  </button>
                )}
              </div>
            ))}
            <button type="button"
              onClick={() => {
                const last = rules.durations[rules.durations.length - 1];
                const from = Math.min(50, Math.max(...rules.durations.map((x) => x.from)) + 2);
                setRules({ ...rules, durations: [...rules.durations, { from, min: Math.min(300, last.min + 60) }] });
              }}
              className="min-h-11 self-start px-1 font-display text-sm font-bold text-spoot-green">
              + Dodaj próg
            </button>
            <span className="text-[13px] leading-[18px] text-spoot-ink2">Wizyta kończy się najpóźniej o zamknięciu lokalu.</span>
          </section>

          <h2 className="mt-2 font-display text-[11px] font-bold tracking-[1.2px]">ZASADY</h2>
          <section aria-label="Zasady" className="flex flex-col gap-3.5 rounded-2xl bg-spoot-card px-5 py-4">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 font-display text-[15px] font-bold">Potwierdzanie rezerwacji online</legend>
              {[true, false].map((auto) => (
                <label key={String(auto)} className="flex min-h-11 items-center gap-2.5 text-[15px]">
                  <input type="radio" name="auto_confirm" checked={rules.auto_confirm === auto} onChange={() => setRules({ ...rules, auto_confirm: auto })} className={checkCls} />
                  {auto ? 'Od razu, sama' : 'Ręcznie, każdą przyjmuję w panelu'}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-col border-t border-spoot-line">
              {RULE_SELECTS.map(({ key, label, options, text }) => (
                <label key={key} className="flex min-h-14 items-center gap-3 border-b border-spoot-line text-[15px] leading-5">
                  <span className="grow">{label}</span>
                  <select value={rules[key]} onChange={(e) => setRules({ ...rules, [key]: Number(e.target.value) })} className={smallCls}>
                    {options.map((n) => <option key={n} value={n}>{text(n)}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <span className="text-[13px] leading-[18px] text-spoot-ink2">
              Godziny otwarcia bierzemy z <Link href={`${base}/settings`} className="font-bold underline underline-offset-4">Profilu lokalu</Link>.{' '}
              {maxParty
                ? `Online można zarezerwować najwyżej dla ${peopleGen(maxParty)}, bo tyle mieści największy stolik online w czynnej sali. Większe grupy dostaną przycisk „Zadzwoń”.`
                : 'Dodaj stolik z rezerwacjami online w czynnej sali, żeby goście mogli rezerwować.'}
            </span>
          </section>
        </div>
      </div>
    </>
  );
}
