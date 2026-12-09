// Karta stałego gościa bez konta (Apple Wallet i strona www). Karta ma dwa klucze:
//   id           — publiczny: tylko kod QR SPK:<id> (skan w panelu) i shortCode,
//   guest_secret — zna go tylko telefon gościa: localStorage, adres /k/<secret>, zgoda, pobranie karty.
// Nie mieszać: właściciel widzi id przy każdym skanie, więc id nie może otwierać karty ani zmieniać zgody.
// Bez importów: test woła ten plik prosto z node (node lib/wallet-card.test.ts).

export type CardCode = { kind: 'user' | 'guest'; id: string };

// To samo co UUID_RE w lib/owner-loyalty.ts.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kod ze skanera: goły UUID to karta w apce (user_id), SPK:<uuid> to karta gościa bez konta. */
export function parseCardCode(raw: string): CardCode | null {
  const s = raw.trim();
  const guest = s.startsWith('SPK:');
  const id = (guest ? s.slice(4) : s).toLowerCase();
  return UUID.test(id) ? { kind: guest ? 'guest' : 'user', id } : null;
}

/** Krótki numer karty do przeczytania na głos: pierwsze 8 znaków id jako ABCD-1234 (jak w guest-pass). */
export function shortCode(id: string): string {
  const hex = id.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/** Karta gościa w panelu (skan i lista): gość nie ma imienia, więc krótki numer. */
export function guestCardName(id: string): string {
  return `Karta Wallet · ${shortCode(id)}`;
}

export type Cardholder = { id: string; display_name: string; stamp_count: number };

/** Lista „Goście z pieczątkami”: osoby z apki i karty gości (owner_wallet_cards) z co najmniej jedną pieczątką, od najwięcej. */
export function withGuestCards(users: Cardholder[], cards: { id: string; stamp_count: number }[]): Cardholder[] {
  const guests = cards.filter(c => c.stamp_count > 0).map(c => ({ id: c.id, display_name: guestCardName(c.id), stamp_count: c.stamp_count }));
  return [...users, ...guests].sort((a, b) => b.stamp_count - a.stamp_count);
}

export function cardStorageKey(placeId: string): string {
  return `spoot_card_${placeId}`;
}

/** guest_secret karty tego lokalu zapisany w przeglądarce albo null. */
export function storedCardId(storage: Pick<Storage, 'getItem'> | null, placeId: string): string | null {
  try {
    const v = storage?.getItem(cardStorageKey(placeId));
    return v && UUID.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** localStorage albo null: Safari z zablokowanymi danymi witryn rzuca już przy samym odczycie. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Zapamiętuje kartę w przeglądarce. Bez zapisu karta działa, tylko /karta nie powie „Masz już tę kartę”. */
export function rememberCard(placeId: string, secret: string) {
  try {
    browserStorage()?.setItem(cardStorageKey(placeId), secret);
  } catch {
    // pełna pamięć albo tryb prywatny
  }
}

/** Prezent za zgodę do odbioru już dziś? from to „RRRR-MM-DD” z get_guest_card, dzień liczony w Warszawie. */
export function giftReady(from: string, now = new Date()): boolean {
  return from <= now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
}

/** Plik .pkpass karty gościa (Edge Function guest-pass). */
export function walletPassUrl(secret: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/guest-pass/pass/${secret}`;
}

// ── Pieczątki jak na pasku karty w Wallet: kopia stampLayout i labelColor z repo Spoot
// (supabase/functions/guest-pass/images.ts i pass.ts). Zmiana tam = zmiana tutaj. ──
// Pasek 375×144 pt; projekt (10 = dwa rzędy po 5): kółko 46 pt, odstęp 0,3 średnicy.
const SW = 375, SH = 144, MX = 28, MY = 19, D_MAX = 46, GAP = 0.3;

/** Środki i promień kółek (pt): tyle rzędów, przy ilu kółka wychodzą największe; rzędy wyśrodkowane. */
export function stampLayout(max: number): { x: number; y: number; r: number }[] {
  let rows = 1, cols = max, d = 0;
  for (let r = 1; r <= max; r++) {
    const c = Math.ceil(max / r);
    const size = Math.min(D_MAX, (SW - 2 * MX) / (c + GAP * (c - 1)), (SH - 2 * MY) / (r + GAP * (r - 1)));
    if (size > d) [rows, cols, d] = [r, c, size];
  }
  const px = cols > 1 ? Math.min((SW - 2 * MX - d) / (cols - 1), 1.5 * d) : 0;
  const py = rows > 1 ? Math.min((SH - 2 * MY - d) / (rows - 1), px || 1.5 * d) : 0;
  const out = [];
  for (let i = 0; i < max; i++) {
    const row = Math.floor(i / cols), inRow = Math.min(cols, max - row * cols);
    out.push({ x: SW / 2 + (i % cols - (inRow - 1) / 2) * px, y: SH / 2 + (row - (rows - 1) / 2) * py, r: d / 2 });
  }
  return out;
}

// Kontrast WCAG 2.x (luminancja względna).
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kolor etykiet i kółek pieczątek na karcie: akcent, chyba że ma z tłem kontrast < 3:1, wtedy kolor tekstu. */
export function labelColor(p: { bg: string; accent: string; ink: string }): string {
  const [hi, lo] = [luminance(p.accent), luminance(p.bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05) < 3 ? p.ink : p.accent;
}
