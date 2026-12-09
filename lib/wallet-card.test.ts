// Uruchom: node lib/wallet-card.test.ts
import assert from 'node:assert/strict';
import { cardStorageKey, giftReady, guestCardName, labelColor, parseCardCode, shortCode, stampLayout, storedCardId, withGuestCards } from './wallet-card.ts';

const uuid = '3f2a9c1b-0000-4000-8000-000000000000';
const place = '391d11f1-5945-4c70-a0c2-9ea26452f610';

assert.deepEqual(parseCardCode(' SPK:3F2A9C1B-0000-4000-8000-000000000000 '), { kind: 'guest', id: uuid });
assert.deepEqual(parseCardCode(uuid), { kind: 'user', id: uuid });
assert.deepEqual(parseCardCode('3F2A9C1B-0000-4000-8000-000000000000\n'), { kind: 'user', id: uuid });
assert.equal(parseCardCode('https://spootme.pl'), null);
assert.equal(parseCardCode('SPK:'), null);
assert.equal(parseCardCode('SPK:nie-uuid'), null);
assert.equal(parseCardCode(''), null);

assert.equal(shortCode(uuid), '3F2A-9C1B');

assert.equal(cardStorageKey(place), `spoot_card_${place}`);
assert.equal(storedCardId({ getItem: () => 'śmieci' }, place), null);
assert.equal(storedCardId({ getItem: () => null }, place), null);
assert.equal(storedCardId({ getItem: (k) => (k === `spoot_card_${place}` ? uuid : null) }, place), uuid);
assert.equal(storedCardId({ getItem: () => { throw new Error('SecurityError'); } }, place), null);
assert.equal(storedCardId(null, place), null);

assert.equal(guestCardName(uuid), 'Karta Wallet · 3F2A-9C1B');

// Lista w panelu: karty gości z co najmniej jedną pieczątką dołączają do osób z apki, od najwięcej pieczątek.
const ania = { id: place, display_name: 'Ania', stamp_count: 3 };
assert.deepEqual(
  withGuestCards([ania], [
    { id: uuid, stamp_count: 5 },
    { id: '00000000-0000-4000-8000-000000000001', stamp_count: 0 },
    { id: '00000000-0000-4000-8000-000000000002', stamp_count: 3 },
  ]),
  [
    { id: uuid, display_name: 'Karta Wallet · 3F2A-9C1B', stamp_count: 5 },
    ania, // przy remisie osoba z apki przed kartą gościa
    { id: '00000000-0000-4000-8000-000000000002', display_name: 'Karta Wallet · 0000-0000', stamp_count: 3 },
  ],
);
assert.deepEqual(withGuestCards([ania], []), [ania]);

// Pieczątki (jak w guest-pass): kółka w pasku 375×144 z marginesem, bez nakładania, rozsądne rzędy.
const rows = (max: number) => {
  const count = new Map<number, number>();
  for (const c of stampLayout(max)) count.set(c.y, (count.get(c.y) ?? 0) + 1);
  return [...count.values()];
};
assert.deepEqual(rows(3), [3]);
assert.deepEqual(rows(5), [5]);
assert.deepEqual(rows(10), [5, 5]);
assert.deepEqual(rows(12), [6, 6]);
assert.deepEqual(rows(20), [7, 7, 6]);
assert.equal(stampLayout(10)[0].r, 23);
for (const max of [1, 3, 5, 10, 12, 20, 50]) {
  const slots = stampLayout(max);
  assert.equal(slots.length, max);
  for (const { x, y, r } of slots) assert.ok(x - r >= 16 && x + r <= 359 && y - r >= 12 && y + r <= 132, `${max}: (${x}, ${y})`);
  for (const a of slots) for (const b of slots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * a.r + 4, `${max}: kółka się stykają`);
}

// Kolor kółek jak etykiety karty: akcent przy kontraście ≥ 3:1, inaczej kolor tekstu.
assert.equal(labelColor({ bg: '#ff751f', accent: '#164938', ink: '#03271a' }), '#164938'); // pomarańcz
assert.equal(labelColor({ bg: '#fbd3c7', accent: '#f4a896', ink: '#03271a' }), '#03271a'); // róż
assert.equal(labelColor({ bg: '#f0e0ca', accent: '#ff751f', ink: '#03271a' }), '#03271a'); // brzoskwinia
assert.equal(labelColor({ bg: '#2b3a67', accent: '#f2c94c', ink: '#ffffff' }), '#f2c94c'); // granat

console.log('wallet-card: ok');

// Prezent od 10.12: 23:30 w Warszawie 9.12 jeszcze nie, 00:30 10.12 już tak.
assert.equal(giftReady('2026-12-10', new Date('2026-12-09T22:30:00Z')), false);
assert.equal(giftReady('2026-12-10', new Date('2026-12-09T23:30:00Z')), true);
assert.equal(giftReady('2026-12-10', new Date('2026-12-11T12:00:00Z')), true);
