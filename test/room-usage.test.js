import test from 'node:test';
import assert from 'node:assert/strict';
import { elapsedUsageSeconds, isWithinApprovedUsageWindow } from '../shared/room-usage.js';

test('approved reservation start and end define the only eligible usage window', () => {
  const start = Date.UTC(2026, 11, 12, 2, 0);
  const end = start + 60 * 60 * 1000;
  assert.equal(isWithinApprovedUsageWindow(start, end, start - 1), false);
  assert.equal(isWithinApprovedUsageWindow(start, end, start), true);
  assert.equal(isWithinApprovedUsageWindow(start, end, end - 1), true);
  assert.equal(isWithinApprovedUsageWindow(start, end, end), false);
});

test('invalid or reversed reservation windows cannot start usage', () => {
  assert.equal(isWithinApprovedUsageWindow(NaN, 10, 5), false);
  assert.equal(isWithinApprovedUsageWindow(10, 10, 10), false);
  assert.equal(isWithinApprovedUsageWindow(20, 10, 15), false);
});

test('elapsed duration is derived from persisted timestamps, not interval tick counts', () => {
  const start = '2026-12-12T02:20:00.000Z';
  const end = '2026-12-12T03:35:00.000Z';
  assert.equal(elapsedUsageSeconds(start, end), 4500);
  assert.equal(elapsedUsageSeconds(start, null, Date.parse(start) + 2000), 2);
  assert.equal(elapsedUsageSeconds(end, start), null);
});

test('no schedule time alone creates an actual usage timestamp', () => {
  // The helper only checks eligibility; it never creates or infers a start timestamp.
  assert.equal(elapsedUsageSeconds(null, null, Date.now()), null);
});
