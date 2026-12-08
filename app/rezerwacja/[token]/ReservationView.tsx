'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { Wordmark } from '@/components/SpootLogo';
import { warsawTime } from '@/lib/order';
import { bookingPath, callReservations, peoplePl, warsawDate, type GuestReservation, type ResStatus } from '@/lib/reservations';
import { addDays, dayParts } from '../../r/[slug]/Booking';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CARD = '#eae5de';
const ORANGE = '#ff751f';
const ORANGE_TINT = '#ffe5d4';
const HAIR = 'rgba(3,39,26,0.15)';
const DANGER = '#b3261e';
const MANROPE = 'var(--font-manrope), sans-serif';
const POLL_MS = 30_000;

const W_DAY = ['w niedzielę', 'w poniedziałek', 'we wtorek', 'w środę', 'w czwartek', 'w piątek', 'w sobotę'];
/** „dziś”, „jutro”, „w sobotę” (ten tydzień), dalej „w sobotę 19 grudnia”. */
function whenPl(date: string) {
  const today = warsawDate(new Date());
  if (date === today) return 'dziś';
  if (date === addDays(today, 1)) return 'jutro';
  const d = new Date(`${date}T00:00:00Z`);
  const wd = W_DAY[d.getUTCDay()];
  return date <= addDays(today, 6) ? wd : `${wd} ${new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d)}`;
}

type Tone = 'green' | 'orange' | 'grey';
const STATE: Record<ResStatus, { tone: Tone; icon: 'check' | 'clock' | 'x'; title: string }> = {
  confirmed: { tone: 'green', icon: 'check', title: 'Stolik zarezerwowany' },
  pending: { tone: 'orange', icon: 'clock', title: 'Czeka na potwierdzenie lokalu' },
  seated: { tone: 'green', icon: 'check', title: 'Jesteście na miejscu. Smacznego!' },
  finished: { tone: 'grey', icon: 'check', title: 'Dziękujemy za wizytę' },
  no_show: { tone: 'grey', icon: 'x', title: 'Rezerwacja przepadła' },
  cancelled: { tone: 'grey', icon: 'x', title: 'Rezerwacja odwołana' },
  rejected: { tone: 'grey', icon: 'x', title: 'Lokal nie przyjął rezerwacji' },
};
const TONE: Record<Tone, CSSProperties> = {
  green: { background: GREEN, color: '#fff' },
  orange: { background: ORANGE_TINT, border: `2px solid ${ORANGE}` },
  grey: { background: CARD },
};

export function ReservationView({ token }: { token: string }) {
  const [res, setRes] = useState<GuestReservation | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await callReservations<GuestReservation>({ action: 'get', token });
    if (r.ok) { setRes(r.data); setFail(null); } else setFail(r.status === 404 ? 'Nie ma takiej rezerwacji.' : r.error);
  }, [token]);

  useEffect(() => { load(); }, [load]);
  const pending = res?.status === 'pending';
  useEffect(() => {
    if (!pending) return;
    const poll = setInterval(load, POLL_MS);
    return () => clearInterval(poll);
  }, [pending, load]);

  async function cancel() {
    if (!window.confirm('Odwołać rezerwację?')) return;
    setBusy(true);
    const r = await callReservations({ action: 'cancel', token });
    setBusy(false);
    if (!r.ok) window.alert(r.error);
    load();
  }

  const pageUrl = () => `${window.location.origin}/rezerwacja/${token}`;
  function copyLink() {
    const url = pageUrl();
    if (!navigator.clipboard) { window.prompt('Skopiuj link:', url); return; }
    navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => window.prompt('Skopiuj link:', url));
  }

  // Brak danych: 404 zawsze, inne błędy tylko przy pierwszym wczytaniu (potem zostaje ostatni stan).
  if (!res) {
    return (
      <div style={st.column}>
        <Header />
        {fail ? <h1 style={st.h1}>{fail}</h1> : <p role="status" style={st.p}>Wczytuję rezerwację…</p>}
      </div>
    );
  }

  const place = res.place;
  const date = warsawDate(new Date(res.starts_at));
  const d = dayParts(date);
  const start = warsawTime(res.starts_at);
  const tel = place.phone ? `tel:${place.phone.replace(/\s/g, '')}` : null;
  const mapsQuery = place.address ? `${place.name}, ${place.address}` : place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : place.name;
  const active = res.status === 'pending' || res.status === 'confirmed';
  const state = STATE[res.status];

  const details: [label: string, value: string, plain?: boolean][] = [
    ['Kiedy', `${d.wd} ${d.day} ${d.mon} · ${start}–${warsawTime(res.ends_at)}`],
    ['Ile osób', `${res.party}${res.room ? ` · ${res.room}` : ''}`],
    ['Na nazwisko', res.guest_name],
  ];
  if (res.note) details.push(['Uwagi', res.note, true]);

  return (
    <div style={st.column}>
      <Header />

      <section aria-label="Stan rezerwacji" aria-live="polite" style={{ ...st.state, ...TONE[state.tone] }}>
        <StateIcon kind={state.icon} />
        <h1 style={st.h1}>{state.title}</h1>
        {res.status === 'confirmed' && <span style={st.stateText}>{place.name} czeka na Was {whenPl(date)} o {start}.</span>}
        {res.status === 'pending' && <span style={st.stateText}>Sprawdź tę stronę za chwilę albo poczekaj na telefon z lokalu.</span>}
        {res.status === 'cancelled' && (
          <>
            <span style={st.stateText}>Stolik wrócił do puli. Możesz zarezerwować inny termin.</span>
            <Link href={bookingPath(place)} style={{ ...st.dark, marginTop: 4, height: 48, borderRadius: 16, fontSize: 15 }}>Zarezerwuj inny termin</Link>
          </>
        )}
        {res.status === 'rejected' && tel && <a href={tel} style={{ ...st.outline, marginTop: 4 }}>Zadzwoń do lokalu</a>}
      </section>

      <section aria-label="Szczegóły" style={{ padding: '4px 16px', borderRadius: 16, background: CARD }}>
        {details.map(([label, value, plain], i) => (
          <div key={label} style={{ minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: i < details.length - 1 ? `1px solid ${HAIR}` : undefined }}>
            <span style={{ flexShrink: 0, fontSize: 14, color: INK2 }}>{label}</span>
            <span style={{ padding: '8px 0', textAlign: 'right', ...(plain ? { fontSize: 14 } : { fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }) }}>{value}</span>
          </div>
        ))}
      </section>

      <div style={{ display: 'flex', gap: 8 }}>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`} style={{ ...st.outline, flex: '1 1 0', fontSize: 14 }}>
          <svg {...icon} width="18" height="18" strokeWidth="2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          Prowadź
        </a>
        {tel && (
          <a href={tel} style={{ ...st.outline, flex: '1 1 0', fontSize: 14 }}>
            <svg {...icon} width="18" height="18" strokeWidth="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>
            Zadzwoń
          </a>
        )}
      </div>

      {active && (
        <section aria-label="Zachowaj rezerwację" style={{ marginTop: 4, padding: 16, borderRadius: 16, border: '1.5px dashed rgba(3,39,26,0.35)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15, lineHeight: '20px' }}>Zachowaj tę stronę</span>
          <span style={{ ...st.p, fontSize: 13, lineHeight: '18px' }}>Tu sprawdzisz rezerwację i ją odwołasz. Dodaj ją do kalendarza, żeby nie zapomnieć.</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <button type="button" onClick={() => downloadIcs(res, token, pageUrl())} style={st.dark}>Dodaj do kalendarza</button>
            <button type="button" onClick={copyLink} aria-live="polite" style={{ ...st.dark, background: CARD, color: INK }}>{copied ? 'Skopiowano' : 'Kopiuj link'}</button>
          </div>
        </section>
      )}
      {res.can_cancel && (
        <button type="button" onClick={cancel} disabled={busy} style={{ marginTop: 4, height: 48, borderRadius: 16, border: `1.5px solid ${DANGER}`, background: 'transparent', color: DANGER, fontFamily: MANROPE, fontWeight: 700, fontSize: 15, cursor: 'pointer', opacity: busy ? 0.5 : 1 }}>
          Odwołaj rezerwację
        </button>
      )}

      <p style={{ ...st.p, marginTop: 16, textAlign: 'center', fontSize: 12, lineHeight: '16px' }}>Rezerwację przyjmuje {place.name}. Spoot ją przekazuje.</p>
    </div>
  );
}

// Plik .ics składany w przeglądarce. ponytail: bez zawijania linii po 75 bajtach (RFC 5545) — Kalendarz Apple,
// Google i Outlook czytają długie linie; zawijać, gdyby któryś klient odrzucał plik.
function downloadIcs(res: GuestReservation, token: string, url: string) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20261212T180000Z
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spoot//Rezerwacje//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${token}@spootme.pl`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(new Date(res.starts_at))}`,
    `DTEND:${stamp(new Date(res.ends_at))}`,
    `SUMMARY:${text(`Stolik: ${res.place.name}`)}`,
    ...(res.place.address ? [`LOCATION:${text(res.place.address)}`] : []),
    `DESCRIPTION:${text(`${peoplePl(res.party)}, na nazwisko ${res.guest_name}. Rezerwacja: ${url}`)}`,
    `URL:${url}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'rezerwacja.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Header() {
  return (
    <header style={{ height: 56, display: 'flex', alignItems: 'center' }}>
      <Link href="/" aria-label="Spoot — strona główna" style={{ display: 'flex' }}><Wordmark size={22} /></Link>
    </header>
  );
}

const icon = { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
function StateIcon({ kind }: { kind: 'check' | 'clock' | 'x' }) {
  return (
    <svg {...icon} width="36" height="36" strokeWidth="2.2">
      <circle cx="12" cy="12" r="9.5" />
      {kind === 'check' && <path d="M7.5 12.5l3 3 6-6.5" />}
      {kind === 'clock' && <path d="M12 7v5l3 2" />}
      {kind === 'x' && <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" />}
    </svg>
  );
}

const st: Record<string, CSSProperties> = {
  column: { maxWidth: 480, margin: '0 auto', padding: '0 16px calc(32px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12 },
  h1: { margin: 0, fontFamily: MANROPE, fontWeight: 800, fontSize: 24, lineHeight: '30px' },
  p: { margin: 0, fontSize: 15, lineHeight: '22px', color: INK2 },
  state: { marginTop: 12, padding: 20, borderRadius: 20, color: INK, display: 'flex', flexDirection: 'column', gap: 8 },
  stateText: { fontSize: 14, lineHeight: '20px' },
  dark: {
    height: 44, borderRadius: 12, border: 0, background: INK, color: '#fff', textDecoration: 'none', display: 'flex', alignItems: 'center',
    justifyContent: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 14, cursor: 'pointer',
  },
  outline: {
    height: 48, borderRadius: 16, border: `1.5px solid ${INK}`, color: INK, textDecoration: 'none', display: 'flex', alignItems: 'center',
    justifyContent: 'center', gap: 8, fontFamily: MANROPE, fontWeight: 700, fontSize: 15,
  },
};
