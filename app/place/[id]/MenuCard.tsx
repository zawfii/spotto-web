'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { menuPrice, pluralPl } from '@/lib/format';
import { allergenLabels } from '@/lib/owner';
import { MENU_TEXT, allergenLabelsEn, type MenuLang } from '@/lib/menu-lang';
import type { getPlaceExtras } from '@/lib/supabase';
import { AddButton } from './Order';

// Karta dań jak zakładka Menu w apce (components/PlaceMenu.tsx). Karta ze zdjęciami ma dwa widoki do wyboru
// dla gościa (zapamiętany w przeglądarce): lista z miniaturą po prawej (domyślnie) albo kafle w dwóch kolumnach.
// Dania bez zdjęcia — jak drukowana karta. Dotknięcie zdjęcia otwiera danie.
// Po przewinięciu u góry zostają nazwa lokalu i kategorie; aktywna kategoria idzie za przewijaniem.

type Menu = Awaited<ReturnType<typeof getPlaceExtras>>['menu'];
type Item = Menu['sections'][number]['items'][number];
type Viewer = { section: string; items: Item[]; index: number };
type StickyPlace = { name: string; image: string | null; rating: string | null };
type View = 'list' | 'grid';

const GREEN = '#164938';
const INK = '#03271a';
const INK2 = '#1e3028';
const CREAM = '#fdf5ec';
const CARD = '#eae5de';
const HAIR = 'rgba(3,39,26,0.15)';
const MANROPE = 'var(--font-manrope), sans-serif';
const CHIPS_H = 52;
// Wiersz z nazwą lokalu, który dokleja się nad kategoriami po przewinięciu.
const NAME_H = 48;
// Na stronie lokalu (poza wejściem z „Menu” w Google / kodu QR) dłuższa karta pokazuje pierwsze dania w całości
// i „Pokaż całe menu”. Reszta jest w DOM-ie, tylko schowana. Jednego-dwóch dań nie chowamy za przyciskiem.
const PREVIEW_ITEMS = 5;
const VIEW_KEY = 'spoot.menu-view';

const count = (n: number, lang: MenuLang) =>
  lang === 'en' ? `${n} ${n === 1 ? 'item' : 'items'}` : `${n} ${pluralPl(n, 'pozycja', 'pozycje', 'pozycji')}`;
const allergenText = (keys: string[], lang: MenuLang) => (lang === 'en' ? allergenLabelsEn(keys) : allergenLabels(keys));

// Po angielsku podmieniamy teksty na wejściu — brak tłumaczenia pola zostawia polski.
function localize(sections: Menu['sections'], lang: MenuLang): Menu['sections'] {
  if (lang === 'pl') return sections;
  return sections.map((sec) => ({
    ...sec,
    name: sec.name_en || sec.name,
    items: sec.items.map((it) => ({ ...it, name: it.name_en || it.name, description: it.description_en || it.description })),
  }));
}

export function MenuCard({ menu: data, preview = false, initialLang = 'pl', scores = {}, place }: {
  menu: Menu; preview?: boolean; initialLang?: MenuLang; scores?: Record<string, string>; place?: StickyPlace;
}) {
  // Przełącznik PL | EN tylko w lokalach z menu_en_places.
  const [lang, setLang] = useState<MenuLang>(data.en ? initialLang : 'pl');
  const menu = { ...data, sections: localize(data.sections, lang) };
  const t = MENU_TEXT[lang];
  // zdjęcia dań bywają linkowane ze stron lokali — gdy któreś zniknie, danie wraca do zwykłego wiersza
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(menu.sections[0]?.id);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const total = menu.sections.reduce((n, sec) => n + sec.items.length, 0);
  const [expanded, setExpanded] = useState(!preview || total <= PREVIEW_ITEMS + 2);
  // Podgląd: pierwsze dania karty, zawsze całe (bez ucinania w pół kafla).
  const shown = expanded ? null : new Set(menu.sections.flatMap((sec) => sec.items).slice(0, PREVIEW_ITEMS).map((it) => it.id));
  const isShown = (it: Item) => !shown || shown.has(it.id);
  // Widok do wyboru tylko w karcie ze zdjęciami — bez nich oba wyglądają tak samo.
  const hasPhotos = menu.sections.some((sec) => sec.items.some((it) => it.image_url));
  const [view, setView] = useState<View>('list');
  const effView: View = hasPhotos ? view : 'grid';
  const [stuck, setStuck] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const chipsRow = useRef<HTMLDivElement>(null);
  const top = place ? NAME_H : 0;

  useEffect(() => {
    if (menu.sections.length < 2) return;
    // Znacznik tuż nad paskiem kategorii: gdy ucieknie pod górną krawędź, pasek jest przyklejony.
    const onStuck = new IntersectionObserver(
      ([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top <= top + 1),
      { rootMargin: `-${top + 1}px 0px 0px 0px` },
    );
    if (sentinel.current) onStuck.observe(sentinel.current);
    // Aktywna jest sekcja, która przecina linię tuż pod paskiem.
    // ponytail: linia liczona z wysokości okna przy wejściu; po obrocie telefonu przesunie się, aż do odświeżenia.
    const line = top + CHIPS_H + 12;
    const onSection = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit) setActive(hit.target.id.slice(5));
      },
      { rootMargin: `-${line}px 0px -${Math.max(0, window.innerHeight - line - 2)}px 0px` },
    );
    body.current?.querySelectorAll('section[id^="menu-"]').forEach((el) => onSection.observe(el));
    return () => {
      onStuck.disconnect();
      onSection.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wybór widoku z poprzedniej wizyty (localStorage bywa zablokowany — wtedy domyślna lista).
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === 'grid') setView('grid');
    } catch {}
  }, []);

  function pickView(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  }

  // Aktywna kategoria zawsze widoczna w pasku (przy wielu sekcjach pasek się przewija).
  useEffect(() => {
    const row = chipsRow.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - 16, behavior: 'smooth' });
  }, [active]);

  function jumpTo(id: string) {
    setActive(id);
    setExpanded(true);
    requestAnimationFrame(() => document.getElementById(`menu-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  const date = menu.updatedAt ? new Date(menu.updatedAt).toLocaleDateString(t.dateLocale, { timeZone: 'Europe/Warsaw' }) : null;

  return (
    <div lang={lang}>
      <div style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <h2 style={st.title}>Menu</h2>
            <span style={{ fontSize: 13, color: INK2, whiteSpace: 'nowrap' }}>{count(total, lang)}</span>
          </div>
          {menu.source && menu.source !== 'owner' && (
            <span style={{ fontSize: 12, color: INK2 }}>
              {menu.source === 'photo' ? t.fromPhoto : t.fromWebsite}
              {date ? ` · ${t.asOf} ${date}` : ''}
            </span>
          )}
        </div>
        {hasPhotos && (
          <div role="group" aria-label={t.view} style={st.viewBar}>
            {(['list', 'grid'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={v === effView}
                aria-label={v === 'list' ? t.list : t.tiles}
                title={v === 'list' ? t.list : t.tiles}
                onClick={() => pickView(v)}
                style={{ ...st.viewBtn, ...(v === effView ? st.viewOn : null) }}
              >
                {v === 'list' ? <ListIcon /> : <GridIcon />}
              </button>
            ))}
          </div>
        )}
        {data.en && (
          <div role="group" aria-label={t.langSwitch} style={st.langBar}>
            {(['pl', 'en'] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} style={{ ...st.langChip, ...(l === lang ? st.langOn : null) }}>
                {l === 'pl' ? 'Polski' : 'English'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div ref={sentinel} aria-hidden="true" />
      {menu.sections.length > 1 && (
        <nav aria-label={t.sections} style={{ ...st.chipsBar, top, borderBottom: `1px solid ${stuck ? HAIR : 'transparent'}` }}>
          {place && stuck && (
            <div style={st.stuckName}>
              {place.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={place.image} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
              )}
              <span style={{ flexGrow: 1, minWidth: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{place.name}</span>
              <Score value={place.rating ?? undefined} />
            </div>
          )}
          <div ref={chipsRow} style={st.chips}>
            {menu.sections.map((sec) => {
              const on = sec.id === active;
              return (
                <button key={sec.id} type="button" aria-pressed={on} onClick={() => jumpTo(sec.id)} style={{ ...st.chip, ...(on ? st.chipOn : null) }}>
                  {sec.name}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <div ref={body}>
        {menu.sections.map((sec) => {
          const photos = sec.items.filter((it) => it.image_url && !broken.has(it.id));
          const rows = sec.items.filter((it) => !photos.includes(it));
          // „wege” przy każdej kawie to szum — gdy cała sekcja jest wege, mówimy to raz, w nagłówku.
          const allVege = sec.items.length > 1 && sec.items.every((it) => it.is_vege);
          const visible = sec.items.filter(isShown);
          const visPhotos = photos.filter(isShown);
          // Nieparzysty ostatni kafel na całą szerokość (zdjęcie w lewej kolumnie, opis w prawej) — bez pustej połówki rzędu.
          const wideId = visPhotos.length % 2 ? visPhotos[visPhotos.length - 1].id : null;
          const open = (it: Item) => setViewer({ section: sec.name, items: photos, index: photos.indexOf(it) });
          return (
            <section key={sec.id} id={`menu-${sec.id}`} style={{ display: visible.length ? 'block' : 'none', paddingTop: 20, scrollMarginTop: top + CHIPS_H + 8 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: effView === 'list' ? 2 : 12 }}>
                <h3 style={st.sectionName}>{sec.name}</h3>
                <span style={{ fontSize: 13, color: INK2, flexShrink: 0 }}>
                  {count(sec.items.length, lang)}{allVege ? ` · ${t.vege}` : ''}
                </span>
              </div>

              {effView === 'list' && sec.items.map((it) => {
                const photo = !!it.image_url && !broken.has(it.id);
                return (
                  <div key={it.id} style={{ ...st.listRow, display: isShown(it) ? 'flex' : 'none', borderTop: it.id === visible[0]?.id ? undefined : `1px solid ${HAIR}` }}>
                    <div style={{ flexGrow: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                        <span style={st.rowName}>{it.name}</span>
                        <Score value={scores[it.id]} style={{ marginBottom: 2 }} />
                      </div>
                      {it.description && <p style={st.rowDesc}>{it.description}</p>}
                      {!!it.allergens?.length && <p style={st.rowDesc}>{t.allergens}: {allergenText(it.allergens, lang)}</p>}
                      <Tags item={it} lang={lang} hideVege={allVege} />
                      <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                        {Number(it.price) > 0 && <span style={st.listPrice}>{menuPrice(it.price)}</span>}
                        <AddButton dish={it} style={{ marginLeft: 'auto' }} />
                      </div>
                    </div>
                    {photo && (
                      <button type="button" onClick={() => open(it)} aria-label={`${it.name} — ${t.showPhoto}`} style={st.thumbBtn}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={it.image_url!} alt="" loading="lazy" onError={() => setBroken((prev) => new Set(prev).add(it.id))} style={st.cover} />
                      </button>
                    )}
                  </div>
                );
              })}

              {effView === 'grid' && photos.length > 0 && (
                <div style={st.grid}>
                  {photos.map((it) => (
                    <div key={it.id} style={{ position: 'relative', minWidth: 0, display: isShown(it) ? 'flex' : 'none', gridColumn: it.id === wideId ? '1 / -1' : undefined }}>
                    <button type="button" onClick={() => open(it)} aria-label={`${it.name} — ${t.showPhoto}`} style={{ ...(it.id === wideId ? st.tileWide : st.tile), flexGrow: 1 }}>
                      <span style={st.tilePhoto}>
                        {/* Leniwe ładowanie: obrazek startuje po hydracji, więc onError zdąży się podpiąć. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={it.image_url!} alt="" loading="lazy" onError={() => setBroken((prev) => new Set(prev).add(it.id))} style={st.cover} />
                        <Score value={scores[it.id]} style={{ position: 'absolute', left: 8, top: 8 }} />
                      </span>
                      <span style={st.tileText}>
                        <span style={{ ...st.tileName, marginTop: it.id === wideId ? 0 : 10 }}>{it.name}</span>
                        {it.description && <span style={st.tileDesc}>{it.description}</span>}
                        {Number(it.price) > 0 && <span style={st.tilePrice}>{menuPrice(it.price)}</span>}
                      </span>
                    </button>
                    {/* Zamawianie na odbiór (Order.tsx) — tylko w OrderProvider, poza nim nic. Na szerokim kaflu w rogu zdjęcia (lewa kolumna). */}
                    <AddButton dish={it} style={{ position: 'absolute', top: 8, right: it.id === wideId ? 'calc(50% + 14px)' : 8 }} />
                    </div>
                  ))}
                </div>
              )}

              {effView === 'grid' && rows.map((it) => (
                <div key={it.id} style={{ padding: '10px 0', display: isShown(it) ? 'flex' : 'none', alignItems: 'center', gap: 12 }}>
                <div style={{ flexGrow: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                    <span style={st.rowName}>{it.name}</span>
                    <Score value={scores[it.id]} style={{ marginBottom: 2 }} />
                    {Number(it.price) > 0 && (
                      <>
                        <span aria-hidden="true" style={st.leader} />
                        <span style={st.rowPrice}>{menuPrice(it.price)}</span>
                      </>
                    )}
                  </div>
                  {it.description && <p style={st.rowDesc}>{it.description}</p>}
                  {!!it.allergens?.length && <p style={st.rowDesc}>{t.allergens}: {allergenText(it.allergens, lang)}</p>}
                  <Tags item={it} lang={lang} hideVege={allVege} />
                </div>
                <AddButton dish={it} />
                </div>
              ))}
            </section>
          );
        })}
      </div>

      {!expanded && (
        <button type="button" onClick={() => setExpanded(true)} style={st.more}>
          {t.showAll} · {count(total, lang)}
        </button>
      )}

      {menu.url && (
        <div style={{ paddingTop: 20, display: 'flex' }}>
          <a href={menu.url} target="_blank" rel="noopener noreferrer" style={st.footLink}>
            {t.fullMenu}
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </svg>
          </a>
        </div>
      )}

      {viewer && <DishViewer viewer={viewer} lang={lang} onClose={() => setViewer(null)} />}
    </div>
  );
}

// Ocena dania w Spoot (znaczek „S” niesie skalę 1–10) — tylko dla pozycji z `scores`.
function Score({ value, style }: { value?: string; style?: CSSProperties }) {
  if (!value) return null;
  return (
    <span role="img" aria-label={`Spoot: ${value}`} style={{ ...st.score, ...style }}>
      <span aria-hidden="true">S</span><span aria-hidden="true">{value}</span>
    </span>
  );
}

function Tags({ item, lang, hideVege = false }: { item: Item; lang: MenuLang; hideVege?: boolean }) {
  const t = MENU_TEXT[lang];
  const spice = t.spice[item.spice_level ?? 0];
  const vege = item.is_vege && !hideVege;
  if (!vege && !spice) return null;
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
      {vege && <span style={{ ...st.tag, background: '#dcebd9', color: '#2e7d32' }}>{t.vege}</span>}
      {spice && <span style={{ ...st.tag, background: '#ffe5d4', color: '#c9500c' }}>{spice}</span>}
    </div>
  );
}

// Otwarte danie: zdjęcie na całą szerokość, przesuwanie między daniami sekcji, miniatury, powiększenie.
function DishViewer({ viewer, lang, onClose }: { viewer: Viewer; lang: MenuLang; onClose: () => void }) {
  const { items, section } = viewer;
  const t = MENU_TEXT[lang];
  const [index, setIndex] = useState(viewer.index);
  const [zoom, setZoom] = useState<string | null>(null);
  const track = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = viewer.index * el.clientWidth;
  }, [viewer.index]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoom) setZoom(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom, onClose]);

  function goTo(i: number) {
    setIndex(i);
    const el = track.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`${section} — ${t.dishPhotos}`} style={st.viewer}>
      <div style={st.viewerInner}>
        <div
          ref={track}
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          style={st.track}
        >
          {items.map((it) => (
            <article key={it.id} style={st.slide}>
              <button type="button" onClick={() => setZoom(it.image_url)} aria-label={t.zoomPhoto} style={st.slidePhoto}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.image_url!} alt={it.name} style={st.cover} />
              </button>
              <div style={{ padding: '20px 16px 24px' }}>
                <span style={st.eyebrow}>{section.toUpperCase()}</span>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, marginTop: 6 }}>
                  <h2 style={st.viewerName}>{it.name}</h2>
                  {Number(it.price) > 0 && <span style={st.viewerPrice}>{menuPrice(it.price)}</span>}
                </div>
                {it.description && <p style={{ margin: '10px 0 0', fontSize: 16, lineHeight: '24px', color: INK2 }}>{it.description}</p>}
                {!!it.allergens?.length && <p style={st.rowDesc}>{t.allergens}: {allergenText(it.allergens, lang)}</p>}
                <Tags item={it} lang={lang} />
              </div>
            </article>
          ))}
        </div>

        {items.length > 1 && (
          <div style={st.thumbs}>
            <span style={{ padding: '0 16px', fontFamily: MANROPE, fontWeight: 700, fontSize: 13 }}>{t.more}: {section}</span>
            <div style={st.thumbsRow}>
              {items.map((it, i) => (
                <button key={it.id} type="button" onClick={() => goTo(i)} aria-label={it.name} aria-pressed={i === index} style={{ ...st.thumb, ...(i === index ? { border: `3px solid ${INK}` } : null) }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.image_url!} alt="" style={st.cover} />
                </button>
              ))}
            </div>
          </div>
        )}

        {items.length > 1 && <span style={{ ...st.pill, left: 16 }}>{index + 1} {t.of} {items.length}</span>}
        <button type="button" autoFocus onClick={onClose} aria-label={t.close} style={{ ...st.round, right: 16 }}><CloseIcon /></button>
        <button type="button" onClick={() => setZoom(items[index]?.image_url ?? null)} style={st.zoomBtn}>
          <ExpandIcon size={16} />
          {t.zoom}
        </button>
      </div>

      {zoom && (
        // Szczypnięcie powiększa jak każde zdjęcie w przeglądarce.
        <div style={st.zoom}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          <button type="button" onClick={() => setZoom(null)} aria-label={t.closeZoom} style={{ ...st.round, right: 16 }}><CloseIcon /></button>
        </div>
      )}
    </div>
  );
}

function ExpandIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

const DARK = 'rgba(0,0,0,0.6)';
const TOP = 'calc(8px + env(safe-area-inset-top))';

const st: Record<string, CSSProperties> = {
  chipsBar: { position: 'sticky', zIndex: 5, background: CREAM, margin: '0 -16px', padding: '8px 0' },
  stuckName: { position: 'absolute', left: 0, right: 0, bottom: '100%', height: NAME_H, boxSizing: 'border-box', padding: '0 16px', background: CREAM, display: 'flex', alignItems: 'center', gap: 10 },
  score: { flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', borderRadius: 999, background: GREEN, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 12, lineHeight: '16px' },
  chips: { display: 'flex', gap: 8, overflowX: 'auto', padding: '0 16px', scrollbarWidth: 'none' },
  chip: {
    flexShrink: 0, minHeight: 36, padding: '0 14px', borderRadius: 999, border: 0, background: CARD, color: INK,
    fontFamily: MANROPE, fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', cursor: 'pointer',
  },
  chipOn: { background: INK, color: '#fff' },
  // Przełącznik na zielonej pigułce jak „Lista | Mapa” w apce.
  langBar: { flexShrink: 0, display: 'flex', gap: 2, padding: 4, borderRadius: 999, background: INK },
  langChip: { minHeight: 34, padding: '0 12px', borderRadius: 999, border: 0, background: 'transparent', color: 'rgba(255,255,255,0.8)', fontFamily: MANROPE, fontWeight: 600, fontSize: 13, cursor: 'pointer' },
  langOn: { background: 'rgba(255,255,255,0.18)', color: '#fff', fontWeight: 700 },
  // Lista | Kafle — jasna pigułka, żeby nie zlewała się z zielonym przełącznikiem języka obok.
  viewBar: { flexShrink: 0, display: 'flex', gap: 2, padding: 3, borderRadius: 999, background: CARD },
  viewBtn: { width: 44, height: 36, padding: 0, border: 0, borderRadius: 999, background: 'transparent', color: INK, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  viewOn: { background: INK, color: '#fff' },

  // Nagłówek jak inne sekcje strony („Opinie w Spoot”), nazwy kategorii mniejsze niż nazwa lokalu.
  title: { margin: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 18, lineHeight: '24px' },
  sectionName: { margin: 0, flexGrow: 1, minWidth: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 16, lineHeight: '22px' },

  listRow: { alignItems: 'flex-start', gap: 12, padding: '14px 0' },
  listPrice: { fontFamily: MANROPE, fontWeight: 700, fontSize: 15, lineHeight: '20px', whiteSpace: 'nowrap' },
  thumbBtn: { position: 'relative', flexShrink: 0, width: 88, height: 88, padding: 0, border: 0, borderRadius: 12, overflow: 'hidden', background: CARD, cursor: 'pointer' },

  grid: { display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 12, rowGap: 20, marginBottom: 8 },
  tile: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', minWidth: 0, padding: 0, border: 0, background: 'none', color: INK, textAlign: 'left', cursor: 'pointer', font: 'inherit' },
  tileWide: {
    display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 12, alignItems: 'center', minWidth: 0,
    padding: 0, border: 0, background: 'none', color: INK, textAlign: 'left', cursor: 'pointer', font: 'inherit',
  },
  tilePhoto: { position: 'relative', display: 'block', aspectRatio: '4 / 3', borderRadius: 16, overflow: 'hidden', background: CARD },
  tileText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  cover: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  tileName: {
    marginTop: 10, fontFamily: MANROPE, fontWeight: 600, fontSize: 15, lineHeight: '20px',
    display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },
  // Opis w pełnych liniach (do trzech) — ucięty „…” po pierwszej linii nic nie mówił; całość po dotknięciu kafla.
  tileDesc: { marginTop: 2, fontSize: 12, lineHeight: '16px', color: INK2, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' },
  tilePrice: { marginTop: 6, fontFamily: MANROPE, fontWeight: 700, fontSize: 15, lineHeight: '20px' },

  rowName: { flexShrink: 1, minWidth: 0, fontFamily: MANROPE, fontWeight: 600, fontSize: 16, lineHeight: '22px' },
  // Kropki do ceny jak w drukowanej karcie.
  leader: { flexGrow: 1, minWidth: 12, marginBottom: 6, borderBottom: '2px dotted rgba(3,39,26,0.35)' },
  rowPrice: { flexShrink: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 16, lineHeight: '22px', whiteSpace: 'nowrap' },
  rowDesc: { margin: '2px 0 0', fontSize: 13, lineHeight: '18px', color: INK2 },
  tag: { padding: '1px 8px', borderRadius: 999, fontFamily: MANROPE, fontWeight: 700, fontSize: 11, lineHeight: '16px' },

  more: {
    width: '100%', height: 48, marginTop: 12, borderRadius: 16, border: `1px solid ${HAIR}`, background: 'none', color: GREEN,
    fontFamily: MANROPE, fontWeight: 700, fontSize: 15, cursor: 'pointer',
  },
  footLink: { alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '8px 0', fontFamily: MANROPE, fontWeight: 700, fontSize: 13, color: GREEN, textDecoration: 'underline', textUnderlineOffset: 4 },

  viewer: { position: 'fixed', inset: 0, zIndex: 50, background: CREAM, color: INK },
  viewerInner: { position: 'relative', height: '100%', maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column' },
  track: { flexGrow: 1, minHeight: 0, display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none' },
  slide: { flex: '0 0 100%', minWidth: 0, overflowY: 'auto', scrollSnapAlign: 'start' },
  slidePhoto: { position: 'relative', display: 'block', width: '100%', aspectRatio: '1 / 1', padding: 0, border: 0, background: CARD, cursor: 'zoom-in' },
  eyebrow: { fontFamily: MANROPE, fontWeight: 700, fontSize: 11, lineHeight: '16px', letterSpacing: 1.2, color: INK2 },
  viewerName: { margin: 0, flexGrow: 1, minWidth: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 26, lineHeight: '32px', letterSpacing: -0.3 },
  viewerPrice: { flexShrink: 0, fontFamily: MANROPE, fontWeight: 700, fontSize: 22, lineHeight: '32px', whiteSpace: 'nowrap' },
  thumbs: { flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0 calc(12px + env(safe-area-inset-bottom))', borderTop: `1px solid ${HAIR}` },
  thumbsRow: { display: 'flex', gap: 10, overflowX: 'auto', padding: '0 16px', scrollbarWidth: 'none' },
  thumb: { position: 'relative', flexShrink: 0, boxSizing: 'border-box', width: 64, height: 64, padding: 0, border: 0, borderRadius: 12, overflow: 'hidden', background: CARD, cursor: 'pointer' },
  pill: { position: 'absolute', top: TOP, padding: '7px 12px', borderRadius: 999, background: DARK, color: '#fff', fontFamily: MANROPE, fontWeight: 700, fontSize: 12, lineHeight: '18px', letterSpacing: 0.4 },
  round: {
    position: 'absolute', top: TOP, width: 40, height: 40, borderRadius: 20, border: 0, background: DARK, color: '#fff',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  },
  zoomBtn: {
    position: 'absolute', right: 16, top: 'calc(min(100vw, 560px) - 60px)', height: 44, padding: '0 16px', borderRadius: 999, border: 0,
    background: DARK, color: '#fff', display: 'flex', alignItems: 'center', gap: 8, fontFamily: MANROPE, fontWeight: 700, fontSize: 13, cursor: 'pointer',
  },
  zoom: { position: 'fixed', inset: 0, zIndex: 51, background: '#000' },
};
