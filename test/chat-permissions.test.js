import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessTeacherSupportInbox, canAccessTeacherConversation, canUseTeacherAdminChat } from '../shared/chat-permissions.js';

test('only regular Admin can access the Teacher support inbox', () => {
  assert.equal(canAccessTeacherSupportInbox('ADMIN'), true);
  assert.equal(canAccessTeacherSupportInbox('TEACHER'), false);
  assert.equal(canAccessTeacherSupportInbox('SUPER_ADMIN'), false);
});

test('Teacher can access only their own conversation; Admin can access all Teacher conversations', () => {
  assert.equal(canAccessTeacherConversation('TEACHER', 10, 10), true);
  assert.equal(canAccessTeacherConversation('TEACHER', 10, 11), false);
  assert.equal(canAccessTeacherConversation('ADMIN', 20, 11), true);
  assert.equal(canAccessTeacherConversation('SUPER_ADMIN', 30, 11), false);
});

test('only Teachers and regular Admins can use Teacher-Admin chat APIs', () => {
  assert.equal(canUseTeacherAdminChat('TEACHER'), true);
  assert.equal(canUseTeacherAdminChat('ADMIN'), true);
  assert.equal(canUseTeacherAdminChat('SUPER_ADMIN'), false);
});
