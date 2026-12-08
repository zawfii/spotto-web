// „Ułóż salę”: nazwa następnego stolika i pierwsze wolne miejsce na planie.
// Bez importów, żeby test szedł w gołym node: node components/owner/reservations/plan.test.ts

export type Rect = { x: number; y: number; w: number; h: number };

const NUM = /^(.*?)(\d+)$/;
/** Skok jak SNAP w floor.ts. */
const STEP = 0.5;
/** Od krawędzi planu: krzesła wystają ~0,5 kratki. */
const EDGE = 0.5;
/** Między stolikami: krzesła obu i przejście. */
const GAP = 1.5;

/**
 * Następna nazwa w stylu sali (ostatni stolik S7 → S8), gdy sala bez wzorca — w stylu lokalu, a bez żadnego wzorca „S1”.
 * Numer o jeden większy od największego z tym przedrostkiem w całym lokalu, więc się nie powtórzy.
 */
export function nextName(room: string[], all: string[]): string {
  const style = [...room].reverse().concat(all).map((n) => n.trim().match(NUM)).find((m) => m);
  const prefix = style ? style[1] : 'S';
  const nums = all.map((n) => n.trim().match(NUM)).filter((m) => m && m[1].toUpperCase() === prefix.toUpperCase()).map((m) => Number(m![2]));
  const num = String(Math.max(0, ...nums) + 1);
  return prefix.slice(0, 12 - num.length) + num; // nazwa ma najwyżej 12 znaków
}

/** Pierwsze wolne miejsce (wierszami od lewego górnego rogu) na prostokąt w×h; gdy brak, pod wszystkim (plan urośnie). */
export function firstFree(taken: Rect[], w: number, h: number, planW: number): { x: number; y: number } {
  const hits = (x: number, y: number) =>
    taken.some((r) => x < r.x + r.w + GAP && r.x < x + w + GAP && y < r.y + r.h + GAP && r.y < y + h + GAP);
  const maxX = Math.max(planW - w - EDGE, EDGE);
  // Baza przyjmuje pozycję do 200 kratek; plan tak duży to i tak pomyłka, więc wtedy po prostu w rogu.
  for (let y = EDGE; y <= 200 - h; y += STEP) for (let x = EDGE; x <= maxX; x += STEP) if (!hits(x, y)) return { x, y };
  return { x: EDGE, y: EDGE };
}
