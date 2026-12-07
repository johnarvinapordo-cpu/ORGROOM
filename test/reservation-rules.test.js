import test from 'node:test';
import assert from 'node:assert/strict';
import {
  intervalsOverlap, isActiveReservationStatus, reservationConflict, sameRoomSameDate,
  validateAttendeeCapacity, validateReservationInterval
} from '../shared/reservation-rules.js';

const req = (date, facilityId, start, end) => ({ date, facilityId, start, end });
const existing = (status = 'PENDING', date = '2026-12-03', facilityId = 7, start = 600, end = 660) => ({ status, date, facilityId, start, end });

test('same room, same date, overlapping times conflict', () => assert.equal(reservationConflict(existing(), req('2026-12-03', 7, 630, 690)), true));
test('same room on a different date does not conflict', () => assert.equal(reservationConflict(existing(), req('2026-12-04', 7, 630, 690)), false));
test('same room back-to-back reservations are valid', () => assert.equal(reservationConflict(existing(), req('2026-12-03', 7, 660, 720)), false));
test('different rooms at the same time do not conflict', () => assert.equal(reservationConflict(existing(), req('2026-12-03', 8, 630, 690)), false));
test('partial overlap conflicts', () => assert.equal(intervalsOverlap(600, 660, 650, 700), true));
test('complete containment overlap conflicts', () => assert.equal(intervalsOverlap(600, 720, 630, 660), true));
test('exactly adjacent intervals do not overlap', () => assert.equal(intervalsOverlap(600, 660, 660, 720), false));
test('invalid and zero-length intervals never overlap', () => { assert.equal(intervalsOverlap(660, 600, 610, 620), false); assert.equal(intervalsOverlap(600, 600, 610, 620), false); });
test('PENDING and APPROVED reservations block; rejected/cancelled/expired do not', () => {
  for (const status of ['PENDING', 'APPROVED']) assert.equal(isActiveReservationStatus(status), true);
  for (const status of ['REJECTED', 'CANCELLED', 'EXPIRED']) assert.equal(isActiveReservationStatus(status), false);
});
test('approved reservation overlap is detected', () => assert.equal(reservationConflict(existing('APPROVED'), req('2026-12-03', 7, 615, 625)), true));
test('capacity uses the registered database value for classrooms', () => { assert.equal(validateAttendeeCapacity({ attendees: 55, capacity: 55 }).valid, true); assert.equal(validateAttendeeCapacity({ attendees: 56, capacity: 60 }).valid, true); });
test('capacity rejects attendee count above the registered classroom value', () => assert.equal(validateAttendeeCapacity({ attendees: 56, capacity: 55 }).valid, false));
test('teacher student-count capacity checks include the requesting teacher', () => {
  assert.equal(validateAttendeeCapacity({ attendees: 31, capacity: 55 }).valid, true);
  assert.equal(validateAttendeeCapacity({ attendees: 31, capacity: 30 }).valid, false);
  assert.equal(validateAttendeeCapacity({ attendees: 31, capacity: 25 }).valid, false);
});
test('capacity rejects count above actual non-classroom capacity', () => assert.equal(validateAttendeeCapacity({ attendees: 21, capacity: 20 }).valid, false));
test('capacity rejects fractional, zero, and negative attendees', () => { for (const attendees of [0, -1, 1.5, 'x']) assert.equal(validateAttendeeCapacity({ attendees, capacity: 30 }).valid, false); });
test('reservation interval enforces configured operating window', () => {
  assert.equal(validateReservationInterval(420, 480, 420, 1230).valid, true);
  assert.equal(validateReservationInterval(410, 480, 420, 1230).code, 'OUTSIDE_OPERATING_WINDOW');
  assert.equal(validateReservationInterval(1200, 1240, 420, 1230).code, 'OUTSIDE_OPERATING_WINDOW');
});
test('invalid time ordering is rejected', () => assert.equal(validateReservationInterval(600, 600, 420, 1230).code, 'INVALID_TIME'));

import { canCreateAccount, canManageAccount, canReviewReservation, isSystemAutoApprovedReservation } from '../shared/role-permissions.js';

test('only Super Admin can create Teacher accounts', () => {
  assert.equal(canCreateAccount('TEACHER', 'TEACHER'), false);
  assert.equal(canCreateAccount('ADMIN', 'TEACHER'), false);
  assert.equal(canCreateAccount('SUPER_ADMIN', 'TEACHER'), true);
});
test('only Super Admin can create Admin accounts', () => {
  assert.equal(canCreateAccount('ADMIN', 'ADMIN'), false);
  assert.equal(canCreateAccount('SUPER_ADMIN', 'ADMIN'), true);
  assert.equal(canCreateAccount('SUPER_ADMIN', 'SUPER_ADMIN'), false);
});
test('only Super Admin can update or deactivate Teacher and Admin accounts', () => {
  for (const target of ['TEACHER', 'ADMIN']) {
    assert.equal(canManageAccount('ADMIN', target, 'update'), false);
    assert.equal(canManageAccount('ADMIN', target, 'deactivate'), false);
    assert.equal(canManageAccount('SUPER_ADMIN', target, 'update'), true);
    assert.equal(canManageAccount('SUPER_ADMIN', target, 'deactivate'), true);
  }
  assert.equal(canManageAccount('ADMIN', 'SUPER_ADMIN', 'deactivate'), false);
  assert.equal(canManageAccount('SUPER_ADMIN', 'SUPER_ADMIN', 'update'), false);
  assert.equal(canManageAccount('SUPER_ADMIN', 'TEACHER', 'delete'), false);
});
test('only regular Admin can routinely review Teacher reservations', () => {
  assert.equal(canReviewReservation('ADMIN', 'TEACHER'), true);
  assert.equal(canReviewReservation('SUPER_ADMIN', 'TEACHER'), false);
  assert.equal(canReviewReservation('ADMIN', 'ADMIN'), false);
  assert.equal(canReviewReservation('SUPER_ADMIN', 'ADMIN'), false);
  assert.equal(canReviewReservation('ADMIN', 'SUPER_ADMIN'), false);
  assert.equal(canReviewReservation('SUPER_ADMIN', 'SUPER_ADMIN'), false);
  assert.equal(canReviewReservation('TEACHER', 'TEACHER'), false);
  assert.equal(canReviewReservation('UNKNOWN', 'TEACHER'), false);
});

import { buildRoomAvailabilitySegments } from '../shared/availability-segments.js';
const parseClock = value => { const match = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i); if (!match) return NaN; let hour=Number(match[1]); const minute=Number(match[2]); const suffix=String(match[3]||'').toUpperCase(); if (suffix) { if (hour<1 || hour>12) return NaN; if (suffix==='AM' && hour===12) hour=0; if (suffix==='PM' && hour!==12) hour+=12; } return hour*60+minute; };
const parseSlot = value => String(value).split(/\s*-\s*/).map(parseClock);

test('calendar segments use weekly schedules as occupied periods and preserve free gaps', () => {
  const segments = buildRoomAvailabilitySegments([{ start_time:'08:00:00', end_time:'10:00:00' }], [], 420, 1230, parseClock, parseSlot);
  assert.deepEqual(segments.map(x => [x.start,x.end,x.status]), [[420,480,'AVAILABLE'],[480,600,'OCCUPIED'],[600,1230,'AVAILABLE']]);
});
test('calendar marks pending reservations separately from approved occupancy', () => {
  const segments = buildRoomAvailabilitySegments([], [
    { time_slot:'10:00 AM - 11:00 AM', status:'PENDING' },
    { time_slot:'01:00 PM - 02:00 PM', status:'APPROVED' }
  ], 420, 1230, parseClock, parseSlot);
  assert.equal(segments.find(x => x.start === 600).status, 'PENDING');
  assert.equal(segments.find(x => x.start === 780).status, 'OCCUPIED');
});
test('calendar clips schedule and reservation occupancy to configured operating hours', () => {
  const segments = buildRoomAvailabilitySegments(
    [{ start_time:'06:00:00', end_time:'08:00:00' }],
    [{ time_slot:'08:00 AM - 09:00 AM', status:'APPROVED' }],
    420, 1230, parseClock, parseSlot
  );
  assert.deepEqual(segments.map(x => [x.start,x.end,x.status]), [[420,540,'OCCUPIED'],[540,1230,'AVAILABLE']]);
});

test('duplicate submission to the same room on the same date is blocked even when times do not overlap', () => {
  assert.equal(sameRoomSameDate({ facilityId:7, date:'2026-12-03' }, { facilityId:7, date:'2026-12-03' }), true);
  assert.equal(sameRoomSameDate({ facilityId:7, date:'2026-12-03' }, { facilityId:7, date:'2026-12-04' }), false);
  assert.equal(sameRoomSameDate({ facilityId:7, date:'2026-12-03' }, { facilityId:8, date:'2026-12-03' }), false);
});

test('Admin and Super Admin reservations are system-approved after validation; Teacher requests need Admin review', () => {
  assert.equal(isSystemAutoApprovedReservation('ADMIN'), true);
  assert.equal(isSystemAutoApprovedReservation('SUPER_ADMIN'), true);
  assert.equal(isSystemAutoApprovedReservation('TEACHER'), false);
  assert.equal(isSystemAutoApprovedReservation('UNKNOWN'), false);
});
