import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server/auth-server.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');

const routeBlock = (route, nextRoute) => {
  const start = server.indexOf(route);
  assert.notEqual(start, -1, `Missing route ${route}`);
  const end = nextRoute ? server.indexOf(nextRoute, start + route.length) : server.length;
  return server.slice(start, end === -1 ? server.length : end);
};

test('account directory and capacity APIs require Super Admin authentication', () => {
  assert.match(routeBlock("app.get('/api/users',", "app.get('/api/users/capacity',"), /requireSuperAdminAuth\(req,res\)/);
  assert.match(routeBlock("app.get('/api/users/capacity',", "app.post('/api/users',"), /requireSuperAdminAuth\(req,res\)/);
});

test('account create, update, and deactivate APIs require Super Admin authentication', () => {
  assert.match(routeBlock("app.post('/api/users',", "app.patch('/api/users/:id',"), /requireSuperAdminAuth\(req,res\)/);
  assert.match(routeBlock("app.patch('/api/users/:id',", "app.delete('/api/users/:id',"), /requireSuperAdminAuth\(req,res\)/);
  assert.match(routeBlock("app.delete('/api/users/:id',", "// ------------------------------------------------------------\n// Super Admin system oversight"), /requireSuperAdminAuth\(req,res\)/);
});

test('regular Admin navigation and direct tab allowlist omit account management', () => {
  const adminSidebar = app.slice(app.indexOf('function AdminSidebar('), app.indexOf('function SuperAdminSidebar('));
  assert.doesNotMatch(adminSidebar, /user-management/);
  assert.match(app, /new Set\(\['home','calendar','rooms','reservations','requests','room-usage','profile','search-results','person-finder'\]\)/);
});

test('only Super Admin can render the account-management screen', () => {
  assert.match(app, /if\(tab==='user-management' && isSuperAdmin\(user\.role\)\)/);
});
