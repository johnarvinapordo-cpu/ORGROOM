import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAnalytics, toMinutes, slotRange, weekdayIndex } from '../shared/dashboard-analytics.js';

const rooms = [
  { id: 1, name: 'Room A', building: 'Building A' },
  { id: 2, name: 'Room B', building: 'Building B' }
];

test('toMinutes reads 24-hour and 12-hour clock text', () => {
  assert.equal(toMinutes('07:00'), 420);
  assert.equal(toMinutes('1:30 PM'), 13 * 60 + 30);
  assert.equal(toMinutes('12:00 AM'), 0);
  assert.equal(toMinutes('12:15 PM'), 12 * 60 + 15);
  assert.ok(Number.isNaN(toMinutes('not a time')));
});

test('slotRange splits a reservation time slot', () => {
  assert.deepEqual(slotRange('9:00 AM - 10:30 AM'), [540, 630]);
});

test('weekdayIndex maps Monday to 0 and Sunday to 6', () => {
  assert.equal(weekdayIndex('2026-12-07'), 0); // Monday
  assert.equal(weekdayIndex('2026-12-13'), 6); // Sunday
  assert.equal(weekdayIndex('bad'), -1);
});

test('empty input yields zero counts and no insight', () => {
  const a = computeAnalytics({});
  assert.equal(a.total, 0);
  assert.equal(a.approvalRate, null);
  assert.equal(a.insights.peakRequestDay, null);
  assert.equal(a.hasSchedule, false);
  assert.ok(a.byWeekday.every(n => n === 0));
});

test('status counts, approval rate and peak day are computed from reservations', () => {
  const reservations = [
    { status: 'APPROVED', date: '2026-12-07', timeSlot: '9:00 AM - 10:00 AM', roomName: 'Room A', building: 'Building A' },
    { status: 'APPROVED', date: '2026-12-07', timeSlot: '9:30 AM - 11:00 AM', roomName: 'Room A', building: 'Building A' },
    { status: 'REJECTED', date: '2026-12-08', timeSlot: '1:00 PM - 2:00 PM', roomName: 'Room B', building: 'Building B' },
    { status: 'PENDING', date: '2026-12-07', timeSlot: '9:00 AM - 10:00 AM', roomName: 'Room A', building: 'Building A' }
  ];
  const a = computeAnalytics({ rooms, reservations });
  assert.equal(a.total, 4);
  assert.deepEqual(a.status, { APPROVED: 2, PENDING: 1, REJECTED: 1, EXPIRED: 0 });
  assert.equal(a.approvalRate, 67); // 2 of 3 decided
  assert.equal(a.byWeekday[0], 3);  // Monday
  assert.equal(a.insights.peakRequestDay, 'Monday');
  assert.equal(a.insights.peakRequestHour, 9);
  assert.equal(a.topRooms[0].name, 'Room A');
  assert.equal(a.topRooms[0].count, 3);
});

test('decision time is averaged only over decided reservations', () => {
  const reservations = [
    { status: 'APPROVED', date: '2026-12-07', timeSlot: '9:00 AM - 10:00 AM', submittedAt: '2026-12-01T00:00:00Z', decisionAt: '2026-12-01T01:00:00Z' },
    { status: 'APPROVED', date: '2026-12-07', timeSlot: '9:00 AM - 10:00 AM', submittedAt: '2026-12-01T00:00:00Z', decisionAt: '2026-12-01T03:00:00Z' },
    { status: 'PENDING', date: '2026-12-07', timeSlot: '9:00 AM - 10:00 AM', submittedAt: '2026-12-01T00:00:00Z' }
  ];
  assert.equal(computeAnalytics({ rooms, reservations }).averageDecisionMinutes, 120);
});

test('weekly schedule occupancy is the share of facilities in class each hour', () => {
  const weekly = [
    { facilityId: 1, dayOfWeek: 'Monday', startTime: '08:00', endTime: '10:00' },
    { facilityId: 2, dayOfWeek: 'Monday', startTime: '08:00', endTime: '09:00' },
    { facilityId: 1, dayOfWeek: 'Sunday', startTime: '08:00', endTime: '10:00' } // ignored
  ];
  const a = computeAnalytics({ rooms, weekly });
  const at = hour => a.occupancyByHour[a.hours.indexOf(hour)];
  // Monday 8:00 both rooms occupied; averaged over six weekdays: 2 / (6 * 2)
  assert.equal(at(8), Math.round((2 / 12) * 1000) / 10);
  assert.equal(at(9), Math.round((1 / 12) * 1000) / 10);
  assert.equal(at(10), 0);
  assert.equal(a.hasSchedule, true);
  assert.equal(a.insights.quietestScheduleHour, 10); // first core hour (8 AM to 4:59 PM) with no class
  assert.equal(a.insights.busiestScheduleHour, 8);
});

test('schedule hours are clipped to the 7:00 AM to 8:30 PM reservation window', () => {
  const weekly = [{ facilityId: 1, dayOfWeek: 'Tuesday', startTime: '06:00', endTime: '08:00' }];
  const a = computeAnalytics({ rooms, weekly });
  assert.equal(a.buildingLoad[0].name, 'Building A');
  assert.equal(a.buildingLoad[0].hours, 1); // 7:00 to 8:00 only
});
