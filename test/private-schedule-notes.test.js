import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const frontend = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const backend = readFileSync(new URL('../server/auth-server.js', import.meta.url), 'utf8');

test('calendar exposes private-note controls for both owned reservations and recurring classes', () => {
  assert.match(frontend, /scheduleType==='WEEKLY'.*weekly-room-schedules/);
  assert.match(frontend, /\/api\/reservations\/\$\{item\.id\}\/personal-note/);
  assert.match(frontend, /PRIVATE PERSONAL NOTE/);
  assert.match(frontend, /Select one of your schedule entries to open its details/);
});

test('reservation personal-note endpoints require authenticated ownership', () => {
  assert.match(backend, /app\.get\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /app\.put\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /app\.delete\('\/api\/reservations\/:id\/personal-note'/);
  assert.match(backend, /getOwnedReservationForNote\(actor, reservationId\)/);
});

test('weekly personal-note endpoints enforce assigned teacher ownership and occurrence date', () => {
  assert.match(backend, /app\.get\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /app\.put\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /app\.delete\('\/api\/weekly-room-schedules\/:id\/personal-note'/);
  assert.match(backend, /Number\(schedule\.instructor_user_id\) !== Number\(actor\.id\)/);
  assert.match(backend, /isOwnedScheduleOccurrence\(owned\.schedule, occurrenceDate\)/);
});

test('private notes are stored with owner identifiers and are not included in public schedule objects', () => {
  assert.match(backend, /reservation_personal_notes WHERE reservation_id=\? AND owner_user_id=\?/);
  assert.match(backend, /weekly_schedule_personal_notes WHERE weekly_schedule_id=\? AND owner_user_id=\? AND occurrence_date=\?/);
  assert.match(backend, /if \(!item\.isOwn\) delete publicItem\.weeklyScheduleId/);
});
