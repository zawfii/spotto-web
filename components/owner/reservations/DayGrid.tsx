'use client';

// Grafik dnia: sale → stoliki × godziny, paski rezerwacji, linia „teraz”.

import { peoplePl, type ReservationRow, type ResStatus, type Room, type Table } from '@/lib/reservations';
import { warsawTime } from '@/lib/order';
import { seatsPl, warsawMinutes } from './day';

const HOUR = 76;
const LABEL = 120;
// Odwołane i odrzucone nie zajmują grafiku.
const BAR: Partial<Record<ResStatus, string>> = {
  confirmed: 'bg-spoot-green text-white',
  pending: 'border-2 border-spoot-orange bg-spoot-tint',
  seated: 'bg-spoot-chip',
  finished: 'bg-spoot-chip opacity-60',
  no_show: 'border-[1.5px] border-dashed border-spoot-ink2 text-spoot-ink2 line-through',
};
const LEGEND = [
  ['bg-spoot-green', 'Zarezerwowane'],
  ['border-2 border-spoot-orange bg-spoot-tint', 'Do potwierdzenia'],
  ['bg-spoot-chip', 'Są na miejscu'],
  ['bg-spoot-chip opacity-60', 'Zakończone'],
  ['border-[1.5px] border-dashed border-spoot-ink2', 'Nie przyszli'],
];
const hourLabel = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

type Props = {
  rooms: Room[];
  tables: Table[];
  rows: ReservationRow[];
  /** Północ dnia w ms; paski liczone w minutach od niej. */
  /** Dzień lokalu (YYYY-MM-DD); minuty liczone od jego północy. */
  date: string;
  hours: [number, number];
  nowMin: number | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export default function DayGrid({ rooms, tables, rows, date, hours, nowMin, selectedId, onSelect }: Props) {
  const shown = rows.filter((r) => BAR[r.status]);
  const used = new Set(shown.map((r) => r.table_id));
  // Nieczynne sale i usunięte stoliki tylko, gdy mają tego dnia rezerwacje.
  const groups = rooms
    .map((room) => ({ room, tables: tables.filter((t) => t.room_id === room.id && ((room.active && !t.archived) || used.has(t.id))) }))
    .filter((g) => g.tables.length);
  const [from, to] = hours;
  const span = (to - from) * HOUR;
  const x = (iso: string) => Math.min(Math.max((warsawMinutes(Date.parse(iso), date) - from * 60) / 60 * HOUR, 0), span);
  const nowX = nowMin !== null && nowMin >= from * 60 && nowMin <= to * 60 ? LABEL + ((nowMin - from * 60) / 60) * HOUR : null;
  const nowLabel = nowMin !== null ? `${String(Math.floor(nowMin / 60) % 24).padStart(2, '0')}:${String(Math.floor(nowMin % 60)).padStart(2, '0')}` : '';

  return (
    <>
      <section aria-label="Grafik dnia" className="overflow-x-auto rounded-2xl border border-spoot-line bg-spoot-input">
        <div className="relative pb-2" style={{ width: LABEL + span }}>
          <div className="flex h-9 border-b border-spoot-line">
            <span className="shrink-0" style={{ width: LABEL }} />
            {Array.from({ length: to - from }, (_, i) => (
              <span key={i} className="flex shrink-0 items-center pl-1 font-display text-xs font-bold text-spoot-ink2" style={{ width: HOUR }}>{hourLabel(from + i)}</span>
            ))}
          </div>
          {groups.map(({ room, tables: list }) => (
            <div key={room.id}>
              <div className="flex h-8 items-center bg-spoot-card pl-4 font-display text-[11px] font-bold uppercase tracking-[1.2px]">
                {room.name}{room.active ? '' : ' · nieczynna'}
              </div>
              {list.map((t) => (
                <div key={t.id} className="flex h-14 border-b border-spoot-ink/[0.08]">
                  <span className="flex shrink-0 flex-col justify-center pl-4" style={{ width: LABEL }}>
                    <span className="font-display text-sm font-bold leading-[18px]">{t.name}</span>
                    <span className="text-xs leading-4 text-spoot-ink2">{t.archived ? 'usunięty' : seatsPl(t.seats)}</span>
                  </span>
                  <span
                    className="relative shrink-0"
                    style={{ width: span, backgroundImage: `repeating-linear-gradient(to right, rgba(3,39,26,0.1) 0 1px, transparent 1px ${HOUR}px)` }}
                  >
                    {shown.filter((r) => r.table_id === t.id).map((r) => {
                      const left = x(r.starts_at);
                      const isNew = r.source === 'online' && !r.seen_at && (r.status === 'pending' || r.status === 'confirmed');
                      const on = r.id === selectedId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onSelect(r.id)}
                          aria-pressed={on}
                          aria-label={`${r.guest_name}, ${peoplePl(r.party)}, ${warsawTime(r.starts_at)}–${warsawTime(r.ends_at)}${isNew ? ', nowa' : ''}`}
                          className={`absolute top-1.5 flex h-11 items-center gap-1.5 overflow-hidden rounded-[10px] px-2.5 text-left font-display text-[13px] font-bold ${BAR[r.status]} ${on ? 'outline outline-[3px] outline-offset-1 outline-spoot-orange' : ''}`}
                          style={{ left: left + 2, width: Math.max(x(r.ends_at) - left - 4, 28) }}
                        >
                          {isNew && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-spoot-orange" />}
                          <span className="truncate">{r.guest_name} · {r.party}</span>
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          ))}
          {nowX !== null && (
            <>
              <div aria-hidden="true" className="absolute bottom-0 top-7 w-0.5 bg-spoot-orange" style={{ left: nowX - 1 }} />
              <span className="absolute top-0.5 rounded-md bg-spoot-orange px-1.5 font-display text-[11px] font-extrabold leading-[18px]" style={{ left: nowX - 21 }}>
                <span className="sr-only">Teraz </span>{nowLabel}
              </span>
            </>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-spoot-ink2">
        {LEGEND.map(([cls, label]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2.5 w-4 rounded ${cls}`} />{label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-spoot-orange" />Nowa, jeszcze nieoglądana
        </span>
      </div>
    </>
  );
}
