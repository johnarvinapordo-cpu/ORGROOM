import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewPersonFinderHistory, classifyApprovedPersonReservations, findApprovedPersonReservationsAt } from '../shared/person-finder.js';

const reservation = (id, date, startMinutes, endMinutes, status='APPROVED', building='School Building', roomName='Room 1') => ({ id, date, startMinutes, endMinutes, status, building, roomName });

test('Person Finder separates earlier, current, and later approved reservations', () => {
  const rows = [reservation(1,'2026-12-01',500,600),reservation(2,'2026-12-02',600,700),reservation(3,'2026-12-03',600,700)];
  const result = classifyApprovedPersonReservations(rows,{today:'2026-12-02',nowMinutes:630,canViewHistory:true});
  assert.deepEqual(result.earlier.map(x=>x.id),[1]);
  assert.deepEqual(result.current.map(x=>x.id),[2]);
  assert.deepEqual(result.later.map(x=>x.id),[3]);
});

test('Person Finder hides earlier history when the actor is not authorized', () => {
  const result = classifyApprovedPersonReservations([reservation(1,'2026-12-01',500,600)],{today:'2026-12-02',nowMinutes:600,canViewHistory:false});
  assert.equal(result.earlier.length,0);
});

test('Teachers can view own history but not another account history; admins can view history', () => {
  assert.equal(canViewPersonFinderHistory('TEACHER',7,7),true);
  assert.equal(canViewPersonFinderHistory('TEACHER',8,7),false);
  assert.equal(canViewPersonFinderHistory('ADMIN',8,7),true);
  assert.equal(canViewPersonFinderHistory('SUPER_ADMIN',8,7),true);
});

test('Pending, rejected, cancelled, and expired reservations are excluded', () => {
  const rows = ['PENDING','REJECTED','CANCELLED','EXPIRED'].map((status,i)=>reservation(i+1,'2026-12-02',600,700,status));
  assert.equal(classifyApprovedPersonReservations(rows,{today:'2026-12-02',nowMinutes:630}).current.length,0);
});

test('Date/time lookup includes start boundary and excludes end boundary', () => {
  const rows=[reservation(1,'2026-12-02',600,660)];
  assert.equal(findApprovedPersonReservationsAt(rows,'2026-12-02',600).length,1);
  assert.equal(findApprovedPersonReservationsAt(rows,'2026-12-02',660).length,0);
});

test('Date/time lookup applies building and room filters and preserves overlaps', () => {
  const rows=[reservation(1,'2026-12-02',600,660,'APPROVED','School Building','Room 1'),reservation(2,'2026-12-02',630,690,'APPROVED','CFL','Lecture Room')];
  assert.equal(findApprovedPersonReservationsAt(rows,'2026-12-02',640).length,2);
  assert.equal(findApprovedPersonReservationsAt(rows,'2026-12-02',640,{building:'CFL'}).length,1);
  assert.equal(findApprovedPersonReservationsAt(rows,'2026-12-02',640,{room:'room 1'}).length,1);
});

test('Person Finder building and room filters use exact facility values, not partial matches', () => {
  const rows = [
    reservation(1,'2026-12-02',600,660,'APPROVED','School Building','Room 1'),
    reservation(2,'2026-12-02',600,660,'APPROVED','School Building Annex','Room 10')
  ];
  assert.deepEqual(findApprovedPersonReservationsAt(rows,'2026-12-02',630,{building:'School Building'}).map(x=>x.id),[1]);
  assert.deepEqual(findApprovedPersonReservationsAt(rows,'2026-12-02',630,{room:'Room 1'}).map(x=>x.id),[1]);
});

test('Unknown roles cannot inherit Person Finder historical access', () => {
  assert.equal(canViewPersonFinderHistory('GUEST',7,7),false);
  assert.equal(canViewPersonFinderHistory('TEACHER',7,8),false);
});

test('Person Finder classifies same-day earlier and later reservations around Manila campus time', () => {
  const rows = [
    reservation(1, '2026-12-02', 480, 540),
    reservation(2, '2026-12-02', 600, 660),
    reservation(3, '2026-12-02', 720, 780)
  ];
  const result = classifyApprovedPersonReservations(rows, {
    today: '2026-12-02', nowMinutes: 630, canViewHistory: true
  });
  assert.deepEqual(result.earlier.map(item => item.id), [1]);
  assert.deepEqual(result.current.map(item => item.id), [2]);
  assert.deepEqual(result.later.map(item => item.id), [3]);
});

test('Person Finder does not mark a reservation current at its end boundary', () => {
  const result = classifyApprovedPersonReservations(
    [reservation(1, '2026-12-02', 600, 660)],
    { today: '2026-12-02', nowMinutes: 660, canViewHistory: true }
  );
  assert.equal(result.current.length, 0);
  assert.equal(result.earlier.length, 1);
});
