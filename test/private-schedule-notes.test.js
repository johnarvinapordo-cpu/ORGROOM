import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const frontend = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const backend = readFileSync(new URL('../server/auth-server.js', import.meta.url), 'utf8');

test('owned calendar entries are real keyboard-accessible buttons that open private notes', () => {
  assert.match(frontend, /return item\.isOwn\?<button type="button"[^>]*className=\{`campus-schedule-event own/);
  assert.match(frontend, /onClick=\{\(\)=>openOwnScheduleEvent\(item\)\}/);
  assert.match(frontend, /Click to add\/edit private note/);
  assert.match(frontend, /PRIVATE DAY COMMENT/);
  assert.match(frontend, /Save note/);
  assert.match(styles, /\.campus-schedule-event\.own:focus-visible/);
});

test('reservation personal-note endpoints require authenticated ownership', () => {
  assert.match(backend, /app\.get\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /app\.put\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /app\.delete\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /getOwnedReservationForNote\(actor, reservationId\)/);
});

test('legacy weekly timetable ownership matches the authenticated account name even for admin roles', () => {
  assert.match(backend, /function isOwnedWeeklyScheduleRecord\(schedule, actor\)/);
  assert.match(backend, /const accountNames = \[actor\.name, actor\.full_name, actor\.fullName, actor\.display_name\]/);
  assert.match(backend, /accountNames\.includes\(instructorName\)/);
  assert.doesNotMatch(backend, /String\(actor\.role \|\| ''\)\.toUpperCase\(\) === 'TEACHER'/);
});

test('weekly personal-note endpoints enforce ownership and occurrence date', () => {
  assert.match(backend, /app\.get\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /app\.put\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /app\.delete\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /getOwnedWeeklyScheduleForNote\(actor, scheduleId\)/);
  assert.match(backend, /isOwnedScheduleOccurrence\(owned\.schedule, occurrenceDate\)/);
});

test('private notes remain scoped to the authenticated owner and are not exposed in public schedules', () => {
  assert.match(backend, /weekly_schedule_personal_notes WHERE weekly_schedule_id=\? AND owner_user_id=\? AND occurrence_date=\?/);
  assert.match(backend, /reservation_personal_notes WHERE reservation_id=\? AND owner_user_id=\?/);
  assert.match(backend, /if \(!item\.isOwn\) delete publicItem\.weeklyScheduleId/);
});

test('month calendar own-event chips open the private-note editor directly by mouse and keyboard', () => {
  assert.match(frontend, /role=\{item\.isOwn\?'button':undefined\}/);
  assert.match(frontend, /openDailyPopup\(cell\.date,event\);openOwnScheduleEvent\(item\)/);
  assert.match(frontend, /event\.key==='Enter'\|\|event\.key===' '/);
  assert.match(styles, /\.calendar-cell-event\.clickable:focus-visible/);
});

test('legacy reservation ownership is shared by the schedule feed and private-note API', () => {
  assert.match(backend, /function userOwnsReservation\(user,row\)/);
  assert.match(backend, /const own = userOwnsReservation\(actor, \{ user_id: row\.user_id, user_email: row\.user_email, user_name: row\.user_name, owner_name: row\.owner_name \}\)/);
  assert.match(backend, /SELECT id,user_id,user_email,user_name FROM reservations WHERE id=\? LIMIT 1/);
});
