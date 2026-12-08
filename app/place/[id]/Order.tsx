'use client';

// Zamawianie na odbiór z karty lokalu (projekt: repo Spoot, docs/superpowers/specs/2026-12-01-zamowienia-na-odbior-design.md).
// Koszyk żyje w przeglądarce (7 dni, osobno dla lokalu), numer potwierdzony kodem SMS — 90 dni.
// Cenę i tak liczy serwer (funkcja `orders`); tu tylko pokazujemy.

import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { callOrders, MAX_TOTAL, pickupSlots, unitPrice, warsawTime, zl, type Ordering } from '@/lib/order';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CREAM = '#fdf5ec';
const CARD = '#eae5de';
const CHIP = '#d3cdc5';
const INPUT = '#fffcf8';
const HAIR = 'rgba(3,39,26,0.15)';
const DANGER = '#b3261e';
const MANROPE = 'var(--font-manrope), sans-serif';
const CART_DAYS = 7;
const PHONE_KEY = 'spoot_order_phone';
const NAME_KEY = 'spoot_order_name';

export type Dish = { id: string; name: string; description?: string | null };
type Line = { key: string; itemId: string; name: string; qty: number; options: string[] };
type Ctx = { ordering: Ordering; qtyOf: (id: string) => number; add: (d: Dish) => void; dec: (id: string) => void };

const OrderCtx = createContext<Ctx | null>(null);

const storage = {
  get<T>(key: string): T | null {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
  },
  set(key: string, value: unknown) {
    try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* tryb prywatny */ }
  },
};

const plural = (n: number) => (n === 1 ? 'pozycja' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'pozycje' : 'pozycji');

/** Opakowuje kartę: baner nad nią, przyciski „+” przy daniach (AddButton), pasek koszyka, wybory i koszyk. */
export function OrderProvider({ ordering, place, children }: { ordering: Ordering; place: { name: string; address: string | null }; children: ReactNode }) {
  const cartKey = `spoot_cart_${ordering.placeId}`;
  const [lines, setLines] = useState<Line[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [picking, setPicking] = useState<Dish | null>(null);
  const [checkout, setCheckout] = useState(false);

  // Zapamiętany koszyk: tylko dania i opcje, które wciąż są w karcie (cena zawsze z aktualnej karty).
  useEffect(() => {
    // Link testowy (#sesja=<token>): numer potwierdzony bez SMS-a. Token i tak sprawdza serwer; hash nie trafia do logów.
    const test = window.location.hash.match(/sesja=([\w-]{20,})/);
    if (test) {
      storage.set(PHONE_KEY, { session: test[1], phone: 'numer testowy' });
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    const saved = storage.get<{ at: number; lines: Line[] }>(cartKey);
    if (saved && Date.now() - saved.at < CART_DAYS * 86_400_000) {
      setLines(saved.lines.filter((l) => {
        const item = ordering.items[l.itemId];
        if (!item) return false;
        const allowed = item.groups.flatMap((g) => (ordering.groups[g]?.options ?? []).filter((o) => o.is_available).map((o) => o.id));
        return l.options.every((o) => allowed.includes(o));
      }));
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (loaded) storage.set(cartKey, lines.length ? { at: Date.now(), lines } : null);
  }, [loaded, lines, cartKey]);

  const addLine = (dish: Dish, options: string[], qty = 1) => {
    const key = `${dish.id}|${[...options].sort().join(',')}`;
    setLines((prev) => {
      const hit = prev.find((l) => l.key === key);
      if (hit) return prev.map((l) => (l === hit ? { ...l, qty: Math.min(20, l.qty + qty) } : l));
      return [...prev, { key, itemId: dish.id, name: dish.name, qty, options }];
    });
  };
  const setQty = (key: string, qty: number) =>
    setLines((prev) => (qty <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, qty: Math.min(20, qty) } : l))));

  const ctx: Ctx = {
    ordering,
    qtyOf: (id) => lines.filter((l) => l.itemId === id).reduce((n, l) => n + l.qty, 0),
    add: (d) => (ordering.items[d.id]?.groups.length ? setPicking(d) : addLine(d, [])),
    dec: (id) => {
      const last = [...lines].reverse().find((l) => l.itemId === id);
      if (last) setQty(last.key, last.qty - 1);
    },
  };

  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + unitPrice(ordering, l.itemId, l.options) * l.qty, 0);

  return (
    <OrderCtx.Provider value={ctx}>
      <Banner ordering={ordering} />
      {children}
      {ordering.open && count > 0 && !checkout && (
        <button type="button" onClick={() => setCheckout(true)} style={st.cartBar}>
          <span style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16, lineHeight: '22px' }}>Koszyk</span>
            <span style={{ fontSize: 12, lineHeight: '16px', color: 'rgba(255,255,255,0.85)' }}>{count} {plural(count)} · odbiór ok. {ordering.prepMin} min</span>
          </span>
          <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 17 }}>{zl(total)}</span>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      )}
      {picking && (
        <OptionsSheet ordering={ordering} dish={picking} onClose={() => setPicking(null)} onAdd={(opts, qty) => { addLine(picking, opts, qty); setPicking(null); }} />
      )}
      {checkout && (
        <Checkout
          ordering={ordering}
          place={place}
          lines={lines}
          total={total}
          setQty={setQty}
          onClose={() => setCheckout(false)}
          onPlaced={() => { setLines([]); storage.set(cartKey, null); }}
        />
      )}
    </OrderCtx.Provider>
  );
}

function Banner({ ordering }: { ordering: Ordering }) {
  // Poza godzinami zawsze „zamknięte” — nawet gdy lokal ma też wstrzymane zamówienia.
  const [title, text] = ordering.closed
    ? [ordering.closed.title, ordering.closed.text]
    : ordering.open
      ? ['Zamów na odbiór', `Gotowe za ok. ${ordering.prepMin} min albo na wybraną godzinę · płacisz w lokalu`]
      : ['Zamówienia chwilowo wstrzymane', 'Lokal teraz nie przyjmuje zamówień przez Spoot. Zajrzyj później.'];
  return (
    <section aria-label="Zamawianie" style={{ marginBottom: 16, padding: '14px 16px', borderRadius: 16, background: CARD, display: 'flex', alignItems: 'center', gap: 12 }}>
      <span aria-hidden="true" style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 999, background: ordering.open ? INK : CHIP, color: ordering.open ? '#fff' : INK, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BagIcon />
      </span>
      <span style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16, lineHeight: '22px' }}>{title}</span>
        <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{text}</span>
      </span>
    </section>
  );
}

/** „+” przy daniu (albo licznik). Poza OrderProvider, przy daniu spoza zamawiania albo gdy lokal zamknięty — nic. */
export function AddButton({ dish, style }: { dish: Dish; style?: CSSProperties }) {
  const ctx = useContext(OrderCtx);
  if (!ctx || !ctx.ordering.open || !ctx.ordering.items[dish.id]) return null;
  const qty = ctx.qtyOf(dish.id);
  if (qty === 0) {
    return (
      <button type="button" onClick={() => ctx.add(dish)} aria-label={`Dodaj do koszyka: ${dish.name}`} style={{ ...st.round, ...style }}>
        <PlusIcon />
      </button>
    );
  }
  return (
    <span style={{ ...st.stepper, ...style }}>
      <button type="button" onClick={() => ctx.dec(dish.id)} aria-label={`O jedno mniej: ${dish.name}`} style={st.stepBtn}><MinusIcon /></button>
      <span aria-live="polite" style={{ minWidth: 16, textAlign: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{qty}</span>
      <button type="button" onClick={() => ctx.add(dish)} aria-label={`Jeszcze jedno: ${dish.name}`} style={st.stepBtn}><PlusIcon /></button>
    </span>
  );
}

function OptionsSheet({ ordering, dish, onClose, onAdd }: { ordering: Ordering; dish: Dish; onClose: () => void; onAdd: (opts: string[], qty: number) => void }) {
  const groups = (ordering.items[dish.id]?.groups ?? []).map((g) => ordering.groups[g]).filter(Boolean);
  // Domyślnie pierwsza dostępna opcja w grupach wymaganych z jednym wyborem (np. podanie „na zimno”).
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(groups.map((g) => [g.id, g.required && g.max_choices === 1 ? g.options.filter((o) => o.is_available).slice(0, 1).map((o) => o.id) : []])),
  );
  const [qty, setQty] = useState(1);
  useLockScroll();
  const all = Object.values(picked).flat();
  const missing = groups.find((g) => g.required && (picked[g.id]?.length ?? 0) === 0);
  const unit = unitPrice(ordering, dish.id, all);

  const toggle = (gid: string, oid: string, max: number) =>
    setPicked((prev) => {
      const cur = prev[gid] ?? [];
      // Jedna opcja: kliknięcie wybranej w grupie nieobowiązkowej ją odznacza.
      if (max === 1) return { ...prev, [gid]: cur.includes(oid) && !groups.find((g) => g.id === gid)?.required ? [] : [oid] };
      if (cur.includes(oid)) return { ...prev, [gid]: cur.filter((x) => x !== oid) };
      return cur.length >= max ? prev : { ...prev, [gid]: [...cur, oid] };
    });

  return (
    <div style={st.scrim} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${dish.name}: wybory`} onClick={(e) => e.stopPropagation()} style={st.sheet}>
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 999, background: 'rgba(3,39,26,0.25)' }} />
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h2 style={{ margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 20, lineHeight: '26px' }}>{dish.name}</h2>
            {dish.description && <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{dish.description}</span>}
            <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{zl(ordering.items[dish.id]?.price ?? 0)}</span>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Zamknij" style={{ ...st.round, background: CARD, color: INK }}><CloseIcon /></button>
        </div>

        {groups.map((g) => {
          const single = g.max_choices === 1;
          return (
            <fieldset key={g.id} style={{ margin: 0, padding: 0, border: 0 }}>
              <legend style={{ padding: 0, width: '100%', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ flexGrow: 1, fontFamily: MANROPE, fontWeight: 700, fontSize: 17 }}>{g.name}</span>
                <span style={st.pill}>{g.required ? 'Wymagane' : 'Opcjonalne'} · {single ? '1' : `do ${g.max_choices}`}</span>
              </legend>
              <div role={single ? 'radiogroup' : 'group'} aria-label={g.name} style={{ marginTop: 6, display: 'flex', flexDirection: 'column' }}>
                {g.options.map((o) => {
                  const on = (picked[g.id] ?? []).includes(o.id);
                  if (!o.is_available) {
                    return (
                      <div key={o.id} aria-disabled="true" style={{ ...st.optRow, color: INK2 }}>
                        <span aria-hidden="true" style={{ ...st.mark(single), border: '2px dashed rgba(3,39,26,0.45)' }} />
                        <span style={{ flexGrow: 1, fontSize: 15 }}>{o.name}</span>
                        <span style={{ fontSize: 13 }}>Dziś brak</span>
                      </div>
                    );
                  }
                  return (
                    <button key={o.id} type="button" role={single ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => toggle(g.id, o.id, g.max_choices)} style={st.optRow}>
                      <span aria-hidden="true" style={{ ...st.mark(single), ...(on ? (single ? { border: `7px solid ${INK}` } : { background: INK, color: '#fff', border: 0 }) : null) }}>
                        {on && !single && <CheckIcon />}
                      </span>
                      <span style={{ flexGrow: 1, fontSize: 15 }}>{o.name}</span>
                      {o.price_delta > 0 && <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 14 }}>+{zl(o.price_delta)}</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <div style={{ position: 'sticky', bottom: 0, background: CREAM, padding: '12px 0 0', borderTop: `1px solid ${HAIR}`, display: 'flex', gap: 10, alignItems: 'center' }}>
          <span style={{ ...st.stepper, background: CARD, color: INK, height: 52 }}>
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="O jedno mniej" style={{ ...st.stepBtn, color: INK }}><MinusIcon /></button>
            <span style={{ minWidth: 16, textAlign: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 16 }}>{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))} aria-label="Jeszcze jedno" style={{ ...st.stepBtn, color: INK }}><PlusIcon /></button>
          </span>
          <button type="button" disabled={!!missing} onClick={() => onAdd(all, qty)} style={{ ...st.primary, flexGrow: 1, opacity: missing ? 0.5 : 1 }}>
            {missing ? `Wybierz: ${missing.name.toLowerCase()}` : `Dodaj · ${zl(unit * qty)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function Checkout({ ordering, place, lines, total, setQty, onClose, onPlaced }: {
  ordering: Ordering; place: { name: string; address: string | null }; lines: Line[]; total: number;
  setQty: (key: string, qty: number) => void; onClose: () => void; onPlaced: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<{ session: string; phone: string } | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; token?: string } | null>(null);
  const [later, setLater] = useState(false);
  const [pickup, setPickup] = useState('');
  useLockScroll();
  // Liczone przy każdym renderze (godziny „uciekają”); wybraną zostawiamy na liście — serwer ma dla niej 15 min zapasu.
  const slots = pickupSlots(ordering.hours, ordering.prepMin);
  const pickupOptions = pickup && !slots.includes(pickup) ? [pickup, ...slots] : slots;

  useEffect(() => {
    setSaved(storage.get(PHONE_KEY));
    setName(storage.get<string>(NAME_KEY) ?? '');
  }, []);
  useEffect(() => { if (lines.length === 0) onClose(); }, [lines.length, onClose]);

  const optionLabel = useMemo(() => {
    const byId = new Map(Object.values(ordering.groups).flatMap((g) => g.options.map((o) => [o.id, o.name] as const)));
    return (ids: string[]) => ids.map((id) => byId.get(id)).filter(Boolean).join(' · ');
  }, [ordering.groups]);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const r = await callOrders({ action: 'send_code', phone });
    setBusy(false);
    if (!r.ok) return setError({ text: r.error });
    setCodeSent(true);
  }

  async function verify(value: string) {
    setCode(value);
    if (value.length !== 6) return;
    setBusy(true);
    setError(null);
    const r = await callOrders<{ session: string; phone: string }>({ action: 'verify_code', phone, code: value });
    setBusy(false);
    if (!r.ok) return setError({ text: r.error });
    storage.set(PHONE_KEY, r.data);
    setSaved(r.data);
    setCodeSent(false);
    setCode('');
  }

  async function place_() {
    if (!saved) return;
    setBusy(true);
    setError(null);
    storage.set(NAME_KEY, name.trim());
    const src = new URLSearchParams(window.location.search).get('src') === 'app' ? 'app' : 'web';
    const r = await callOrders<{ token: string }>({
      action: 'place', session: saved.session, place_id: ordering.placeId, name: name.trim(), note: note.trim(), lang: 'pl', source: src,
      pickup_at: later ? pickup : null,
      items: lines.map((l) => ({ item_id: l.itemId, qty: l.qty, options: l.options })),
    });
    if (r.ok) {
      onPlaced();
      router.push(`/z/${r.data.token}`);
      return;
    }
    setBusy(false);
    if (r.data.code === 'session') {
      storage.set(PHONE_KEY, null);
      setSaved(null);
    }
    if (r.data.code === 'pickup') {
      // Lista z serwera (jego zegar): najbliższa godzina nie wcześniej niż wybrana; brak godzin = już tylko „jak najszybciej”.
      const fresh = Array.isArray(r.data.slots) ? (r.data.slots as string[]) : [];
      setPickup(fresh.find((s) => s >= pickup) ?? fresh[0] ?? '');
      if (!fresh.length) setLater(false);
    }
    setError({ text: r.error, token: typeof r.data.token === 'string' ? r.data.token : undefined });
  }

  const overLimit = total > MAX_TOTAL;
  const canOrder = !!saved && name.trim().length > 0 && !busy && !overLimit && (!later || !!pickup);

  return (
    <div role="dialog" aria-modal="true" aria-label="Twoje zamówienie" style={st.page}>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '0 16px calc(32px + env(safe-area-inset-bottom))' }}>
        <header style={{ height: 56, display: 'flex', alignItems: 'center', gap: 4, marginLeft: -8 }}>
          <button type="button" onClick={onClose} aria-label="Wróć do karty" style={{ ...st.round, background: 'transparent', color: INK }}><BackIcon /></button>
          <h1 style={{ margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 18 }}>Twoje zamówienie</h1>
        </header>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 22, lineHeight: '28px' }}>{place.name}</span>
          {place.address && <span style={{ fontSize: 13, color: INK2 }}>{place.address}</span>}
        </div>

        <section aria-label="Dania" style={{ marginTop: 16, padding: '4px 16px', borderRadius: 16, background: CARD }}>
          {lines.map((l, i) => {
            const unit = unitPrice(ordering, l.itemId, l.options);
            const opts = optionLabel(l.options);
            return (
              <div key={l.key} style={{ minHeight: 64, padding: '8px 0', display: 'flex', alignItems: 'center', gap: 12, borderTop: i ? `1px solid ${HAIR}` : 'none' }}>
                <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontFamily: MANROPE, fontWeight: 600, fontSize: 15, lineHeight: '20px' }}>{l.name}</span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{opts ? `${opts} · ` : ''}{zl(unit)}</span>
                </div>
                <span style={{ ...st.stepper, background: CHIP, color: INK, height: 40 }}>
                  <button type="button" onClick={() => setQty(l.key, l.qty - 1)} aria-label={`O jedno mniej: ${l.name}`} style={{ ...st.stepBtn, width: 40, height: 40, color: INK }}><MinusIcon /></button>
                  <span style={{ minWidth: 14, textAlign: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{l.qty}</span>
                  <button type="button" onClick={() => setQty(l.key, l.qty + 1)} aria-label={`Jeszcze jedno: ${l.name}`} style={{ ...st.stepBtn, width: 40, height: 40, color: INK }}><PlusIcon /></button>
                </span>
                <span style={{ flexShrink: 0, minWidth: 56, textAlign: 'right', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{zl(unit * l.qty)}</span>
              </div>
            );
          })}
        </section>
        <button type="button" onClick={onClose} style={st.link}>+ Dodaj coś jeszcze</button>

        <label style={{ ...st.label, marginTop: 12 }}>
          UWAGI DLA LOKALU
          <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Np. bez cukru" style={{ ...st.input, height: 'auto', minHeight: 64, padding: '10px 14px', resize: 'none' }} />
        </label>

        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {slots.length === 0 && !later ? (
            <Info title="Odbiór osobisty, jak najszybciej" text={`Gotowe ok. ${ordering.prepMin} min po przyjęciu przez lokal. Godzinę podamy na stronie zamówienia i w SMS-ie.`} />
          ) : (
            <fieldset style={{ margin: 0, padding: '4px 16px 12px', border: 0, borderRadius: 16, background: CARD }}>
              <legend style={{ float: 'left', width: '100%', padding: '10px 0 2px', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>Odbiór osobisty</legend>
              <div role="radiogroup" aria-label="Kiedy odbiór" style={{ clear: 'both', display: 'flex', flexDirection: 'column' }}>
                {([
                  [false, 'Jak najszybciej', `Gotowe ok. ${ordering.prepMin} min po przyjęciu przez lokal`],
                  [true, 'Na godzinę', 'Dziś, o wybranej godzinie'],
                ] as const).map(([value, title, sub]) => (
                  <button key={title} type="button" role="radio" aria-checked={later === value}
                    onClick={() => {
                      setLater(value);
                      const now = pickupSlots(ordering.hours, ordering.prepMin); // świeża lista, nie z ostatniego renderu
                      if (value && !now.includes(pickup)) setPickup(now[0] ?? '');
                    }} style={st.optRow}>
                    <span aria-hidden="true" style={{ ...st.mark(true), ...(later === value ? { border: `7px solid ${INK}` } : null) }} />
                    <span style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', padding: '8px 0' }}>
                      <span style={{ fontSize: 15 }}>{title}</span>
                      <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              {later && (
                <label style={{ ...st.label, marginTop: 12 }}>
                  GODZINA ODBIORU
                  <select value={pickup} onChange={(e) => setPickup(e.target.value)} style={st.input}>
                    {pickupOptions.map((s) => <option key={s} value={s}>{warsawTime(s)}</option>)}
                  </select>
                </label>
              )}
            </fieldset>
          )}
          <Info title="Płacisz w lokalu przy odbiorze" text="Bez przedpłaty. W Spoot nic nie płacisz." />
        </div>

        <section aria-label="Twoje dane" style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 1.2, color: INK2 }}>TWOJE DANE</h2>
          <label style={st.label}>
            IMIĘ
            <input type="text" autoComplete="given-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} style={st.input} />
          </label>

          {saved ? (
            <div style={{ padding: '12px 16px', borderRadius: 12, background: CARD, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span aria-hidden="true" style={{ color: GREEN, display: 'flex' }}><CheckIcon size={20} /></span>
              <span style={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>{saved.phone}</span>
                <span style={{ fontSize: 13, color: INK2 }}>Numer potwierdzony</span>
              </span>
              <button type="button" onClick={() => { storage.set(PHONE_KEY, null); setSaved(null); }} style={{ ...st.link, marginTop: 0, textDecoration: 'underline' }}>Zmień</button>
            </div>
          ) : (
            <>
              <label style={st.label}>
                TELEFON
                <span style={{ display: 'flex', gap: 8 }}>
                  <span style={{ flexShrink: 0, height: 48, padding: '0 12px', borderRadius: 12, background: CARD, display: 'flex', alignItems: 'center', fontFamily: MANROPE, fontWeight: 700, fontSize: 15 }}>+48</span>
                  <input type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => { setPhone(e.target.value); setCodeSent(false); }} style={{ ...st.input, flexGrow: 1, minWidth: 0 }} />
                </span>
              </label>
              {codeSent ? (
                <label style={st.label}>
                  KOD Z SMS-A
                  <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy}
                    onChange={(e) => verify(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    style={{ ...st.input, height: 56, border: `1.5px solid ${INK}`, fontFamily: MANROPE, fontWeight: 700, fontSize: 24, letterSpacing: 10 }} />
                  <span style={{ fontSize: 13, fontWeight: 400, letterSpacing: 0, color: INK2, textTransform: 'none' }}>
                    Wysłaliśmy 6 cyfr SMS-em. <button type="button" onClick={sendCode} disabled={busy} style={{ ...st.link, display: 'inline', minHeight: 0, marginTop: 0, padding: 0, textDecoration: 'underline' }}>Wyślij jeszcze raz</button>
                  </span>
                </label>
              ) : (
                <>
                  <button type="button" onClick={sendCode} disabled={busy || phone.replace(/\D/g, '').length < 9} style={{ ...st.secondary, opacity: busy || phone.replace(/\D/g, '').length < 9 ? 0.5 : 1 }}>Wyślij kod SMS</button>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>Kod potwierdza, że numer jest Twój. Ta przeglądarka zapamięta go na 90 dni.</span>
                </>
              )}
            </>
          )}
        </section>

        <p style={{ margin: '16px 0 0', fontSize: 13, lineHeight: '18px', color: INK2 }}>
          Imię i numer telefonu dostanie tylko {place.name}, żeby móc się z Tobą skontaktować w sprawie zamówienia. Składając zamówienie, akceptujesz <a href="/regulamin" target="_blank" rel="noopener noreferrer" style={{ color: GREEN }}>regulamin</a>.
        </p>

        {error && (
          <div role="alert" style={{ marginTop: 16, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${DANGER}`, color: DANGER, fontSize: 14, lineHeight: '20px' }}>
            {error.text}
            {error.token && <> <a href={`/z/${error.token}`} style={{ color: DANGER, fontWeight: 700 }}>Zobacz zamówienie</a></>}
          </div>
        )}
        {overLimit && (
          <p role="alert" style={{ margin: '16px 0 0', fontSize: 14, color: DANGER }}>Przy płatności w lokalu zamówienie może mieć najwyżej {zl(MAX_TOTAL)}.</p>
        )}

        <div style={{ marginTop: 20, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 16 }}>Razem</span>
          <span style={{ fontFamily: MANROPE, fontWeight: 800, fontSize: 22 }}>{zl(total)}</span>
        </div>
        <button type="button" onClick={place_} disabled={!canOrder} style={{ ...st.primary, width: '100%', marginTop: 12, height: 56, opacity: canOrder ? 1 : 0.5 }}>
          {busy ? 'Wysyłam…' : `Zamów · ${zl(total)}`}
        </button>
        <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 12, color: INK2 }}>Sprzedawcą jest {place.name}. Spoot przekazuje zamówienie.</p>
      </div>
    </div>
  );
}

function Info({ title, text }: { title: string; text: string }) {
  return (
    <div style={{ padding: '14px 16px', borderRadius: 16, background: CARD, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontFamily: MANROPE, fontWeight: 700, fontSize: 15, lineHeight: '20px' }}>{title}</span>
      <span style={{ fontSize: 13, lineHeight: '18px', color: INK2 }}>{text}</span>
    </div>
  );
}

function useLockScroll() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
}

const icon = { 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const PlusIcon = () => <svg {...icon} width="18" height="18" viewBox="0 0 24 24" strokeWidth="2.4"><path d="M12 5v14M5 12h14" /></svg>;
const MinusIcon = () => <svg {...icon} width="18" height="18" viewBox="0 0 24 24" strokeWidth="2.4"><path d="M5 12h14" /></svg>;
const CloseIcon = () => <svg {...icon} width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.2"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const BackIcon = () => <svg {...icon} width="22" height="22" viewBox="0 0 24 24" strokeWidth="2.2"><path d="M15 5l-7 7 7 7" /></svg>;
const CheckIcon = ({ size = 14 }: { size?: number }) => <svg {...icon} width={size} height={size} viewBox="0 0 24 24" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
export const BagIcon = () => <svg {...icon} width="22" height="22" viewBox="0 0 24 24" strokeWidth="1.9"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></svg>;

const st = {
  round: { flexShrink: 0, width: 44, height: 44, borderRadius: 999, border: 0, background: INK, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 },
  stepper: { flexShrink: 0, height: 44, borderRadius: 999, background: INK, color: '#fff', display: 'inline-flex', alignItems: 'center' },
  stepBtn: { width: 44, height: 44, border: 0, borderRadius: 999, background: 'transparent', color: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 },
  cartBar: {
    position: 'fixed', left: 12, right: 12, bottom: 'calc(16px + env(safe-area-inset-bottom))', zIndex: 25, maxWidth: 456, margin: '0 auto',
    minHeight: 64, padding: '0 18px', boxSizing: 'border-box', borderRadius: 16, border: 0, background: INK, color: '#fff',
    display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 -4px 24px rgba(3,39,26,0.12)', cursor: 'pointer', font: 'inherit',
  },
  scrim: { position: 'fixed', inset: 0, zIndex: 45, background: 'rgba(3,39,26,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' },
  sheet: {
    width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto', boxSizing: 'border-box', background: CREAM, color: INK,
    borderRadius: '24px 24px 0 0', padding: '8px 16px calc(16px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 20,
  },
  page: { position: 'fixed', inset: 0, zIndex: 45, background: CREAM, color: INK, overflowY: 'auto' },
  pill: { padding: '2px 8px', borderRadius: 999, background: CARD, fontFamily: MANROPE, fontWeight: 700, fontSize: 11 },
  optRow: {
    minHeight: 48, padding: 0, border: 0, borderBottom: `1px solid ${HAIR}`, background: 'transparent', color: INK,
    display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', cursor: 'pointer', font: 'inherit',
  },
  mark: (round: boolean): CSSProperties => ({
    flexShrink: 0, width: 22, height: 22, boxSizing: 'border-box', borderRadius: round ? 999 : 6, border: `2px solid ${INK}`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }),
  primary: { height: 52, padding: '0 16px', borderRadius: 16, border: 0, background: INK, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 16, cursor: 'pointer' },
  secondary: { height: 48, borderRadius: 16, border: `1.5px solid ${INK}`, background: 'transparent', color: INK, fontFamily: MANROPE, fontWeight: 700, fontSize: 15, cursor: 'pointer' },
  link: { marginTop: 4, minHeight: 44, padding: 0, border: 0, background: 'none', color: GREEN, fontFamily: MANROPE, fontWeight: 700, fontSize: 14, cursor: 'pointer' },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontFamily: MANROPE, fontWeight: 700, fontSize: 11, letterSpacing: 0.5 },
  input: {
    boxSizing: 'border-box', width: '100%', height: 48, padding: '0 14px', borderRadius: 12, border: `1px solid ${HAIR}`, background: INPUT,
    color: INK, fontFamily: 'inherit', fontWeight: 400, fontSize: 16, letterSpacing: 0,
  },
} satisfies Record<string, CSSProperties | ((round: boolean) => CSSProperties)>;
