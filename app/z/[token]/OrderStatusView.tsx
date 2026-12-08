'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { Wordmark } from '@/components/SpootLogo';
import { StoreLink } from '@/components/AppBridge';
import { callOrders, warsawTime, zl, type OrderItemRow, type OrderStatus } from '@/lib/order';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CARD = '#eae5de';
const CHIP = '#d3cdc5';
const HAIR = 'rgba(3,39,26,0.15)';
const MANROPE = 'var(--font-manrope), sans-serif';
const APP_STORE_URL = 'https://apps.apple.com/pl/app/id6822473524';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.spoot.app';
const POLL_MS = 5000;

type Order = {
  status: OrderStatus;
  code: string;
  guest_name: string;
  total: number;
  note: string | null;
  created_at: string;
  ready_at: string | null;
  /** Godzina odbioru wybrana w koszyku; null = jak najszybciej. */
  pickup_at: string | null;
  finished_at: string | null;
  reason: string | null;
  cancelled_by: 'guest' | 'venue' | null;
  expires_at: string;
  phone: string | null;
  order_items: OrderItemRow[];
  places: { name: string; address: string | null; slug: string | null } | null;
};

const FINAL: OrderStatus[] = ['picked_up', 'no_show', 'rejected', 'expired', 'cancelled', 'closed'];
const LEVEL: Partial<Record<OrderStatus, number>> = { new: 1, accepted: 2, ready: 3, picked_up: 3 };

export function OrderStatusView({ token }: { token: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const r = await callOrders<Order>({ action: 'get', token });
    if (r.ok) { setOrder(r.data); setError(null); } else if (r.status === 404) setError(r.error);
  }, [token]);

  useEffect(() => { load(); }, [load]);
  const done = order ? FINAL.includes(order.status) : false;
  useEffect(() => {
    if (done) return;
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(poll); clearInterval(tick); window.removeEventListener('focus', onFocus); };
  }, [done, load]);

  async function cancel() {
    if (!window.confirm('Anulować zamówienie?')) return;
    setBusy(true);
    const r = await callOrders({ action: 'cancel', token });
    setBusy(false);
    if (!r.ok) window.alert(r.error);
    load();
  }

  if (error) {
    return (
      <div style={st.column}>
        <Header />
        <h1 style={st.h1}>Nie ma takiego zamówienia</h1>
        <p style={st.p}>Sprawdź link z SMS-a.</p>
      </div>
    );
  }
  if (!order) return <div style={st.column}><Header /><p role="status" style={st.p}>Wczytuję zamówienie…</p></div>;

  const place = order.places?.name ?? 'Lokal';
  const level = LEVEL[order.status] ?? 0;
  const left = Math.max(0, Math.floor((Date.parse(order.expires_at) - now) / 1000));
  const tel = order.phone ? `tel:${order.phone.replace(/\s/g, '')}` : null;
  const lost = order.status === 'rejected' || order.status === 'expired' || (order.status === 'cancelled' && order.cancelled_by === 'venue');

  return (
    <div style={st.column}>
      <Header />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={st.eyebrow}>ZAMÓWIENIE · {place.toUpperCase()}</span>
        <span style={{ fontSize: 13, color: INK2 }}>
          Złożone o {warsawTime(order.created_at)} · {order.pickup_at ? `odbiór o ${warsawTime(order.ready_at ?? order.pickup_at)}` : 'odbiór osobisty'}
        </span>
      </div>

      {level > 0 && (
        <ol aria-label="Postęp zamówienia" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          {['Wysłane', 'Przyjęte', 'Gotowe'].map((label, i) => (
            <li key={label} aria-current={i === level - 1 ? 'step' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span aria-hidden="true" style={{ height: 6, borderRadius: 999, background: i < level ? GREEN : CHIP }} />
              <span style={{ fontFamily: MANROPE, fontWeight: i < level ? 700 : 600, fontSize: 12, color: i < level ? INK : INK2 }}>{label}</span>
            </li>
          ))}
        </ol>
      )}

      <section aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {order.status === 'new' && (
          <>
            <h1 style={st.h1}>Czekamy, aż lokal przyjmie zamówienie{order.pickup_at ? ` na ${warsawTime(order.pickup_at)}` : ''}</h1>
            <p style={st.p}>Lokal ma na to 7 minut. Jeśli nie odpowie, zamówienie przepadnie, a my wyślemy Ci SMS-a.</p>
            <span style={{ alignSelf: 'flex-start', padding: '6px 12px', borderRadius: 999, background: CARD, fontFamily: MANROPE, fontWeight: 700, fontSize: 13 }}>
              Zostało {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            </span>
            <button type="button" onClick={cancel} disabled={busy} style={st.secondary}>Anuluj zamówienie</button>
          </>
        )}
        {(order.status === 'accepted' || order.status === 'ready') && (
          <>
            <h1 style={st.h1}>{order.status === 'ready' ? 'Gotowe do odbioru' : `Przyjęte. Gotowe około ${order.ready_at ? warsawTime(order.ready_at) : ''}`}</h1>
            <p style={st.p}>Przy kasie podaj kod i imię. Płacisz na miejscu.</p>
            <div style={{ padding: '18px 20px', borderRadius: 24, background: order.status === 'ready' ? INK : CARD, color: order.status === 'ready' ? '#fff' : INK, display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ ...st.eyebrow, color: 'inherit', opacity: 0.85 }}>KOD ODBIORU</span>
                <span style={{ fontFamily: MANROPE, fontWeight: 800, fontSize: 44, lineHeight: '52px', letterSpacing: 6 }}>{order.code}</span>
              </div>
              <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 18 }}>{order.guest_name}</span>
            </div>
          </>
        )}
        {order.status === 'picked_up' && (
          <>
            <h1 style={st.h1}>Smacznego!</h1>
            {order.finished_at && <p style={st.p}>Zamówienie odebrane o {warsawTime(order.finished_at)}.</p>}
            <div style={{ padding: 20, borderRadius: 24, background: GREEN, color: '#fff', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 20, lineHeight: '26px' }}>Jak smakowało?</span>
              <span style={{ fontSize: 14, lineHeight: '20px', color: 'rgba(255,255,255,0.9)' }}>Oceń dania w skali 1–10 w aplikacji Spoot. Twoje oceny pomogą innym wybrać, co zamówić.</span>
              <StoreLink appStoreUrl={APP_STORE_URL} playUrl={PLAY_URL} style={{ ...st.primary, background: '#fff', color: INK, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                Oceń w aplikacji Spoot
              </StoreLink>
            </div>
          </>
        )}
        {lost && (
          <>
            <h1 style={st.h1}>Lokal nie przyjmie teraz zamówienia</h1>
            <p style={st.p}>{order.reason ? `Powód: ${order.reason.toLowerCase()}. ` : ''}Nic nie płacisz.</p>
          </>
        )}
        {order.status === 'cancelled' && order.cancelled_by === 'guest' && <h1 style={st.h1}>Zamówienie anulowane</h1>}
        {order.status === 'no_show' && <h1 style={st.h1}>Zamówienie nie zostało odebrane</h1>}
        {order.status === 'closed' && <h1 style={st.h1}>Zamówienie zakończone</h1>}
        {(done || lost) && order.places?.slug && (
          <Link href={`/place/${order.places.slug}/menu`} style={{ ...st.secondary, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Wróć do karty</Link>
        )}
      </section>

      {!done && (
        <section aria-label="Gdzie odebrać" style={{ padding: '14px 16px', borderRadius: 16, background: CARD, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{place}</span>
            {order.places?.address && <span style={{ fontSize: 13, color: INK2 }}>{order.places.address}</span>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {order.places?.address && (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place}, ${order.places.address}`)}`} style={st.chipBtn}>Prowadź</a>
            )}
            {tel && <a href={tel} style={st.chipBtn}>Zadzwoń</a>}
          </div>
        </section>
      )}
      {(order.status === 'accepted' || order.status === 'ready') && (
        <p style={{ ...st.p, fontSize: 13 }}>Rezygnujesz albo się spóźnisz? {tel ? <a href={tel} style={{ color: GREEN, fontWeight: 700 }}>Zadzwoń do lokalu</a> : 'Zadzwoń do lokalu'}.</p>
      )}

      <section aria-label="Co zamówione" style={{ padding: '4px 16px 14px', borderRadius: 16, border: `1px solid ${HAIR}`, display: 'flex', flexDirection: 'column' }}>
        {order.order_items.map((it, i) => (
          <div key={i} style={{ minHeight: 40, padding: '6px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: `1px solid ${HAIR}` }}>
            <span style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 15 }}>{it.qty} × {it.name}</span>
              {it.options.length > 0 && <span style={{ fontSize: 13, color: INK2 }}>{it.options.map((o) => o.option).join(' · ')}</span>}
            </span>
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap' }}>{zl(Number(it.unit_price) * it.qty)}</span>
          </div>
        ))}
        {order.note && <span style={{ marginTop: 10, fontSize: 13, color: INK2 }}>Uwagi: {order.note}</span>}
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>Razem · płacisz w lokalu</span>
          <span style={{ fontFamily: MANROPE, fontWeight: 800, fontSize: 18 }}>{zl(Number(order.total))}</span>
        </div>
      </section>

      {!done && <p style={{ ...st.p, fontSize: 12 }}>Ta strona odświeża się sama. Link do niej jest też w SMS-ie.</p>}
    </div>
  );
}

function Header() {
  return (
    <header style={{ height: 56, display: 'flex', alignItems: 'center' }}>
      <Link href="/" aria-label="Spoot — strona główna" style={{ display: 'flex' }}><Wordmark size={22} /></Link>
    </header>
  );
}

const st: Record<string, CSSProperties> = {
  column: { maxWidth: 480, margin: '0 auto', padding: '0 16px 40px', display: 'flex', flexDirection: 'column', gap: 16 },
  eyebrow: { fontFamily: MANROPE, fontWeight: 700, fontSize: 11, lineHeight: '16px', letterSpacing: 1.2, color: INK2 },
  h1: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 26, lineHeight: '32px', letterSpacing: -0.3 },
  p: { margin: 0, fontSize: 15, lineHeight: '22px', color: INK2 },
  primary: { height: 48, borderRadius: 16, border: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 15 },
  secondary: { height: 48, borderRadius: 16, border: `1.5px solid ${INK}`, background: 'transparent', color: INK, fontFamily: MANROPE, fontWeight: 700, fontSize: 15, cursor: 'pointer' },
  chipBtn: { flex: '1 1 0', height: 44, borderRadius: 12, background: CHIP, color: INK, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 14 },
};
