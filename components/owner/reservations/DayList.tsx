'use client';

// Lista dnia (na telefon): nadchodzące, na miejscu, zakończone, nie przyszli, odwołane. Dotknięcie wiersza wybiera rezerwację.

import type { ReactNode } from 'react';
import type { ReservationRow, VenueStatusTo } from '@/lib/reservations';
import { warsawTime } from '@/lib/order';
import { Btn } from '@/components/owner/ui';

type Props = {
  rows: ReservationRow[];
  tableName: (id: string) => string;
  selectedId: string | null;
  busy: boolean;
  onSelect: (id: string) => void;
  onStatus: (id: string, to: VenueStatusTo) => void;
};

const meta = (r: ReservationRow, tableName: (id: string) => string) =>
  [`${r.party} os.`, tableName(r.table_id), r.note].filter(Boolean).join(' · ');

export default function DayList({ rows, tableName, selectedId, busy, onSelect, onStatus }: Props) {
  const by = (...s: ReservationRow['status'][]) => rows.filter((r) => s.includes(r.status));
  const upcoming = by('pending', 'confirmed');
  const seated = by('seated');
  const finished = by('finished');
  const noShow = by('no_show');
  const cancelled = by('cancelled', 'rejected');

  if (!rows.length) return <p className="text-spoot-ink2">Brak rezerwacji tego dnia.</p>;

  // Zwykły wiersz: cały jest przyciskiem wyboru, obok opcjonalny przycisk akcji.
  const line = (r: ReservationRow, right: ReactNode, muted = false) => (
    <div key={r.id} className={`flex min-h-[52px] items-center gap-3 border-b border-spoot-line px-2 ${r.id === selectedId ? 'rounded-xl bg-spoot-card' : ''}`}>
      <button type="button" aria-pressed={r.id === selectedId} onClick={() => onSelect(r.id)} className={`flex min-h-11 min-w-0 grow items-center gap-3 text-left text-[15px] ${muted ? 'text-spoot-ink2' : ''}`}>
        <span className={`w-[52px] shrink-0 font-display font-bold ${r.status === 'no_show' || muted ? 'line-through' : ''}`}>{warsawTime(r.starts_at)}</span>
        <span className="min-w-0 grow">{r.guest_name} · {meta(r, tableName)}</span>
      </button>
      {right}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {upcoming.length > 0 && (
        <Section title="NADCHODZĄCE" count={upcoming.length} gap>
          {upcoming.map((r) => {
            const isNew = r.source === 'online' && !r.seen_at;
            const loud = isNew || r.status === 'pending';
            return (
              <article
                key={r.id}
                className={`flex items-center gap-3 rounded-2xl py-3 pl-3.5 pr-3 ${loud ? 'border-2 border-spoot-orange bg-spoot-tint' : 'bg-spoot-card'} ${r.id === selectedId ? 'outline outline-[3px] outline-offset-1 outline-spoot-ink' : ''}`}
              >
                <button type="button" aria-pressed={r.id === selectedId} onClick={() => onSelect(r.id)} className="flex min-h-11 min-w-0 grow items-center gap-3 text-left">
                  <span className="w-[52px] shrink-0 font-display text-lg font-extrabold">{warsawTime(r.starts_at)}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5">
                      {loud && (
                        <span className="shrink-0 rounded-full bg-spoot-orange px-1.5 py-px font-display text-[10px] font-extrabold tracking-[0.5px]">
                          {isNew ? 'NOWA' : 'DO POTWIERDZENIA'}
                        </span>
                      )}
                      <span className="truncate font-display text-[15px] font-bold">{r.guest_name}</span>
                    </span>
                    <span className="text-[13px] text-spoot-ink2">{meta(r, tableName)}</span>
                  </span>
                </button>
                <Btn className="shrink-0" disabled={busy} onClick={() => onStatus(r.id, 'seated')}>Przyszli</Btn>
              </article>
            );
          })}
        </Section>
      )}
      {seated.length > 0 && (
        <Section title="NA MIEJSCU" count={seated.length}>
          {seated.map((r) => line(r, <span className="shrink-0 text-[13px] text-spoot-ink2">do {warsawTime(r.ends_at)}</span>))}
        </Section>
      )}
      {finished.length > 0 && (
        <Section title="ZAKOŃCZONE" count={finished.length}>
          {finished.map((r) => line(r, <span className="shrink-0 text-[13px] text-spoot-ink2">wyszli {warsawTime(r.ends_at)}</span>))}
        </Section>
      )}
      {noShow.length > 0 && (
        <Section title="NIE PRZYSZLI" count={noShow.length}>
          {noShow.map((r) => line(r, (
            <button type="button" disabled={busy} onClick={() => onStatus(r.id, 'undo_no_show')} className="min-h-11 shrink-0 px-1 font-display text-sm font-bold text-spoot-green underline underline-offset-4 disabled:opacity-50">
              Cofnij
            </button>
          )))}
        </Section>
      )}
      {cancelled.length > 0 && (
        <Section title="ODWOŁANE" count={cancelled.length}>
          {cancelled.map((r) => line(r, (
            <span className="shrink-0 text-[13px] text-spoot-ink2">
              {r.status === 'rejected' ? 'odrzucona' : r.cancelled_by === 'guest' ? 'przez gościa' : 'przez lokal'}
            </span>
          ), true))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, count, gap, children }: { title: string; count: number; gap?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title.toLowerCase()} className={`flex flex-col ${gap ? 'gap-2' : ''}`}>
      <h2 className={`font-display text-[11px] font-bold tracking-[1.2px] ${gap ? '' : 'mb-2'}`}>{title} · {count}</h2>
      {children}
    </section>
  );
}
