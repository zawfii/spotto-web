// Uruchom: node components/owner/reservations/plan.test.ts
import assert from 'node:assert/strict';
import { firstFree, nextName } from './plan.ts';

// Nazwa: styl sali, potem lokalu, bez wzorca S1; numer ponad największy w lokalu.
assert.equal(nextName([], []), 'S1');
assert.equal(nextName(['S1', 'S7'], ['S1', 'S7', 'A1']), 'S8');
assert.equal(nextName(['A1', 'A2'], ['S1', 'S9', 'A1', 'A2']), 'A3');
assert.equal(nextName([], ['S3', 'A1']), 'S4');
assert.equal(nextName(['Okno'], ['Okno', 'S2', 's4']), 'S5');
assert.equal(nextName(['Bar 2'], ['Bar 2']), 'Bar 3');
assert.equal(nextName(['12'], ['12']), '13');

// Wolne miejsce: od rogu, obok zajętego z odstępem, a gdy się nie mieści — niżej.
assert.deepEqual(firstFree([], 2, 2, 16), { x: 0.5, y: 0.5 });
const t = { x: 0.5, y: 0.5, w: 2, h: 2 };
assert.deepEqual(firstFree([t], 2, 2, 16), { x: 4, y: 0.5 });
assert.deepEqual(firstFree([t], 2, 2, 5), { x: 0.5, y: 4 });
assert.deepEqual(firstFree([t], 20, 1, 16), { x: 0.5, y: 4 }); // szerszy niż plan: pod spodem
assert.deepEqual(firstFree([{ x: 5, y: 3, w: 2, h: 2 }], 2, 2, 16), { x: 0.5, y: 0.5 });


// Nazwa najwyżej 12 znaków, miejsce w granicach bazy.
assert.equal(nextName(['Stolik przy 9'.slice(0, 12)], []).length <= 12, true);
assert.equal(nextName(['Okno lewe 99'], ['Okno lewe 99']), 'Okno lewe100');
assert.deepEqual(firstFree([{ x: 0, y: 0, w: 20, h: 200 }], 2, 2, 16), { x: 0.5, y: 0.5 });
console.log('plan: OK');
