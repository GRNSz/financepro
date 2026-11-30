import assert from 'node:assert/strict';
import test from 'node:test';
import { followingOccurrenceOn, nextOccurrenceOn } from '../src/lib/recurrence-schedule.js';

test('schedules the first occurrence on the selected day instead of the creation day', () => {
  assert.equal(nextOccurrenceOn(20, '2026-08-12'), '2026-08-20');
  assert.equal(nextOccurrenceOn(5, '2026-08-12'), '2026-09-05');
});

test('uses the last valid day for short months', () => {
  assert.equal(nextOccurrenceOn(31, '2026-02-01'), '2026-02-28');
  assert.equal(followingOccurrenceOn('2026-01-31', 31), '2026-02-28');
});
