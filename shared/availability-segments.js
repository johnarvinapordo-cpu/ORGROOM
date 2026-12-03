export function buildRoomAvailabilitySegments(weeklyRows, reservationRows, operatingStart, operatingEnd, parseClock, parseSlot) {
  const points = new Set([operatingStart, operatingEnd]);
  const intervals = [];
  for (const row of weeklyRows || []) {
    const start = parseClock(row.start_time), end = parseClock(row.end_time);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const a = Math.max(operatingStart, start), b = Math.min(operatingEnd, end);
      if (b > a) { intervals.push({ start:a, end:b, status:'OCCUPIED' }); points.add(a); points.add(b); }
    }
  }
  for (const row of reservationRows || []) {
    const [rawStart, rawEnd] = parseSlot(row.time_slot);
    if (Number.isFinite(rawStart) && Number.isFinite(rawEnd) && rawEnd > rawStart) {
      const a = Math.max(operatingStart, rawStart), b = Math.min(operatingEnd, rawEnd);
      if (b > a) {
        intervals.push({ start:a, end:b, status:String(row.status || '').toUpperCase() === 'PENDING' ? 'PENDING' : 'OCCUPIED' });
        points.add(a); points.add(b);
      }
    }
  }
  const sorted = [...points].sort((a,b) => a-b);
  const segments = [];
  for (let i=0; i<sorted.length-1; i++) {
    const start = sorted[i], end = sorted[i+1];
    if (end <= start) continue;
    const active = intervals.filter(item => item.start < end && item.end > start);
    let status = 'AVAILABLE';
    if (active.some(item => item.status === 'OCCUPIED')) status = 'OCCUPIED';
    else if (active.some(item => item.status === 'PENDING')) status = 'PENDING';
    const last = segments[segments.length-1];
    if (last && last.status === status && last.end === start) last.end = end;
    else segments.push({ start, end, status, label:status === 'AVAILABLE' ? 'Available' : status === 'PENDING' ? 'Pending reservation request' : 'Occupied / scheduled' });
  }
  return segments;
}
