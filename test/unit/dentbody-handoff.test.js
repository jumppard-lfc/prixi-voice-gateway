const test = require('node:test');
const assert = require('node:assert/strict');
const { DateTime } = require('luxon');
const { DentbodyHandoffAvailabilityService } = require('../../src/services/dentbody-handoff.service');

const service = new DentbodyHandoffAvailabilityService();
const at = iso => DateTime.fromISO(iso, { zone: 'Europe/Bratislava' });

test('handoff je od pondelka do štvrtka dostupný od 7:30 do 15:00', () => {
  assert.equal(service.isAvailable(at('2026-12-07T07:29:59')), false);
  assert.equal(service.isAvailable(at('2026-12-07T07:30:00')), true);
  assert.equal(service.isAvailable(at('2026-12-07T14:59:59')), true);
  assert.equal(service.isAvailable(at('2026-12-07T15:00:00')), false);
  assert.equal(service.isAvailable(at('2026-12-10T10:00:00')), true);
});

test('v piatok je handoff dostupný iba do 13:00 a cez víkend je zatvorený', () => {
  assert.equal(service.isAvailable(at('2026-12-11T07:30:00')), true);
  assert.equal(service.isAvailable(at('2026-12-11T12:59:59')), true);
  assert.equal(service.isAvailable(at('2026-12-11T13:00:00')), false);
  assert.equal(service.isAvailable(at('2026-12-12T10:00:00')), false);
  assert.equal(service.isAvailable(at('2026-12-13T10:00:00')), false);
});
