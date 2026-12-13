import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyScheduleTimeStatus, campusIntervalsOverlap } from '../shared/campus-calendar.js';

test('calendar time status uses the supplied Manila date and time', () => {
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-13',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:599}),'UPCOMING');
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-13',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:600}),'ONGOING');
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-13',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:720}),'COMPLETED');
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-12',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:300}),'COMPLETED');
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-14',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:900}),'UPCOMING');
});

test('invalid schedule intervals have unknown time status', () => {
  assert.equal(classifyScheduleTimeStatus({date:'2026-12-13',startMinutes:720,endMinutes:600,today:'2026-12-13',nowMinutes:700}),'UNKNOWN');
  assert.equal(classifyScheduleTimeStatus({date:'bad',startMinutes:600,endMinutes:720,today:'2026-12-13',nowMinutes:700}),'UNKNOWN');
});

test('strict overlap identifies same-room conflicts but allows consecutive reservations', () => {
  assert.equal(campusIntervalsOverlap(540,630,600,660),true);
  assert.equal(campusIntervalsOverlap(540,600,600,660),false);
  assert.equal(campusIntervalsOverlap(600,600,590,650),false);
  assert.equal(campusIntervalsOverlap(NaN,630,600,660),false);
});
