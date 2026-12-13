import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewPersonFinderHistory, classifyApprovedPersonReservations } from '../shared/person-finder.js';

const reservation = (id, date, startMinutes, endMinutes, status='APPROVED', building='School Building', roomName='Room 1') => ({ id, date, startMinutes, endMinutes, status, building, roomName });

test('Person Finder separates previous today, current, and upcoming reservations', () => {
  const rows = [
    reservation(1,'2026-12-02',480,540),
    reservation(2,'2026-12-02',600,660),
    reservation(3,'2026-12-02',720,780),
    reservation(4,'2026-12-03',600,700)
  ];
  const result = classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:630,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  assert.deepEqual(result.earlier.map(x=>x.id),[1]);
  assert.deepEqual(result.current.map(x=>x.id),[2]);
  assert.deepEqual(result.upcoming.map(x=>x.id),[3,4]);
});

test('Previous locations are limited to today and hidden without history permission', () => {
  const rows = [
    reservation(1,'2026-12-01',500,600),
    reservation(2,'2026-12-02',500,600)
  ];
  const authorized = classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:630,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  const unauthorized = classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:630,canViewHistory:false,upcomingThrough:'2026-12-08'
  });
  assert.deepEqual(authorized.earlier.map(x=>x.id),[2]);
  assert.equal(unauthorized.earlier.length,0);
});

test('Teachers can view own history but not another account history; admins can view history', () => {
  assert.equal(canViewPersonFinderHistory('TEACHER',7,7),true);
  assert.equal(canViewPersonFinderHistory('TEACHER',8,7),false);
  assert.equal(canViewPersonFinderHistory('ADMIN',8,7),true);
  assert.equal(canViewPersonFinderHistory('SUPER_ADMIN',8,7),true);
});

test('Pending, rejected, cancelled, and expired reservations are excluded', () => {
  const rows = ['PENDING','REJECTED','CANCELLED','EXPIRED'].map((status,i)=>reservation(i+1,'2026-12-02',600,700,status));
  const result=classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:630,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  assert.equal(result.current.length,0);
  assert.equal(result.upcoming.length,0);
});

test('Current reservation starts inclusively and ends exclusively', () => {
  const atStart=classifyApprovedPersonReservations([reservation(1,'2026-12-02',600,660)],{
    today:'2026-12-02',nowMinutes:600,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  const atEnd=classifyApprovedPersonReservations([reservation(1,'2026-12-02',600,660)],{
    today:'2026-12-02',nowMinutes:660,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  assert.equal(atStart.current.length,1);
  assert.equal(atEnd.current.length,0);
  assert.equal(atEnd.earlier.length,1);
});

test('Upcoming reservations are limited to the seven-calendar-day window', () => {
  const rows = [
    reservation(1,'2026-12-02',700,760),
    reservation(2,'2026-12-08',700,760),
    reservation(3,'2026-12-09',700,760),
    reservation(4,'2026-12-01',700,760)
  ];
  const result=classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:600,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  assert.deepEqual(result.upcoming.map(x=>x.id),[1,2]);
  assert.equal(result.earlier.length,0);
});

test('Conflicting approved reservations remain visible as separate current records', () => {
  const rows = [
    reservation(1,'2026-12-02',600,660),
    reservation(2,'2026-12-02',630,690)
  ];
  const result=classifyApprovedPersonReservations(rows,{
    today:'2026-12-02',nowMinutes:640,canViewHistory:true,upcomingThrough:'2026-12-08'
  });
  assert.deepEqual(result.current.map(x=>x.id),[1,2]);
});
