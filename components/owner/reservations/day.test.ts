// Uruchom: node components/owner/reservations/day.test.ts
import assert from 'node:assert/strict';
import { dayLabel, durLabel, gridHours, nightTail, openSpan, peopleGen, plural, relDay, seatsPl, shiftDate, warsawMinutes, weekdayKey } from './day.ts';

assert.deepEqual(openSpan({ open: '12:00', close: '22:30' }), [720, 1350]);
assert.deepEqual(openSpan({ open: '18:00', close: '02:00' }), [1080, 1560]); // zamknięcie po północy
assert.deepEqual(openSpan({ open: '00:00', close: '24:00' }), [0, 1440]);
assert.equal(openSpan({ closed: true }), null);
assert.equal(openSpan(undefined), null);

assert.deepEqual(gridHours([720, 1350], []), [12, 23]);
assert.deepEqual(gridHours([1080, 1560], []), [18, 26]);
assert.deepEqual(gridHours(null, []), [10, 24]);                          // brak godzin / zamknięte
assert.deepEqual(gridHours([720, 1320], [[600, 690], [1300, 1410]]), [10, 24]); // rezerwacje poza godzinami
assert.deepEqual(gridHours([720, 1320], [[-60, 60]]), [0, 22]);             // z poprzedniej nocy

const bar = { fri: { open: '18:00', close: '02:00' }, sat: { open: '12:00', close: '22:00' } };
assert.equal(nightTail(bar, '2026-12-12'), 120); // sobota 0:00–2:00 to jeszcze piątkowa noc
assert.equal(nightTail(bar, '2026-12-13'), 0);   // sobota zamyka przed północą
assert.equal(nightTail(null, '2026-12-12'), 0);

assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
assert.equal(shiftDate('2026-03-29', -1), '2026-03-28');
assert.equal(weekdayKey('2026-12-12'), 'sat');
assert.equal(dayLabel('2026-12-12'), 'sobota 12 grudnia');
assert.equal(dayLabel('2026-10-05', true), 'pn 5 paź');
assert.equal(relDay('2026-12-13', '2026-12-12'), 'jutro');
assert.equal(relDay('2026-12-20', '2026-12-12'), '');

assert.equal(seatsPl(1), '1 miejsce');
assert.equal(seatsPl(4), '4 miejsca');
assert.equal(seatsPl(12), '12 miejsc');
assert.equal(plural(22, 'rezerwacja', 'rezerwacje', 'rezerwacji'), 'rezerwacje');
assert.equal(plural(0, 'rezerwacja', 'rezerwacje', 'rezerwacji'), 'rezerwacji');
assert.equal(peopleGen(1), '1 osoby');
assert.equal(peopleGen(4), '4 osób');
assert.equal(durLabel(90), '1,5 godz.');
assert.equal(durLabel(30), '30 min');
assert.equal(durLabel(1440), '1 dzień');

// Minuty na zegarze: zwykły dzień, po północy i dni zmiany czasu (28.03 i 31.10.2027).
assert.equal(warsawMinutes(Date.parse('2026-12-12T18:00:00Z'), '2026-12-12'), 19 * 60);
assert.equal(warsawMinutes(Date.parse('2026-12-13T00:30:00Z'), '2026-12-12'), 25 * 60 + 30);
assert.equal(warsawMinutes(Date.parse('2027-03-28T17:00:00Z'), '2027-03-28'), 19 * 60);
assert.equal(warsawMinutes(Date.parse('2027-10-31T18:00:00Z'), '2027-10-31'), 19 * 60);
assert.equal(warsawMinutes(Date.parse('2026-12-12T18:00:30Z'), '2026-12-12'), 19 * 60 + 0.5);
console.log('ok');
