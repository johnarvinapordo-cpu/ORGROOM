// Pure helpers for reservation-based Person Finder classification.
export function canViewPersonFinderHistory(actorRole, targetUserId, actorUserId) {
  const role = String(actorRole || '').trim().toUpperCase();
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  return role === 'TEACHER' && Number(targetUserId) === Number(actorUserId);
}

export function classifyApprovedPersonReservations(items, { today, nowMinutes, canViewHistory = false, building = '', room = '' } = {}) {
  const result = { earlier: [], current: [], later: [] };
  const buildingNeedle = String(building || '').trim().toLowerCase();
  const roomNeedle = String(room || '').trim().toLowerCase();
  for (const item of items || []) {
    if (String(item.status || '').toUpperCase() !== 'APPROVED') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ''))) continue;
    if (!Number.isFinite(item.startMinutes) || !Number.isFinite(item.endMinutes) || item.endMinutes <= item.startMinutes) continue;
    if (buildingNeedle && String(item.building || '').trim().toLowerCase() !== buildingNeedle) continue;
    if (roomNeedle && String(item.roomName || '').trim().toLowerCase() !== roomNeedle) continue;
    if (item.date < today || (item.date === today && item.endMinutes <= nowMinutes)) {
      if (canViewHistory) result.earlier.push(item);
    } else if (item.date === today && item.startMinutes <= nowMinutes && nowMinutes < item.endMinutes) {
      result.current.push(item);
    } else result.later.push(item);
  }
  return result;
}

export function findApprovedPersonReservationsAt(items, date, minutes, { building = '', room = '' } = {}) {
  const buildingNeedle = String(building || '').trim().toLowerCase();
  const roomNeedle = String(room || '').trim().toLowerCase();
  return (items || []).filter(item =>
    String(item.status || '').toUpperCase() === 'APPROVED' &&
    item.date === date && Number.isFinite(item.startMinutes) && Number.isFinite(item.endMinutes) &&
    item.startMinutes <= minutes && minutes < item.endMinutes &&
    (!buildingNeedle || String(item.building || '').trim().toLowerCase() === buildingNeedle) &&
    (!roomNeedle || String(item.roomName || '').trim().toLowerCase() === roomNeedle)
  );
}
