'use client';

// Rezerwacja stolika: liczba osób → dzień → sala → godzina → dane gościa, w jednym przewijanym widoku.
// Wolne godziny i zapis liczy funkcja `reservations` (lib/reservations.ts); tu tylko pokazujemy.

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { callReservations, peoplePl, warsawDate, type SlotsResult } from '@/lib/reservations';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CARD = '#eae5de';
const INPUT = '#fffcf8';
const HAIR = 'rgba(3,39,26,0.15)';
const DANGER = '#b3261e';
const MANROPE = 'var(--font-manrope), sans-serif';
const DAY_CHIPS = 14;

const WD = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'];
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** „2026-12-12” → { wd: 'sob', day: 12, mon: 'gru' }. */
export function dayParts(date: string) {
  const d = utc(date);
  return { wd: WD[d.getUTCDay()], day: d.getUTCDate(), mon: MON[d.getUTCMonth()] };
}
export const addDays = (date: string, n: number) => new Date(utc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** „2026-12-12” → „Sobota, 12 grudnia”. */
function longDay(date: string) {
  const s = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(utc(date));
  return s[0].toUpperCase() + s.slice(1);
}
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** 120 → „2 godz.”, 90 → „1 godz. 30 min”. */
const spanPl = (min: number) => [min >= 60 && `${Math.floor(min / 60)} godz.`, min % 60 && `${min % 60} min`].filter(Boolean).join(' ');

type Props = {
  place: { id: string; name: string; district: string | null; phone: string | null };
  placePath: string;
  autoConfirm: boolean;
  maxDaysAhead: number;
  rooms: { id: string; name: string }[];
};

export function Booking({ place, placePath, autoConfirm, maxDaysAhead, rooms }: Props) {
  const router = useRouter();
  const [today] = useState(() => warsawDate(new Date()));
  const [party, setParty] = useState(2);
  const [bigText, setBigText] = useState('9');
  const [date, setDate] = useState(today);
  const [room, setRoom] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [slots, setSlots] = useState<SlotsResult | null>(null);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [maxParty, setMaxParty] = useState(0);
  const [reload, setReload] = useState(0);
  const [taken, setTaken] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string } | null>(null);
  const timesRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true; // odpowiedź dla poprzedniego dnia / liczby osób nie nadpisze nowszej
    setLoading(true);
    callReservations<SlotsResult>({ action: 'slots', place_id: place.id, date, party, room_id: room }).then((r) => {
      if (!live) return;
      setLoading(false);
      if (!r.ok) {
        setSlots(null);
        setSlotsError(r.data.code === 'disabled' ? 'Lokal wyłączył właśnie rezerwacje online.' : r.error);
        return;
      }
      const data = r.data;
      setSlots(data);
      setSlotsError(null);
      setMaxParty(data.max_party);
      // Wybrana godzina zostaje, jeśli nadal jest wolna (np. po zmianie liczby osób).
      setTime((t) => (data.times.some((x) => x.time === t && x.free) ? t : null));
    });
    return () => { live = false; };
  }, [place.id, date, party, room, reload]);

  const lastDay = addDays(today, maxDaysAhead);
  const days = Array.from({ length: Math.min(DAY_CHIPS, maxDaysAhead + 1) }, (_, i) => addDays(today, i));
  const otherDay = !days.includes(date);
  const selected = slots?.times.find((t) => t.time === time && t.free) ?? null;
  const roomName = rooms.find((r) => r.id === room)?.name;
  const tel = place.phone ? `tel:${place.phone.replace(/\s/g, '')}` : null;

  function pickDate(d: string) {
    setDate(d);
    setTaken(false);
  }

  async function book(e: FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    const r = await callReservations<{ token: string }>({
      action: 'book', place_id: place.id, date, time: selected.time, party, room_id: room,
      name: name.trim(), phone, note: note.trim() || undefined,
    });
    if (r.ok) {
      router.push(`/rezerwacja/${r.data.token}`); // busy zostaje: bez drugiego kliknięcia w trakcie przejścia
      return;
    }
    setBusy(false);
    if (r.data.code === 'taken') {
      setTime(null);
      setTaken(true);
      setReload((n) => n + 1);
      timesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (r.data.code === 'duplicate') {
      setError({ text: 'Masz już rezerwację w tym lokalu na ten dzień. Link do niej jest na stronie potwierdzenia; żeby coś zmienić, zadzwoń do lokalu.' });
    } else {
      setError({ text: r.error });
    }
  }

  let times: ReactNode;
  if (slotsError) times = <p role="alert" style={st.danger}>{slotsError}</p>;
  else if (!slots) times = <p role="status" style={st.p}>Sprawdzam wolne godziny…</p>;
  else if (slots.too_big) {
    times = (
      <div style={{ ...st.box, flexDirection: 'column', gap: 12, padding: 16 }}>
        <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15, lineHeight: '20px' }}>
          {party >= 9 ? 'Na 9 i więcej osób zarezerwuj telefonicznie' : `Na ${peoplePl(party)} zarezerwuj telefonicznie`}
        </span>
        <span style={st.p}>Dla większej grupy lokal połączy stoliki albo przygotuje salę.</span>
        {tel && <a href={tel} style={st.outline}><PhoneIcon />Zadzwoń do lokalu</a>}
      </div>
    );
  } else if (slots.closed) {
    times = <div style={st.box}><span style={{ fontSize: 13, lineHeight: '18px' }}>Tego dnia lokal nie przyjmuje rezerwacji online. Wybierz inny dzień.</span></div>;
  } else {
    const free = slots.times.some((t) => t.free);
    // Koniec wizyty bywa przycięty do zamknięcia lokalu — wtedy liczymy czas do `until`, nie pełną długość.
    const span = selected ? (minutes(selected.until) - minutes(selected.time) + 1440) % 1440 || slots.duration_min : slots.duration_min;
    times = (
      <>
        {taken && <p role="alert" style={st.danger}>Ktoś właśnie zajął tę godzinę. Wybierz inną.</p>}
        {slots.times.length > 0 && (
          <div aria-busy={loading} style={{ ...st.grid5, opacity: loading ? 0.5 : 1, pointerEvents: loading ? 'none' : undefined }}>
            {slots.times.map((t) => (
              <button
                key={t.time}
                type="button"
                disabled={!t.free}
                aria-pressed={t.time === time}
                aria-label={t.free ? undefined : `${t.time}, zajęte`}
                onClick={() => { setTime(t.time); setTaken(false); setError(null); }}
                style={{ ...chip(t.time === time), padding: 0, ...(t.free ? null : st.takenChip) }}
              >
                {t.time}
              </button>
            ))}
          </div>
        )}
        {free ? (
          <div style={st.box}>
            <ClockIcon />
            <span style={{ fontSize: 13, lineHeight: '18px' }}>
              {/* „2 godz.” kończy się kropką — bez drugiej. */}
              {`Stolik czeka na Was ${spanPl(span)}${selected ? `, do ${selected.until}` : ''}`.replace(/\.?$/, '.')}
            </span>
          </div>
        ) : (
          <div style={st.box}><span style={{ fontSize: 13, lineHeight: '18px' }}>Brak wolnych godzin tego dnia.</span></div>
        )}
      </>
    );
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto', paddingBottom: 'calc(40px + env(safe-area-inset-bottom))' }}>
      <header style={{ height: 56, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 4 }}>
        <Link href={placePath} aria-label="Wróć do strony lokalu" style={st.back}><BackIcon /></Link>
        <h1 style={{ margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 18, lineHeight: '24px' }}>Rezerwacja stolika</h1>
      </header>
      <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 22, lineHeight: '28px', letterSpacing: -0.3 }}>{place.name}</span>
        {place.district && <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{place.district}</span>}
      </div>

      <section aria-label="Liczba osób" style={st.section}>
        <h2 style={st.h2}>ILE OSÓB?</h2>
        <div style={st.grid5}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
            const on = n === 9 ? party >= 9 : party === n;
            return (
              <button key={n} type="button" aria-pressed={on} onClick={() => { setParty(n); setBigText('9'); }} style={chip(on)}>
                {n === 9 ? '9+' : n}
              </button>
            );
          })}
        </div>
        {party >= 9 && maxParty >= 9 && !slots?.too_big && (
          <label style={st.label}>
            DOKŁADNA LICZBA OSÓB (9–{maxParty})
            <input
              type="number" inputMode="numeric" min={9} max={maxParty} value={bigText}
              onChange={(e) => {
                setBigText(e.target.value);
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 9 && n <= maxParty) setParty(n);
              }}
              onBlur={() => setBigText(String(party))}
              style={{ ...st.input, width: 120 }}
            />
          </label>
        )}
      </section>

      <section aria-label="Dzień" style={{ ...st.section, margin: '20px 0 0' }}>
        <h2 style={{ ...st.h2, margin: '0 16px' }}>KIEDY?</h2>
        {/* Pasek przewijania pod kafelkami, nie na nich (Mac z „zawsze pokazuj paski” ucinał dół i dokładał pionowy pasek). */}
        <div style={{ padding: '0 16px 6px', display: 'flex', gap: 8, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'thin' }}>
          {days.map((d, i) => {
            const p = dayParts(d);
            return (
              <button key={d} type="button" aria-pressed={d === date} onClick={() => pickDate(d)} style={{ ...chip(d === date), ...st.dayChip }}>
                <DayText top={i === 0 ? 'Dziś' : i === 1 ? 'Jutro' : p.wd} bottom={i < 2 ? `${p.wd} ${p.day}` : `${p.day} ${p.mon}`} />
              </button>
            );
          })}
          {/* Przezroczysty <input type=date> na całym kafelku: dotknięcie otwiera systemowy kalendarz. */}
          {maxDaysAhead >= DAY_CHIPS && (
            <label style={{ ...chip(otherDay), ...st.dayChip, position: 'relative', minWidth: 96 }}>
              {otherDay
                ? <DayText top={dayParts(date).wd} bottom={`${dayParts(date).day} ${dayParts(date).mon}`} />
                : <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 14 }}>Inny dzień</span>}
              <input
                type="date" aria-label="Inny dzień" min={today} max={lastDay} value={otherDay ? date : ''}
                onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* starsze przeglądarki otwierają same */ } }}
                onChange={(e) => { const v = e.target.value; if (v && v >= today && v <= lastDay) pickDate(v); }}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, padding: 0, border: 0, boxSizing: 'border-box', opacity: 0, cursor: 'pointer', appearance: 'none' }}
              />
            </label>
          )}
        </div>
      </section>

      {rooms.length > 1 && (
        <section aria-label="Sala" style={st.section}>
          <h2 style={st.h2}>SALA</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[{ id: null, name: 'Bez znaczenia' }, ...rooms].map((r) => (
              <button key={r.id ?? 'any'} type="button" aria-pressed={room === r.id} onClick={() => setRoom(r.id)} style={{ ...chip(room === r.id), padding: '0 16px' }}>
                {r.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section ref={timesRef} aria-label="Godzina" style={{ ...st.section, scrollMarginTop: 16 }}>
        <h2 style={st.h2}>GODZINA</h2>
        {times}
      </section>

      {selected && (
        <form onSubmit={book} aria-label="Twoje dane" style={{ ...st.section, marginTop: 28, gap: 12 }}>
          <h2 style={st.h2}>TWOJE DANE</h2>
          <div style={{ ...st.box, padding: 16, gap: 12 }}>
            <CalendarIcon />
            <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 14, lineHeight: '20px' }}>
              <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16, lineHeight: '22px' }}>{place.name}</span>
              <span>{longDay(date)} · {selected.time}–{selected.until}</span>
              <span>{peoplePl(party)}{roomName ? ` · ${roomName}` : ''}</span>
            </div>
          </div>

          <label style={st.label}>
            IMIĘ I NAZWISKO
            <input type="text" required autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} style={st.input} />
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={st.label}>
              TELEFON
              <span style={{ display: 'flex', gap: 8 }}>
                <span style={st.prefix}>+48</span>
                <input
                  type="tel" required minLength={9} inputMode="tel" autoComplete="tel-national" aria-describedby="phone-help"
                  value={phone} onChange={(e) => setPhone(e.target.value)} style={{ ...st.input, flexGrow: 1, minWidth: 0 }}
                />
              </span>
            </label>
            <span id="phone-help" style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>Lokal zadzwoni tylko w sprawie tej rezerwacji.</span>
          </div>
          <label style={st.label}>
            UWAGI DLA LOKALU (NIEOBOWIĄZKOWE)
            <textarea
              rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Np. urodziny, krzesełko dla dziecka"
              style={{ ...st.input, height: 'auto', minHeight: 72, padding: '10px 14px', lineHeight: '20px', resize: 'none' }}
            />
          </label>

          <div style={{ ...st.box, padding: '14px 16px', gap: 12, marginTop: 4 }}>
            <CheckIcon />
            <span style={{ fontSize: 13, lineHeight: '18px' }}>
              {autoConfirm
                ? 'Stolik rezerwujemy od razu. Jeśli plany się zmienią, odwołasz rezerwację jednym kliknięciem na jej stronie.'
                : 'Lokal potwierdzi rezerwację. Status sprawdzisz na jej stronie.'}
            </span>
          </div>
          <p style={st.p}>
            Imię i numer telefonu dostanie tylko {place.name}, żeby móc się z Tobą skontaktować w sprawie rezerwacji. Rezerwując, akceptujesz{' '}
            <a href="/regulamin" target="_blank" rel="noopener noreferrer" style={{ color: GREEN }}>regulamin</a>.
          </p>

          {error && (
            <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${DANGER}`, color: DANGER, fontSize: 14, lineHeight: '20px' }}>
              {error.text}
            </div>
          )}

          <button type="submit" disabled={busy || loading} style={{ ...st.primary, opacity: busy || loading ? 0.5 : 1 }}>
            {busy ? 'Rezerwuję…' : 'Zarezerwuj stolik'}
          </button>
          <span style={{ textAlign: 'center', fontSize: 12, lineHeight: '16px', color: INK2 }}>Rezerwacja jest bezpłatna. Spoot przekazuje ją do lokalu.</span>
        </form>
      )}
    </div>
  );
}

function DayText({ top, bottom }: { top: string; bottom: string }) {
  return (
    <>
      <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 14, lineHeight: '18px' }}>{top}</span>
      <span style={{ fontWeight: 500, fontSize: 12, lineHeight: '16px' }}>{bottom}</span>
    </>
  );
}

const chip = (on: boolean): CSSProperties => ({
  minHeight: 44, borderRadius: 12, border: 0, cursor: 'pointer', fontFamily: MANROPE, fontWeight: 700, fontSize: 15,
  background: on ? INK : CARD, color: on ? '#fff' : INK,
});

const icon = { 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', style: { flexShrink: 0 } } as const;
const BackIcon = () => <svg {...icon} width="22" height="22" viewBox="0 0 24 24" strokeWidth="2.2"><path d="M15 5l-7 7 7 7" /></svg>;
const PhoneIcon = () => <svg {...icon} width="18" height="18" viewBox="0 0 24 24" strokeWidth="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>;
const ClockIcon = () => <svg {...icon} width="20" height="20" viewBox="0 0 24 24" strokeWidth="1.9"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
const CalendarIcon = () => <svg {...icon} width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.9"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>;
const CheckIcon = () => <svg {...icon} width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.4" stroke={GREEN}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

const st: Record<string, CSSProperties> = {
  back: { width: 44, height: 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: INK },
  section: { margin: '20px 16px 0', display: 'flex', flexDirection: 'column', gap: 8 },
  h2: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 1.2, color: INK2 },
  grid5: { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 },
  dayChip: { flexShrink: 0, minWidth: 72, height: 60, padding: '0 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
  takenChip: { background: 'transparent', color: 'rgba(3,39,26,0.38)', textDecoration: 'line-through', cursor: 'not-allowed' },
  box: { padding: '12px 14px', borderRadius: 16, background: CARD, color: INK, display: 'flex', gap: 10, alignItems: 'flex-start' },
  p: { margin: 0, fontSize: 13, lineHeight: '18px', color: INK2 },
  danger: { margin: 0, fontSize: 14, lineHeight: '20px', color: DANGER, fontWeight: 600 },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 0.5 },
  input: {
    boxSizing: 'border-box', width: '100%', height: 48, padding: '0 14px', borderRadius: 12, border: `1px solid ${HAIR}`, background: INPUT,
    color: INK, fontFamily: 'inherit', fontWeight: 400, fontSize: 16, letterSpacing: 0,
  },
  prefix: { flexShrink: 0, height: 48, padding: '0 12px', borderRadius: 12, background: CARD, display: 'flex', alignItems: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 15, letterSpacing: 0 },
  primary: { height: 56, borderRadius: 16, border: 0, background: INK, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 16, cursor: 'pointer' },
  outline: {
    height: 48, borderRadius: 16, border: `1.5px solid ${INK}`, color: INK, textDecoration: 'none', display: 'flex', alignItems: 'center',
    justifyContent: 'center', gap: 8, fontFamily: MANROPE, fontWeight: 700, fontSize: 15,
  },
};
