// Uruchom: node components/owner/reservations/floor.test.ts
import assert from 'node:assert/strict';
import { callList, chairs, defaultShape, fitFor, hm, planSize, tableSize, tableState, type FloorRes } from './floor.ts';

const H = (h: number) => h * 60;
const res = (id: string, table_id: string, s: number, e: number, status = 'confirmed', party = 2): FloorRes =>
  ({ id, table_id, s: H(s), e: H(e), status, party, name: id });

// Czas i kształty.
assert.equal(hm(H(18) + 5), '18:05');
assert.equal(hm(H(25) + 30), '1:30');
assert.equal(defaultShape(2), 'round');
assert.equal(defaultShape(4), 'square');
assert.equal(defaultShape(6), 'rect');
assert.deepEqual(tableSize('round', 2), { w: 1.6, h: 1.6 });
assert.deepEqual(tableSize('square', 4), { w: 2, h: 2 });
assert.deepEqual(tableSize('rect', 6), { w: 4, h: 1.6 });
assert.deepEqual(tableSize('rect', 6, 1), { w: 1.6, h: 4 });
assert.deepEqual(tableSize('rect', 8), { w: 5, h: 1.6 });
assert.equal(tableSize('rect', 2).w, 3); // nie krótszy niż 3 kratki

// Krzesła: tyle, ile miejsc, długi obrócony ma krzesła po bokach.
for (const sh of ['round', 'square', 'rect'] as const) for (const n of [1, 2, 3, 4, 5, 8, 12]) assert.equal(chairs(sh, n).length, n);
assert.ok(chairs('rect', 6).every((p) => p.y < 0 || p.y > 1.6));
assert.ok(chairs('rect', 6, 1).every((p) => p.x < 0 || p.x > 1.6));
assert.deepEqual(chairs('square', 2).map((p) => p.y > 1), [false, true]); // naprzeciw siebie

// Stan stolika.
const rows = [
  res('ania', 'S1', 17, 19, 'seated'),
  res('piotr', 'S1', 19.5, 21.5),
  res('marta', 'S3', 18.5, 21.5),
  res('kuba', 'S7', 16, 18, 'seated'), // posadzeni po czasie
  res('stary', 'S2', 12, 14, 'cancelled'),
  res('iga', 'S2', 20.25, 22.25),
];
const now = H(18) + 40;
assert.deepEqual(tableState('S1', rows, now, true), { kind: 'busy', res: rows[0], sub: 'do 19:00' });
assert.equal(tableState('S3', rows, now, true).kind, 'late');
assert.equal(tableState('S3', rows, now, true).sub, '+10 min');
assert.equal(tableState('S3', rows, H(19), false).kind, 'busy'); // inna godzina: rezerwacja = zajęty
assert.deepEqual(tableState('S7', rows, now, true), { kind: 'busy', res: rows[3], sub: 'po czasie' });
assert.equal(tableState('S7', rows, H(19), false).kind, 'free');
assert.equal(tableState('S2', rows, now, true).sub, 'do 20:15'); // odwołana się nie liczy
assert.deepEqual(tableState('S2', rows, H(19) + 30, false), { kind: 'soon', res: rows[5], sub: '20:15' });
assert.equal(tableState('S9', rows, now, true).sub, 'wolny');
// Przyszli przed godziną rezerwacji (19:00, posadzeni 18:40): na żywo zajęty, nie „za chwilę”.
const early = [res('wcześniej', 'S4', 19, 21, 'seated')];
assert.deepEqual(tableState('S4', early, now, true), { kind: 'busy', res: early[0], sub: 'do 21:00' });
assert.equal(tableState('S4', early, now, false).kind, 'soon'); // inna godzina: liczy się czas rezerwacji

// Pasuje / na krócej.
const S2 = { id: 'S2', seats: 2 }, S4 = { id: 'S4', seats: 4 }, S6 = { id: 'S6', seats: 6 };
assert.deepEqual(fitFor(S2, rows, now, 2, 120, H(23), true), { full: false, until: H(20.25) }); // 95 min do Igi < 2 h
assert.equal(fitFor(S2, rows, H(19) + 30, 2, 120, H(23), false), null); // 45 min do Igi — za mało nawet na krócej
assert.deepEqual(fitFor(S4, rows, now, 3, 120, H(23), true), { full: true, until: null });
assert.equal(fitFor(S2, rows, now, 3, 120, H(23), true), null); // za mały
assert.deepEqual(fitFor(S4, rows, H(22), 4, 180, H(23), false), { full: true, until: null }); // przycięte do zamknięcia
assert.equal(fitFor(S4, rows, H(23), 2, 120, H(23), false), null); // po zamknięciu

// Ktoś dzwoni.
const tables = [{ id: 'S1', seats: 2 }, S2, { id: 'S3', seats: 4 }, S4, S6];
const two = callList(tables, rows, now, 2, 120, H(23), true);
assert.deepEqual(two.fits.map((x) => x.table.id), ['S4', 'S6']);
assert.deepEqual(two.shorts.map((x) => x.table.id), ['S2']);
assert.equal(two.end, now + 120);
assert.equal(two.earliest, null);
const six = callList(tables, [...rows, res('urodziny', 'S6', 18, 21, 'seated', 6)], now, 6, 180, H(23), true);
assert.deepEqual(six.fits, []);
assert.deepEqual(six.shorts, []); // S6 zajęty
assert.equal(six.earliest?.t, H(21));
assert.equal(six.earliest?.table.id, 'S6');
const nothing = callList([S2], [res('x', 'S2', 12, 23)], now, 2, 120, H(23), true);
assert.equal(nothing.earliest, null);
assert.equal(callList(tables, rows, now, 0, 120, H(23), true).fits.length, 0);

// Rozmiar planu.
assert.deepEqual(planSize([], 1, 16, 11), { w: 16, h: 11 });
assert.deepEqual(planSize([{ x: 15, y: 2, w: 2, h: 2 }], 1, 16, 11), { w: 18, h: 11 });

console.log('floor: OK');
