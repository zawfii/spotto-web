// Uruchom: node lib/format.test.ts
import assert from 'node:assert/strict';
import { instagramUrl, menuDishScores } from './format.ts';

// Właściciel wpisuje w panelu nazwę konta albo cały link — oba dają link do profilu.
assert.equal(instagramUrl('bejbi_na_rozdrozu'), 'https://www.instagram.com/bejbi_na_rozdrozu/');
assert.equal(instagramUrl(' @bistro.pokazowe '), 'https://www.instagram.com/bistro.pokazowe/');
assert.equal(instagramUrl('https://www.instagram.com/bejbi_na_rozdrozu/'), 'https://www.instagram.com/bejbi_na_rozdrozu/');
assert.equal(instagramUrl('instagram.com/bejbi_na_rozdrozu?igsh=abc'), 'https://www.instagram.com/bejbi_na_rozdrozu/');
assert.equal(instagramUrl(''), null);
assert.equal(instagramUrl(null), null);
assert.equal(instagramUrl('javascript:alert(1)'), null);
assert.equal(instagramUrl('nie mam'), null);

// Ocena dania w karcie: dopiero od 3 ocen i średniej 8,0; nazwa łączona bez wielkości liter, znaków i wariantu w nawiasie.
const items = [{ id: 'a', name: 'Banana Milkmatcha' }, { id: 'b', name: 'Espresso' }, { id: 'c', name: 'Żurek' }];
const entry = (name: string, score?: number) => ({ dish_entries: [{ name, score }] });
assert.deepEqual(
  menuDishScores(items, [
    entry('banana milk-matcha', 10), entry('Banana Milkmatcha (Banana Milkmatcha)', 9), entry('BANANA MILKMATCHA', 9),
    entry('Espresso', 10), entry('Espresso', 10), // za mało ocen
    entry('zurek', 7), entry('Żurek', 8), entry('żurek', 8), // średnia 7,7 — pod progiem
    entry('Espresso'), { dish_entries: null },
  ]),
  { a: '9.3' },
);

console.log('format: ok');
