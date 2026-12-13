// Pure helpers for actual usage sessions. Reservation schedule timestamps remain separate.
export function isWithinApprovedUsageWindow(startMs, endMs, nowMs) {
  const start = Number(startMs), end = Number(endMs), now = Number(nowMs);
  return Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(now) && start <= now && now < end;
}

export function elapsedUsageSeconds(startValue, endValue = null, nowMs = Date.now()) {
  const start = typeof startValue === 'number' ? startValue : Date.parse(String(startValue || ''));
  const end = endValue == null ? Number(nowMs) : (typeof endValue === 'number' ? endValue : Date.parse(String(endValue || '')));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 1000);
}
