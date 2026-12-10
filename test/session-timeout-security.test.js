import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server/auth-server.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const db = await readFile(new URL('../server/db.js', import.meta.url), 'utf8');

const between = (source, start, end) => {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = end ? source.indexOf(end, from + start.length) : source.length;
  return source.slice(from, to < 0 ? source.length : to);
};

test('server keeps the 12-hour absolute lifetime and defaults to a 15-minute idle limit', () => {
  assert.match(server, /const SESSION_TTL_MS = 12 \* 60 \* 60 \* 1000/);
  assert.match(server, /SESSION_IDLE_TIMEOUT_MS = Math\.max\(60_000, Number\.parseInt\(process\.env\.SESSION_IDLE_TIMEOUT_MS \|\| '', 10\) \|\| 15 \* 60 \* 1000\)/);
});

test('ordinary authenticated requests do not refresh last_seen_at', () => {
  const auth = between(server, 'async function currentUser(req){', 'async function requireAuth(req,res){');
  assert.doesNotMatch(auth, /UPDATE auth_sessions SET last_seen_at/);
  assert.match(auth, /idle_expired/);
  assert.match(auth, /USER_AUTO_LOGOUT_INACTIVITY/);
});

test('only the explicit authenticated activity endpoint refreshes last_seen_at', () => {
  const activity = between(server, "app.post('/api/auth/activity'", '// Onboarding completion');
  assert.match(activity, /requireAuth\(req,res\)/);
  assert.match(activity, /UPDATE auth_sessions SET last_seen_at=UTC_TIMESTAMP\(\)/);
  assert.match(activity, /last_seen_at>UTC_TIMESTAMP\(\) - INTERVAL/);
});

test('auth_sessions already provides absolute expiry and last meaningful activity timestamps', () => {
  const schema = between(db, 'CREATE TABLE IF NOT EXISTS auth_sessions', '`);');
  assert.match(schema, /expires_at DATETIME NOT NULL/);
  assert.match(schema, /last_seen_at DATETIME NOT NULL/);
});

test('frontend warns at 13 minutes, synchronizes activity, and asks the backend before staying logged in', () => {
  assert.match(app, /SESSION_WARNING_MS = Math\.max\(0, SESSION_IDLE_TIMEOUT_MS - 2 \* 60 \* 1000\)/);
  assert.match(app, /new BroadcastChannel\('reroom-auth-session'\)/);
  assert.match(app, /localStorage\.setItem\(SESSION_ACTIVITY_KEY/);
  assert.match(app, /api\('\/api\/auth\/activity',\{method:'POST'\}\)/);
  assert.match(app, /Stay Logged In/);
  assert.match(app, /Any unsaved changes may be lost/);
});
