// Widok „Sala”: godziny w „Pokaż na” i miejsca dla stolików, które jeszcze nie stoją na planie.
// Bez importów, żeby test szedł w gołym node: node components/owner/reservations/sala.test.ts
// Czasy w minutach dnia, rozmiary w kratkach (jak floor.ts).

/** Co 30 min od otwarcia do zamknięcia − 30 min; dziś (`nowMin`) od pierwszej półgodziny po teraz. Bez godzin: 12:00–22:00. */
export function showTimes(span: [number, number] | null, nowMin: number | null): number[] {
  const [open, close] = span ?? [720, 1320];
  const out: number[] = [];
  let t = Math.ceil(open / 30) * 30;
  if (nowMin != null) t = Math.max(t, Math.floor(nowMin / 30) * 30 + 30);
  for (; t <= close - 30; t += 30) out.push(t);
  // Inny dzień musi mieć choć jedną godzinę (dziś zostaje „Teraz”).
  if (!out.length && nowMin == null) out.push(open);
  return out;
}

/** Stoliki bez miejsca, tylko do pokazania: w rzędach od `top`, z zapasem na krzesła i znaczki, zawijane przed `maxW`. */
export function autoPlace(sizes: { w: number; h: number }[], top: number, maxW: number): { x: number; y: number }[] {
  let x = 1, y = top, rowH = 0;
  return sizes.map(({ w, h }) => {
    if (x > 1 && x + w > maxW - 1) { x = 1; y += rowH + 2; rowH = 0; }
    const at = { x, y };
    x += w + 1.5;
    rowH = Math.max(rowH, h);
    return at;
  });
}
