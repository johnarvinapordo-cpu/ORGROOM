import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPersonScheduleWindow,
  dedupeInstructorRows,
  expandWeeklyScheduleRows,
  normalizeInstructorName
} from '../shared/teacher-schedules.js';

const facility = {
  facility_id: 3,
  facility_name: 'Room 1',
  facility_building: 'School Building',
  facility_floor: 'Ground Floor'
};

function weekly(overrides = {}) {
  return {
    id: 12,
    day_of_week: 'Monday',
    start_time: '07:00:00',
    end_time: '08:00:00',
    activity_name: 'BSIS Database Systems',
    course_code: 'IS-201',
    course_title: 'Database Systems',
    program: 'BS Information Systems',
    year_block: '2nd Year Block 2',
    instructor: 'Mr. Ryan Alexis Lapitan',
    instructor_user_id: 12,
    term_start: '2026-12-01',
    term_end: '2026-12-31',
    is_active: 1,
    ...facility,
    ...overrides
  };
}

test('normalizes case, punctuation, and common instructor titles without changing source names', () => {
  assert.equal(normalizeInstructorName('Mr. Ryan Alexis Lapitan'), 'ryan alexis lapitan');
  assert.equal(normalizeInstructorName('RYAN ALEXIS LAPITAN'), 'ryan alexis lapitan');
  assert.equal(normalizeInstructorName('  Dr Ryan-Alexis Lapitan '), 'ryan alexis lapitan');
});

test('groups repeated weekly timetable rows for the same Teacher without losing schedule rows', () => {
  const groups = dedupeInstructorRows([
    weekly({ id: 1, instructor: 'Mr. Ryan Alexis Lapitan' }),
    weekly({ id: 2, instructor: 'RYAN ALEXIS LAPITAN', day_of_week: 'Wednesday' }),
    weekly({ id: 3, instructor: 'Ms. Jane Doe' })
  ]);
  assert.equal(groups.length, 2);
  const ryan = groups.find(group => group.normalizedName === 'ryan alexis lapitan');
  assert.equal(ryan.rows.length, 2);
  assert.deepEqual(ryan.instructorUserIds, [12]);
});

test('expands actual weekly records only on matching weekdays and within term dates', () => {
  const rows = [
    weekly({ id: 1 }),
    weekly({ id: 2, term_end: '2026-12-10' }),
    weekly({ id: 3, is_active: 0 }),
    weekly({ id: 4, day_of_week: 'Funday' }),
    weekly({ id: 5, start_time: '08:00:00', end_time: '08:00:00' })
  ];
  const expanded = expandWeeklyScheduleRows(rows, '2026-12-07', '2026-12-20');
  assert.deepEqual(expanded.map(item => `${item.weeklyScheduleId}:${item.date}`), [
    '1:2026-12-07', '2:2026-12-07', '1:2026-12-14'
  ]);
  assert.equal(expanded[0].timeSlot, '07:00 AM - 08:00 AM');
  assert.equal(expanded[0].approvalStatus, 'SCHEDULED');
  assert.equal(expanded[0].building, 'School Building');
  assert.equal(expanded[0].roomName, 'Room 1');
  assert.equal(expanded[0].instructorUserId, 12);
});

test('classifies the current interval start-inclusively and end-exclusively across a seven-day window', () => {
  const occurrences = expandWeeklyScheduleRows([weekly()], '2026-12-07', '2026-12-21');
  const atStart = classifyPersonScheduleWindow(occurrences, { today: '2026-12-14', nowMinutes: 420 });
  assert.equal(atStart.current.length, 1);
  assert.equal(atStart.current[0].date, '2026-12-14');
  assert.equal(atStart.previous.some(item => item.date === '2026-12-07'), true);
  assert.equal(atStart.upcoming.some(item => item.date === '2026-12-21'), true);
  const atEnd = classifyPersonScheduleWindow(occurrences, { today: '2026-12-14', nowMinutes: 480 });
  assert.equal(atEnd.current.length, 0);
  assert.equal(atEnd.previous.some(item => item.date === '2026-12-14'), true);
});
