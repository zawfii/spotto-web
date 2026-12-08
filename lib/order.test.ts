// Uruchom: node lib/order.test.ts
// Te same przypadki co w repo Spoot: supabase/functions/orders/logic_test.ts (pickupSlots to kopia).
import assert from 'node:assert/strict';
import { pickupSlots } from './order.ts';

// 2026-12-02 to środa; godziny po warszawsku (zima, UTC+1).
const wedAt = (hhmm: string) => new Date(`2026-12-02T${hhmm}:00+01:00`);
const hours = {
  wed: { open: '12:00', close: '22:00', closed: false },
  tue: { open: '18:00', close: '02:00', closed: false },
  thu: { open: '12:00', close: '22:00', closed: true },
};
const at = (iso: string[]) => iso.map((s) => new Date(s).toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }));

const evening = at(pickupSlots(hours, 15, wedAt('18:02')));
assert.equal(evening[0], '18:45');
assert.equal(evening.at(-1), '21:45');
assert.equal(evening.length, 13);
assert.deepEqual(pickupSlots(hours, 15, wedAt('21:20')), []);
assert.deepEqual(pickupSlots(hours, 15, wedAt('11:00')), []);
assert.deepEqual(at(pickupSlots(hours, 15, wedAt('00:30'))), ['01:00', '01:15', '01:30', '01:45']);
assert.deepEqual(at(pickupSlots(null, 15, wedAt('23:00'))), ['23:30', '23:45']);
assert.ok(pickupSlots(hours, 15, wedAt('18:12'), 0).includes(pickupSlots(hours, 15, wedAt('18:02'))[0]));
assert.equal(at(pickupSlots(hours, 15, wedAt('18:02'), 0))[0], '18:30');

console.log('order.test.ts: ok');
