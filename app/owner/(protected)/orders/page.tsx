'use client';

// Zamówienia na odbiór (pilotaż). Nowe zamówienia przychodzą na żywo (Realtime) i co 15 s (zapas na zerwane połączenie),
// dzwonią w pętli, dopóki ktoś nie zareaguje. Zmiany stanu idą przez funkcję `orders` (ona wysyła SMS-y do gościa).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOwnerVenue } from '@/lib/owner-client';
import { Btn, Card, CardTitle, Loading, PageHeader, inputCls, labelCls } from '@/components/owner/ui';
import { callOrders, VENUE_REASONS, warsawTime, zl, type OrderItemRow, type OrderStatus } from '@/lib/order';

type Row = {
  id: string;
  status: OrderStatus;
  code: string;
  guest_name: string;
  guest_phone: string;
  note: string | null;
  total: number;
  created_at: string;
  ready_at: string | null;
  /** Godzina odbioru wybrana przez gościa; null = jak najszybciej. */
  pickup_at: string | null;
  prep_min: number | null;
  reason: string | null;
  cancelled_by: 'guest' | 'venue' | null;
  finished_at: string | null;
  order_items: OrderItemRow[];
};
type Settings = { enabled: boolean; paused: boolean; prep: number; smsPhone: string };
type Op = 'accept' | 'reject' | 'ready' | 'picked_up' | 'no_show' | 'cancel';

const PREP_TIMES = [10, 15, 20, 30, 45];
const ACCEPT_MS = 7 * 60_000;
const FINISHED_LABEL: Partial<Record<OrderStatus, string>> = {
  picked_up: 'Odebrane', no_show: 'Nie odebrano', rejected: 'Odrzucone', expired: 'Wygasło (brak reakcji 7 min)', closed: 'Zamknięte automatycznie',
};
/** Kiedy zacząć robić zamówienie na godzinę: gotowe o − czas zrobienia (jak „Start scheduled order” w Uber Eats). */
const startAt = (o: Row) => (o.ready_at ? Date.parse(o.ready_at) - (o.prep_min ?? 0) * 60_000 : 0);
const phoneLabel = (p: string) => (p.startsWith('48') ? p.slice(2).replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : p);

export default function OrdersPage() {
  const { supabase, venue, place, loading } = useOwnerVenue();
  const placeId = venue?.place_id;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [orders, setOrders] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<{ id: string; op: 'reject' | 'cancel' } | null>(null);
  const [sound, setSound] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const audio = useRef<AudioContext | null>(null);

  const load = useCallback(async () => {
    if (!placeId) return;
    const since = new Date(Date.now() - 18 * 3_600_000).toISOString();
    const [{ data: vd }, { data: os }, { data: rows }] = await Promise.all([
      supabase.from('venue_details').select('orders_enabled, orders_paused, orders_prep_min').eq('place_id', placeId).maybeSingle(),
      supabase.from('order_settings').select('sms_phone').eq('place_id', placeId).maybeSingle(),
      supabase
        .from('orders')
        .select('id, status, code, guest_name, guest_phone, note, total, created_at, ready_at, pickup_at, prep_min, reason, cancelled_by, finished_at, order_items(name, qty, unit_price, options)')
        .eq('place_id', placeId)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);
    setSettings((prev) => ({
      enabled: !!vd?.orders_enabled,
      paused: !!vd?.orders_paused,
      prep: vd?.orders_prep_min ?? 15,
      // Nie nadpisuj numeru, który właściciel właśnie wpisuje.
      smsPhone: prev?.smsPhone ?? os?.sms_phone ?? '',
    }));
    setOrders((rows ?? []) as Row[]);
  }, [supabase, placeId]);

  useEffect(() => { load(); }, [load]);

  // Na żywo + zapas co 15 s + zegar do odliczania.
  useEffect(() => {
    if (!placeId) return;
    const channel = supabase
      .channel(`orders-${placeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `place_id=eq.${placeId}` }, () => load())
      .subscribe();
    const poll = setInterval(load, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { supabase.removeChannel(channel); clearInterval(poll); clearInterval(tick); };
  }, [supabase, placeId, load]);

  const fresh = orders.filter((o) => o.status === 'new');
  // Przyjęte na godzinę czekają w „Na później”, aż przyjdzie pora zacząć; potem idą do „W przygotowaniu”.
  const later = orders.filter((o) => o.status === 'accepted' && o.pickup_at && startAt(o) > now).sort((a, b) => startAt(a) - startAt(b));
  const preparing = orders.filter((o) => o.status === 'accepted' && !later.includes(o));
  const dueIds = preparing.filter((o) => o.pickup_at).map((o) => o.id).join(',');
  const started = useRef(new Set<string>());
  const ready = orders.filter((o) => o.status === 'ready');
  const finished = orders.filter((o) => !['new', 'accepted', 'ready'].includes(o.status));

  // Dźwięk w pętli, dopóki są nowe zamówienia. Przeglądarka gra dopiero po kliknięciu („Włącz dźwięk”).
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
  useEffect(() => {
    if (!sound || fresh.length === 0) return;
    beep();
    const loop = setInterval(beep, 2500);
    return () => clearInterval(loop);
  }, [sound, fresh.length, beep]);
  // Pora zacząć zamówienie na godzinę: jeden sygnał na zamówienie (nie w pętli jak nowe).
  useEffect(() => {
    const due = dueIds ? dueIds.split(',') : [];
    const newlyDue = due.filter((id) => !started.current.has(id));
    newlyDue.forEach((id) => started.current.add(id));
    if (sound && newlyDue.length) beep();
  }, [dueIds, sound, beep]);
  useEffect(() => {
    document.title = fresh.length ? `(${fresh.length}) Nowe zamówienie · Spoot` : 'Zamówienia · Spoot';
  }, [fresh.length]);

  async function enableSound() {
    audio.current ??= new AudioContext();
    await audio.current.resume();
    setSound(true);
    beep();
  }

  async function act(id: string, op: Op, extra: Record<string, unknown> = {}) {
    setBusy(id);
    setError(null);
    const { data: { session } } = await supabase.auth.getSession();
    const r = await callOrders({ action: 'venue', op, order_id: id, ...extra }, session?.access_token);
    setBusy(null);
    setReasonFor(null);
    if (!r.ok) setError(r.error);
    load();
  }

  async function saveSettings(patch: Partial<Settings>) {
    if (!placeId || !settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    const writes: PromiseLike<{ error: unknown }>[] = [];
    if ('paused' in patch || 'prep' in patch) {
      const { data: { session } } = await supabase.auth.getSession();
      writes.push(callOrders({ action: 'venue', op: 'settings', place_id: placeId, paused: next.paused, prep_min: next.prep }, session?.access_token)
        .then((r) => ({ error: r.ok ? null : r.error })));
    }
    if ('smsPhone' in patch) {
      const digits = next.smsPhone.replace(/[\s()-]/g, '').replace(/^(\+|00)/, '');
      const msisdn = digits.length === 9 ? `48${digits}` : digits;
      if (next.smsPhone.trim() && !/^48\d{9}$/.test(msisdn)) {
        setError('Podaj polski numer komórki, np. 600 123 456.');
        return;
      }
      writes.push(supabase.from('order_settings').upsert({ place_id: placeId, sms_phone: next.smsPhone.trim() || null, updated_at: new Date().toISOString() }));
    }
    const results = await Promise.all(writes);
    if (results.some((r) => r.error)) setError('Nie udało się zapisać ustawień. Spróbuj jeszcze raz.');
  }

  if (loading || (placeId && !settings)) return <Loading />;

  if (!settings?.enabled) {
    return (
      <>
        <PageHeader eyebrow={place?.name?.toUpperCase() ?? ''} title="Zamówienia" />
        <Card>
          <CardTitle>Zamówienia na odbiór — wkrótce</CardTitle>
          <p className="mt-2 text-spoot-ink2">
            Goście zamawiają z Twojej karty w Spoot i odbierają przy kasie, bez prowizji od zamówień. Testujemy to teraz w kilku lokalach.
            Chcesz dołączyć? Napisz na <a className="font-bold underline" href="mailto:info@spootme.pl">info@spootme.pl</a>.
          </p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow={place?.name?.toUpperCase() ?? ''} title="Zamówienia" sub="Odbiór osobisty, płatność w lokalu.">
        {sound ? (
          <span className="inline-flex h-11 items-center gap-2 rounded-2xl bg-spoot-card px-3.5 font-display text-[13px] font-bold">Dźwięk włączony</span>
        ) : (
          <Btn onClick={enableSound}>Włącz dźwięk</Btn>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={!settings.paused}
          onClick={() => saveSettings({ paused: !settings.paused })}
          className={`inline-flex h-11 items-center gap-2.5 rounded-2xl px-3.5 font-display text-[13px] font-bold ${settings.paused ? 'bg-spoot-card text-spoot-ink' : 'bg-spoot-green text-white'}`}
        >
          {settings.paused ? 'Zamówienia wstrzymane' : 'Przyjmujemy zamówienia'}
          <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full p-0.5 ${settings.paused ? 'justify-start bg-spoot-chip' : 'justify-end bg-white/30'}`}>
            <span className="h-5 w-5 rounded-full bg-white" />
          </span>
        </button>
      </PageHeader>

      {!sound && fresh.length > 0 && (
        <div role="alert" className="rounded-2xl bg-spoot-tint p-4 font-display font-bold">Masz nowe zamówienie. Włącz dźwięk, żeby słyszeć kolejne.</div>
      )}
      {error && <div role="alert" className="rounded-2xl border-[1.5px] border-spoot-danger p-4 text-spoot-danger">{error}</div>}

      <section aria-label="Nowe zamówienia" className="flex flex-col gap-3">
        <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">NOWE · {fresh.length}</h2>
        {fresh.length === 0 && <p className="text-spoot-ink2">Brak nowych zamówień. Ta strona sama pokaże nowe i zadzwoni.</p>}
        {fresh.map((o) => {
          const left = Math.max(0, Math.floor((Date.parse(o.created_at) + ACCEPT_MS - now) / 1000));
          return (
            <article key={o.id} className="flex flex-wrap gap-x-8 gap-y-5 rounded-2xl border-2 border-spoot-orange bg-spoot-tint p-5">
              <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-full bg-spoot-orange px-2 py-0.5 font-display text-[11px] font-extrabold tracking-[0.5px]">NOWE</span>
                  {o.pickup_at && <span className="rounded-full bg-spoot-ink px-2 py-0.5 font-display text-[11px] font-extrabold tracking-[0.5px] text-white">NA {warsawTime(o.pickup_at)}</span>}
                  <span className="font-display text-[13px] font-bold">{warsawTime(o.created_at)} · zostało {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
                </div>
                <OrderHead o={o} big />
                <Items o={o} />
              </div>
              <div className="flex flex-[1_1_300px] flex-col gap-2.5">
                <span className="font-display font-bold">{o.pickup_at ? `Odbiór o ${warsawTime(o.pickup_at)}. Ile zajmie zrobienie?` : 'Gotowe za:'}</span>
                <div className="flex flex-wrap gap-2">
                  {PREP_TIMES.map((m) => (
                    <Btn key={m} disabled={busy === o.id} onClick={() => act(o.id, 'accept', { prep_min: m })} className="min-w-16">{m} min</Btn>
                  ))}
                </div>
                <span className="text-[13px] text-spoot-ink2">
                  {o.pickup_at
                    ? 'Kliknięcie czasu przyjmuje zamówienie. Przypomnimy, kiedy zacząć robić.'
                    : 'Kliknięcie czasu przyjmuje zamówienie. Gość dostanie SMS-a z godziną.'}
                </span>
                <ReasonPicker open={reasonFor?.id === o.id} label="Odrzuć…" busy={busy === o.id}
                  onOpen={() => setReasonFor({ id: o.id, op: 'reject' })} onClose={() => setReasonFor(null)}
                  onPick={(reason) => act(o.id, 'reject', { reason })} />
              </div>
            </article>
          );
        })}
      </section>

      {later.length > 0 && (
        <section aria-label="Na później" className="flex flex-col gap-3">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">NA PÓŹNIEJ · {later.length}</h2>
          {later.map((o) => (
            <article key={o.id} className="flex flex-col gap-2 rounded-2xl bg-spoot-card px-[18px] py-4">
              <OrderHead o={o} right={`Na ${warsawTime(o.ready_at!)} · zacznij o ${warsawTime(new Date(startAt(o)).toISOString())}`} />
              <Items o={o} compact />
              <div className="mt-1 flex flex-wrap gap-2">
                <Btn variant="ghost" disabled={busy === o.id} onClick={() => act(o.id, 'ready')}>Już gotowe</Btn>
                <ReasonPicker open={reasonFor?.id === o.id} label="Anuluj…" busy={busy === o.id} ghost
                  onOpen={() => setReasonFor({ id: o.id, op: 'cancel' })} onClose={() => setReasonFor(null)}
                  onPick={(reason) => act(o.id, 'cancel', { reason })} />
              </div>
            </article>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-6">
        <section aria-label="W przygotowaniu" className="flex min-w-0 flex-[1_1_340px] flex-col gap-3">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">W PRZYGOTOWANIU · {preparing.length}</h2>
          {preparing.map((o) => (
            <article key={o.id} className={`flex flex-col gap-2 rounded-2xl px-[18px] py-4 ${o.pickup_at ? 'border-2 border-spoot-orange bg-spoot-tint' : 'bg-spoot-card'}`}>
              {o.pickup_at && <span className="self-start rounded-full bg-spoot-orange px-2 py-0.5 font-display text-[11px] font-extrabold tracking-[0.5px]">ZACZNIJ TERAZ</span>}
              <OrderHead o={o} right={o.ready_at ? `${o.pickup_at ? 'Na' : 'Gotowe o'} ${warsawTime(o.ready_at)}` : undefined} />
              <Items o={o} compact />
              <div className="mt-1 flex flex-wrap gap-2">
                <Btn disabled={busy === o.id} onClick={() => act(o.id, 'ready')}>Gotowe do odbioru</Btn>
                <Btn variant="ghost" disabled={busy === o.id} onClick={() => act(o.id, 'picked_up')}>Już odebrane</Btn>
                <ReasonPicker open={reasonFor?.id === o.id} label="Anuluj…" busy={busy === o.id} ghost
                  onOpen={() => setReasonFor({ id: o.id, op: 'cancel' })} onClose={() => setReasonFor(null)}
                  onPick={(reason) => act(o.id, 'cancel', { reason })} />
              </div>
            </article>
          ))}
        </section>

        <section aria-label="Gotowe do odbioru" className="flex min-w-0 flex-[1_1_340px] flex-col gap-3">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">GOTOWE · {ready.length}</h2>
          {ready.map((o) => (
            <article key={o.id} className="flex flex-col gap-2 rounded-2xl bg-spoot-card px-[18px] py-4">
              <OrderHead o={o} right={o.pickup_at && o.ready_at ? `Odbiór o ${warsawTime(o.ready_at)}` : 'Czeka przy kasie'} />
              <Items o={o} compact />
              <div className="mt-1 flex flex-wrap gap-2">
                <Btn disabled={busy === o.id} onClick={() => act(o.id, 'picked_up')}>Odebrane</Btn>
                {(!o.ready_at || Date.parse(o.ready_at) <= now) && (
                  <Btn variant="outline" disabled={busy === o.id} onClick={() => { if (window.confirm('Oznaczyć jako nieodebrane? Po dwóch takich zamówieniach numer gościa nie może zamawiać.')) act(o.id, 'no_show'); }}>Nie odebrano</Btn>
                )}
                <ReasonPicker open={reasonFor?.id === o.id} label="Anuluj…" busy={busy === o.id} ghost
                  onOpen={() => setReasonFor({ id: o.id, op: 'cancel' })} onClose={() => setReasonFor(null)}
                  onPick={(reason) => act(o.id, 'cancel', { reason })} />
              </div>
            </article>
          ))}
          {ready.length > 0 && <p className="text-[13px] text-spoot-ink2">„Nie odebrano” liczy się gościowi. „Anuluj” nie.</p>}
        </section>
      </div>

      {finished.length > 0 && (
        <section aria-label="Zakończone" className="flex flex-col gap-3">
          <h2 className="font-display text-[11px] font-bold tracking-[1.2px]">OSTATNIE ZAKOŃCZONE · {finished.length}</h2>
          <div className="overflow-x-auto rounded-2xl bg-spoot-card">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="text-left font-display text-[11px] font-bold tracking-[0.5px]">
                  <th scope="col" className="px-[18px] py-3">KOD</th>
                  <th scope="col" className="px-2 py-3">GOŚĆ</th>
                  <th scope="col" className="px-2 py-3">KWOTA</th>
                  <th scope="col" className="px-2 py-3">JAK SIĘ SKOŃCZYŁO</th>
                  <th scope="col" className="py-3 pl-2 pr-[18px]">GODZ.</th>
                </tr>
              </thead>
              <tbody>
                {finished.map((o) => (
                  <tr key={o.id} className="border-t border-spoot-line">
                    <td className="px-[18px] py-3 font-display font-bold">{o.code}</td>
                    <td className="px-2 py-3">{o.guest_name}</td>
                    <td className="px-2 py-3">{zl(Number(o.total))}</td>
                    <td className="px-2 py-3">
                      {o.status === 'cancelled' ? `Anulowane przez ${o.cancelled_by === 'guest' ? 'gościa' : 'lokal'}` : FINISHED_LABEL[o.status]}
                      {o.reason && o.status !== 'expired' ? `: ${o.reason.toLowerCase()}` : ''}
                    </td>
                    <td className="py-3 pl-2 pr-[18px]">{warsawTime(o.finished_at ?? o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Card>
        <CardTitle>Ustawienia zamówień</CardTitle>
        <div className="mt-4 flex flex-wrap gap-4">
          <label className={`${labelCls} flex-[1_1_220px]`}>
            Domyślny czas przygotowania
            <select className={inputCls} value={settings.prep} onChange={(e) => saveSettings({ prep: Number(e.target.value) })}>
              {PREP_TIMES.map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <label className={`${labelCls} flex-[1_1_220px]`}>
            Numer do SMS-ów o nowych zamówieniach
            <span className="flex gap-2">
              <input className={inputCls} type="tel" inputMode="tel" placeholder="600 123 456" value={settings.smsPhone}
                onChange={(e) => setSettings({ ...settings, smsPhone: e.target.value })} />
              <Btn variant="outline" onClick={() => saveSettings({ smsPhone: settings.smsPhone })}>Zapisz</Btn>
            </span>
          </label>
        </div>
        <p className="mt-3 text-[13px] text-spoot-ink2">SMS przychodzi przy każdym nowym zamówieniu, nawet gdy ta strona jest zamknięta.</p>
        {!settings.smsPhone.trim() && (
          <p role="alert" className="mt-2 font-display text-[13px] font-bold text-spoot-danger">Bez numeru nie dostaniesz SMS-a o zamówieniu — tylko dźwięk na tej stronie, gdy jest otwarta.</p>
        )}
      </Card>
    </>
  );
}

function OrderHead({ o, big, right }: { o: Row; big?: boolean; right?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
      <span className={`font-display font-extrabold ${big ? 'text-[28px] leading-[34px] tracking-[3px]' : 'text-xl tracking-[2px]'}`}>{o.code}</span>
      <span className="grow">{o.guest_name} · <a className="underline underline-offset-4" href={`tel:+${o.guest_phone}`}>{phoneLabel(o.guest_phone)}</a></span>
      {right && <span className="font-display text-sm font-bold">{right}</span>}
    </div>
  );
}

function Items({ o, compact }: { o: Row; compact?: boolean }) {
  return (
    <div className="flex flex-col">
      {o.order_items.map((it, i) => (
        <div key={i} className={`flex items-center justify-between gap-3 border-b border-spoot-line ${compact ? 'py-1' : 'py-1.5'}`}>
          <span className="flex flex-col">
            <span><b>{it.qty} ×</b> {it.name}</span>
            {it.options.length > 0 && <b className="text-sm">{it.options.map((x) => x.option.toLowerCase()).join(' · ')}</b>}
          </span>
          <span className="whitespace-nowrap font-display font-bold">{zl(Number(it.unit_price) * it.qty)}</span>
        </div>
      ))}
      {o.note && <span className="mt-2"><b>Uwagi:</b> {o.note}</span>}
      <span className="mt-2 font-display font-bold">Razem {zl(Number(o.total))} · płatność przy odbiorze</span>
    </div>
  );
}

function ReasonPicker({ open, label, busy, ghost, onOpen, onClose, onPick }: {
  open: boolean; label: string; busy: boolean; ghost?: boolean; onOpen: () => void; onClose: () => void; onPick: (reason: string) => void;
}) {
  if (!open) {
    return <Btn variant={ghost ? 'ghost' : 'danger'} disabled={busy} onClick={onOpen} className={ghost ? '' : 'self-start border-[1.5px] border-spoot-danger'}>{label}</Btn>;
  }
  return (
    <div role="group" aria-label="Powód" className="flex w-full flex-wrap items-center gap-2">
      <span className="font-display text-[13px] font-bold">Powód (gość dostanie SMS-a):</span>
      {VENUE_REASONS.map((r) => (
        <Btn key={r} size="sm" variant="outline" disabled={busy} onClick={() => onPick(r)}>{r}</Btn>
      ))}
      <Btn size="sm" variant="ghost" onClick={onClose}>Wróć</Btn>
    </div>
  );
}
