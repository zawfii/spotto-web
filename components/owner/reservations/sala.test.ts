// Uruchom: node components/owner/reservations/sala.test.ts
import assert from 'node:assert/strict';
import { autoPlace, showTimes } from './sala.ts';

const H = (h: number) => h * 60;

// Pokaż na: do zamknięcia − 30 min, dziś od półgodziny po teraz, bez godzin 12–22.
assert.deepEqual(showTimes([H(12), H(14)], null), [H(12), H(12.5), H(13), H(13.5)]);
assert.deepEqual(showTimes([H(12), H(14)], H(12) + 40), [H(13), H(13.5)]);
assert.deepEqual(showTimes([H(12), H(14)], H(13)), [H(13.5)]); // równo o 13:00 → 13:30, „teraz” to 13:00
assert.deepEqual(showTimes([H(12), H(14)], H(9)), [H(12), H(12.5), H(13), H(13.5)]); // przed otwarciem
assert.deepEqual(showTimes([H(12), H(14)], H(15)), []); // po zamknięciu zostaje samo „Teraz”
assert.equal(showTimes(null, null)[0], H(12));
assert.equal(showTimes(null, null).at(-1), H(21.5));
assert.deepEqual(showTimes([H(18), H(26)], null).slice(-2), [H(25), H(25.5)]); // bar do 2:00
assert.deepEqual(showTimes([H(12), H(12)], null), [H(12)]); // inny dzień: choć jedna godzina

// Bez miejsca na planie: rząd od `top`, zawijanie przed szerokością.
assert.deepEqual(autoPlace([{ w: 2, h: 2 }, { w: 1.6, h: 1.6 }], 9, 16), [{ x: 1, y: 9 }, { x: 4.5, y: 9 }]);
const wide = autoPlace(Array.from({ length: 5 }, () => ({ w: 4, h: 1.6 })), 2, 16);
assert.deepEqual(wide.map((p) => Math.round(p.y * 10) / 10), [2, 2, 5.6, 5.6, 9.2]);
assert.deepEqual(autoPlace([{ w: 20, h: 2 }], 1, 16), [{ x: 1, y: 1 }]); // za szeroki i tak w pierwszym rzędzie

console.log('sala: OK');
