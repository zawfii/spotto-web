'use client';

// Plan jednej sali w widoku „Sala”: stoliki z układu (bez miejsca: w rzędach pod spodem), krzesła, elementy sali, znaczki „Pasuje”.
// Kratka 36 px; w węższym kontenerze maleje do szerokości, najwyżej do 20 px, dalej plan przewija się w poziomie.

import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Room, Table } from '@/lib/reservations';
import { CELL, MIN_H, MIN_W, chairs, hm, planSize, tableSize, type Fit, type TableKind, type TableState } from './floor';
import { autoPlace } from './sala';
import { plural, seatsPl } from './day';

// border-solid: globalny reset `button { border: none }` (app/globals.css) zeruje styl ramki przycisku.
const LOOK: Record<TableKind, string> = {
  free: 'border-2 border-solid border-spoot-green bg-spoot-input text-spoot-ink',
  busy: 'border-2 border-solid border-spoot-green bg-spoot-green text-white',
  soon: 'border-2 border-solid border-spoot-orange bg-spoot-tint text-spoot-ink',
  late: 'border-2 border-dashed border-spoot-danger bg-spoot-tint text-spoot-ink',
};
const say = (s: TableState) =>
  s.kind === 'free' ? (s.res ? `wolny do ${hm(s.res.s)}` : 'wolny')
    : s.kind === 'busy' ? `zajęty ${s.sub}`
      : s.kind === 'soon' ? `goście o ${s.sub}`
        : `spóźniają się ${s.sub.slice(1)}`;

const LEGEND = [
  ['border-2 border-spoot-green bg-spoot-input', 'Wolny'],
  ['bg-spoot-green', 'Zajęty'],
  ['border-2 border-spoot-orange bg-spoot-tint', 'Goście w ciągu godziny'],
  ['border-2 border-dashed border-spoot-danger bg-spoot-tint', 'Spóźniają się'],
];

type Props = {
  room: Room;
  tables: Table[];
  state: (tableId: string) => TableState;
  fit: (tableId: string) => Fit | null;
  /** Wybrano liczbę osób: niepasujące przygaszone. */
  dim: boolean;
  selected: string | null;
  onPick: (tableId: string) => void;
  /** Edytor „Ułóż salę”. */
  planHref: string;
};

export default function FloorPlan({ room, tables, state, fit, dim, selected, onPick, planHref }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const decor = room.decor ?? [];
  const laid = tables
    .filter((t) => t.pos_x != null && t.pos_y != null)
    .map((t) => ({ t, x: t.pos_x!, y: t.pos_y!, ...tableSize(t.shape, t.seats, t.rot) }));
  const loose = tables.filter((t) => t.pos_x == null || t.pos_y == null);
  if (loose.length) {
    const content = planSize([...laid, ...decor], 0);
    const sizes = loose.map((t) => tableSize(t.shape, t.seats, t.rot));
    const spots = autoPlace(sizes, laid.length || decor.length ? content.h + 2 : 1.5, Math.max(MIN_W, content.w));
    loose.forEach((t, i) => laid.push({ t, ...spots[i], ...sizes[i] }));
  }
  // Pół kratki zapasu z lewej i u góry: krzesła stolika postawionego przy samej krawędzi (x = 0) nie są ucięte.
  const O = 0.5;
  const raw = planSize([...laid, ...decor], 1, MIN_W, MIN_H);
  const size = { w: raw.w + O, h: raw.h + O };
  // Sala wypełnia całą szerokość karty: kratka rośnie do 48 px (duży ekran), maleje do 20 px (telefon), dalej przewijanie.
  const cell = width ? Math.max(20, Math.min(48, width / size.w)) : CELL;
  const big = cell >= 32; // podpis pod nazwą tylko, gdy się mieści

  return (
    <>
      <div ref={box} className="shrink-0 overflow-x-auto overflow-y-hidden">
        <div
          className="relative rounded-xl bg-spoot-input shadow-[inset_0_0_0_2px_rgba(3,39,26,0.35)]"
          style={{ width: size.w * cell, height: size.h * cell }}
        >
          {decor.map((d, i) => (
            <span
              key={i}
              className={`absolute flex items-center justify-center overflow-hidden rounded-lg text-center font-display font-bold text-spoot-ink2 ${d.dashed ? 'border-[1.5px] border-dashed border-spoot-ink/[.45]' : 'bg-spoot-card'}`}
              style={{ left: (d.x + O) * cell, top: (d.y + O) * cell, width: d.w * cell, height: d.h * cell, fontSize: big ? 12 : 11 }}
            >
              {d.label}
            </span>
          ))}
          {laid.map(({ t, x, y, w, h }) => {
            const s = state(t.id);
            const f = fit(t.id);
            const off = dim && !f ? 'opacity-[.35]' : '';
            const on = selected === t.id;
            const [left, top, wd, ht] = [(x + O) * cell, (y + O) * cell, w * cell, h * cell];
            const r = 0.2 * cell;
            return (
              <Fragment key={t.id}>
                {chairs(t.shape, t.seats, t.rot).map((c, i) => (
                  <span key={i} aria-hidden="true" className={`absolute rounded-full bg-spoot-chip ${off}`}
                    style={{ left: left + c.x * cell - r, top: top + c.y * cell - r, width: 2 * r, height: 2 * r }} />
                ))}
                <button
                  type="button"
                  onClick={() => onPick(t.id)}
                  aria-pressed={on}
                  aria-label={`${t.name}, ${seatsPl(t.seats)}, ${say(s)}${f ? (f.full ? ', pasuje' : `, pasuje do ${hm(f.until!)}`) : ''}`}
                  className={`absolute flex flex-col items-center justify-center p-0 before:absolute before:-inset-1.5 before:content-[''] ${t.shape === 'round' ? 'rounded-full' : big ? 'rounded-xl' : 'rounded-lg'} ${LOOK[s.kind]} ${off} ${on ? 'outline outline-[3px] outline-offset-4 outline-spoot-ink' : ''} focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-4 focus-visible:outline-spoot-orange`}
                  style={{ left, top, width: wd, height: ht }}
                >
                  <span className={`font-display font-extrabold ${big ? 'text-[15px] leading-[18px]' : 'text-xs leading-[14px]'}`}>{t.name}</span>
                  {big && <span className={`text-xs font-semibold leading-[15px] ${s.kind === 'late' ? 'text-spoot-danger' : ''}`}>{s.sub}</span>}
                </button>
                {f && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 font-display text-[11px] font-extrabold leading-4 ${f.full ? 'bg-spoot-green text-white' : 'bg-spoot-orange text-spoot-ink'}`}
                    style={{ left: left + wd / 2, top: Math.max(2, top - 0.5 * cell - 22) }}
                  >
                    {f.full ? 'Pasuje' : `do ${hm(f.until!)}`}
                  </span>
                )}
              </Fragment>
            );
          })}
        </div>
      </div>
      {loose.length > 0 && (
        <p className="text-[13px] leading-[18px] text-spoot-ink2">
          {loose.length} {plural(loose.length, 'stolik nie ma', 'stoliki nie mają', 'stolików nie ma')} jeszcze miejsca na planie.{' '}
          <Link href={planHref} className="font-display font-bold text-spoot-ink underline underline-offset-4">Ułóż salę</Link>
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-spoot-ink2">
        {LEGEND.map(([cls, label]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-3.5 w-3.5 rounded ${cls}`} />{label}
          </span>
        ))}
      </div>
    </>
  );
}
