// Pure helpers for reservation-based Person Finder classification.
export function canViewPersonFinderHistory(actorRole, targetUserId, actorUserId) {
  const role = String(actorRole || '').trim().toUpperCase();
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  return role === 'TEACHER' && Number(targetUserId) === Number(actorUserId);
}

export function classifyApprovedPersonReservations(items, {
  today,
  nowMinutes,
  canViewHistory = false,
  upcomingThrough = today
} = {}) {
  const result = { earlier: [], current: [], upcoming: [] };
  for (const item of items || []) {
    if (String(item.status || '').toUpperCase() !== 'APPROVED') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ''))) continue;
    if (!Number.isFinite(item.startMinutes) || !Number.isFinite(item.endMinutes) || item.endMinutes <= item.startMinutes) continue;

    if (item.date === today && item.endMinutes <= nowMinutes) {
      if (canViewHistory) result.earlier.push(item);
      continue;
    }
    if (item.date === today && item.startMinutes <= nowMinutes && nowMinutes < item.endMinutes) {
      result.current.push(item);
      continue;
    }
    if (item.date >= today && item.date <= upcomingThrough &&
        (item.date > today || item.startMinutes > nowMinutes)) {
      result.upcoming.push(item);
    }
  }
  result.earlier.sort((a,b)=>a.startMinutes-b.startMinutes);
  result.current.sort((a,b)=>a.startMinutes-b.startMinutes);
  result.upcoming.sort((a,b)=>a.date.localeCompare(b.date) || a.startMinutes-b.startMinutes);
  return result;
}
