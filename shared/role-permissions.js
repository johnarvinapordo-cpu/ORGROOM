const role = value => String(value || '').trim().toUpperCase();

export function canCreateAccount(actorRole, targetRole) {
  const actor = role(actorRole), target = role(targetRole);
  if (!['TEACHER', 'ADMIN'].includes(target)) return false;
  return actor === 'SUPER_ADMIN';
  return false;
}

export function canManageAccount(actorRole, targetRole, action = 'update') {
  const actor = role(actorRole), target = role(targetRole);
  if (!['TEACHER', 'ADMIN'].includes(target)) return false;
  if (actor !== 'SUPER_ADMIN') return false;
  return ['update', 'deactivate'].includes(action);
}

// Routine reservation decisions belong exclusively to a regular Admin,
// and only for Teacher requests. Super Admin is an oversight role; it does
// not approve or reject reservations through the standard decision endpoint.
export function canReviewReservation(actorRole, requesterRole) {
  return role(actorRole) === 'ADMIN' && role(requesterRole) === 'TEACHER';
}

// Admins and Super Admins are trusted system operators; their own
// reservations are system-approved after the existing availability and
// conflict validations. Teacher reservations remain in the Admin review queue.
export function isSystemAutoApprovedReservation(requesterRole) {
  return ['ADMIN', 'SUPER_ADMIN'].includes(role(requesterRole));
}
