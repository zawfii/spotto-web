// Uruchom: node lib/wallet-card.test.ts
import assert from 'node:assert/strict';
import { cardStorageKey, guestCardName, parseCardCode, shortCode, storedCardId, withGuestCards } from './wallet-card.ts';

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

console.log('wallet-card: ok');
