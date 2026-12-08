export const normalizeChatRole = role => String(role || '').trim().toUpperCase();
export const canAccessTeacherSupportInbox = role => normalizeChatRole(role) === 'ADMIN';
export const canAccessTeacherConversation = (role, actorUserId, conversationTeacherUserId) => {
  const normalized = normalizeChatRole(role);
  if (normalized === 'ADMIN') return true;
  return normalized === 'TEACHER' && Number(actorUserId) > 0 && Number(actorUserId) === Number(conversationTeacherUserId);
};
export const canUseTeacherAdminChat = role => ['TEACHER', 'ADMIN'].includes(normalizeChatRole(role));
