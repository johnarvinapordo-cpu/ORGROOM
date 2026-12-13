export function classifyScheduleTimeStatus({ date, startMinutes, endMinutes, today, nowMinutes }) {
  const start = Number(startMinutes);
  const end = Number(endMinutes);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || '')) || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'UNKNOWN';
  if (date < today || (date === today && nowMinutes >= end)) return 'COMPLETED';
  if (date > today || (date === today && nowMinutes < start)) return 'UPCOMING';
  return 'ONGOING';
}

export function campusIntervalsOverlap(firstStart, firstEnd, secondStart, secondEnd) {
  const a = Number(firstStart), b = Number(firstEnd), c = Number(secondStart), d = Number(secondEnd);
  return Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d) && b > a && d > c && a < d && c < b;
}
