'use client';

// „+ Rezerwacja”: telefoniczna (dzień, godzina) albo gość z ulicy (od teraz). Okno <dialog> — fokus i Esc za darmo.

import { useState } from 'react';
import { durationFor, type Room, type Rule, type Table } from '@/lib/reservations';
import { warsawTime } from '@/lib/order';
import { Btn, NavIcon, NAV_ICONS, inputCls, labelCls } from '@/components/owner/ui';
import { durLabel, peopleGen, seatsPl } from './day';

const pad = (n: number) => String(n).padStart(2, '0');
const TIMES = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`);

/** Najbliższy kwadrans po warszawsku, najpóźniej 23:45. */
function nextQuarter() {
  const [h, m] = warsawTime(new Date().toISOString()).split(':').map(Number);
  const q = Math.min(Math.ceil((h * 60 + m) / 15) * 15, 1425);
  return `${pad(Math.floor(q / 60))}:${pad(q % 60)}`;
}

/** Wypełnienie z widoku „Sala” (godzina „HH:MM”; `until` = gość z ulicy tylko do tej chwili ISO, przed następną rezerwacją stolika). */
export type AddInitial = { time?: string; party?: number; tableId?: string; source?: 'phone' | 'walkin'; until?: string };

type Props = {
  date: string;
  initial?: AddInitial;
  rooms: Room[];
  /** Stoliki bez usuniętych. */
  tables: Table[];
  durations: Rule[];
  /** Zwraca komunikat błędu; pusty napis = właściciel się wycofał; null = zapisane. */
  onSubmit: (body: Record<string, unknown>) => Promise<string | null>;
  onClose: () => void;
};

export default function AddReservation({ date, initial, rooms, tables, durations, onSubmit, onClose }: Props) {
  const [source, setSource] = useState<'phone' | 'walkin'>(initial?.source ?? 'phone');
  const [day, setDay] = useState(date);
  const [time, setTime] = useState(initial?.time ?? nextQuarter);
  const [party, setParty] = useState(initial?.party ?? 2);
  const [tableId, setTableId] = useState(initial?.tableId ?? '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const walkin = source === 'walkin';
  const until = walkin && initial?.until && tableId === initial.tableId ? initial.until : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/[\s()-]/g, '').replace(/^(\+|00)/, '');
    const msisdn = digits.length === 9 ? `48${digits}` : digits;
    if (phone.trim() && !/^48\d{9}$/.test(msisdn)) {
      setError('Podaj polski numer, np. 600 123 456.');
      return;
    }
    setBusy(true);
    setError(null);
    const err = await onSubmit({
      op: 'add', date: day, time, party, source,
      table_id: tableId || null,
      name: name.trim() || undefined,
      phone: phone.trim() ? msisdn : undefined,
      note: note.trim() || undefined,
      until: until ?? undefined,
    });
    setBusy(false);
    setError(err || null);
  }

  return (
    <dialog
      ref={(d) => { if (d && !d.open) d.showModal(); }}
      onClose={onClose}
      aria-labelledby="add-res-title"
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(560px,calc(100vw-24px))] overflow-y-auto rounded-3xl bg-spoot-surface p-6 text-spoot-ink backdrop:bg-spoot-ink/50 sm:p-7"
    >
      <form onSubmit={submit} className="flex flex-col gap-[18px]">
        <header className="flex items-center justify-between gap-3">
          <h2 id="add-res-title" className="font-display text-[26px] font-bold leading-8">Nowa rezerwacja</h2>
          <button type="button" aria-label="Zamknij" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full bg-spoot-card">
            <NavIcon>{NAV_ICONS.close}</NavIcon>
          </button>
        </header>

        <div role="group" aria-label="Rodzaj" className="grid grid-cols-2 gap-1 rounded-[14px] bg-spoot-card p-1">
          {(['phone', 'walkin'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)}
              className={`h-11 rounded-[10px] font-display text-sm font-bold ${source === s ? 'bg-spoot-ink text-white' : ''}`}>
              {s === 'phone' ? 'Telefoniczna' : 'Gość z ulicy, teraz'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {!walkin && (
            <>
              <label className={labelCls}>
                Dzień
                <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={inputCls} />
              </label>
              <label className={labelCls}>
                Godzina
                <select value={time} onChange={(e) => setTime(e.target.value)} className={inputCls}>
                  {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            </>
          )}
          <label className={labelCls}>
            Ile osób
            <input type="number" required min={1} max={50} value={party || ''} onChange={(e) => setParty(Number(e.target.value))} className={inputCls} />
          </label>
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl bg-spoot-card px-4 py-3.5">
          <label className={labelCls}>
            Stolik
            <select value={tableId} onChange={(e) => setTableId(e.target.value)} className={inputCls}>
              <option value="">Dobierz sam</option>
              {rooms.map((room) => {
                const list = tables.filter((t) => t.room_id === room.id);
                return list.length ? (
                  <optgroup key={room.id} label={room.name}>
                    {list.map((t) => <option key={t.id} value={t.id}>{t.name} · {seatsPl(t.seats)}</option>)}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
          {party >= 1 && <span className="text-sm">{until ? `Stolik jest wolny do ${warsawTime(until)}, więc wizyta do tej godziny.` : `Dla ${peopleGen(party)} wizyta trwa ${durLabel(durationFor(durations, party))}`}</span>}
          <span className="text-[13px] leading-[18px] text-spoot-ink2">
            Zajęty stolik też da się wybrać. Panel wtedy ostrzeże, że dwie rezerwacje się nakładają, i poprosi o potwierdzenie.
          </span>
        </div>

        <label className={labelCls}>
          {walkin ? 'Imię (nieobowiązkowe)' : 'Imię i nazwisko'}
          <input required={!walkin} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className={inputCls} />
        </label>
        <label className={labelCls}>
          Telefon (nieobowiązkowy)
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="600 123 456" autoComplete="off" className={inputCls} />
        </label>
        <label className={labelCls}>
          Uwagi
          <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Np. stolik przy oknie" className={`${inputCls} h-auto resize-none py-2.5`} />
        </label>

        {error && <p role="alert" className="font-display text-[13px] font-bold text-spoot-danger">{error}</p>}

        <div className="flex gap-2">
          <Btn type="submit" disabled={busy} className="grow">{busy ? 'Zapisuję…' : 'Zapisz rezerwację'}</Btn>
          <Btn variant="outline" onClick={onClose}>Anuluj</Btn>
        </div>
        <span className="text-[13px] leading-[18px] text-spoot-ink2">
          „Gość z ulicy” wpisuje rezerwację od teraz, imię nie jest wtedy wymagane. Stolik od razu znika z wolnych godzin online.
        </span>
      </form>
    </dialog>
  );
}
