// Pure analytics used by the dashboard charts (no React, no browser APIs), so the
// same functions can be unit-tested with the Node.js test runner.
import {
  RESERVATION_WINDOW_START_MINUTES,
  RESERVATION_WINDOW_END_MINUTES
} from './reservation-window.js';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const STATUS_ORDER = ['APPROVED', 'PENDING', 'REJECTED', 'EXPIRED'];

/* ---------- time helpers ---------- */

// Accepts "13:30", "1:30 PM" and "1:30PM". Returns minutes after midnight or NaN.
export function toMinutes(value) {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return NaN;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59) return NaN;
  const ap = m[3] && m[3].toUpperCase();
  if (ap) {
    if (h < 1 || h > 12) return NaN;
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
  } else if (h > 23) {
    return NaN;
  }
  return h * 60 + min;
}

export function slotRange(timeSlot) {
  const parts = String(timeSlot || '').split(/\s*(?:-|–|—|to)\s*/i);
  return [toMinutes(parts[0]), toMinutes(parts[1])];
}

export function weekdayIndex(isoDate) {
  const d = new Date(`${String(isoDate || '').slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return -1;
  const js = d.getUTCDay(); // 0 = Sunday
  return js === 0 ? 6 : js - 1; // 0 = Monday
}

/* ---------- analytics ---------- */

export function computeAnalytics({ rooms = [], reservations = [], weekly = [] }) {
  const firstHour = Math.floor(RESERVATION_WINDOW_START_MINUTES / 60);
  const lastHour = Math.ceil(RESERVATION_WINDOW_END_MINUTES / 60) - 1; // 7..20
  const hours = [];
  for (let h = firstHour; h <= lastHour; h += 1) hours.push(h);

  const status = {};
  STATUS_ORDER.forEach(key => { status[key] = 0; });
  reservations.forEach(r => {
    const key = String(r.status || '').toUpperCase();
    if (key in status) status[key] += 1;
  });

  const byWeekday = WEEKDAYS.map(() => 0);
  const byStartHour = hours.map(() => 0);
  const roomCounts = new Map();
  let decisionMinutesTotal = 0;
  let decisionCount = 0;

  reservations.forEach(r => {
    const wd = weekdayIndex(r.date);
    if (wd >= 0 && wd < WEEKDAYS.length) byWeekday[wd] += 1;
    const [start] = slotRange(r.timeSlot);
    if (Number.isFinite(start)) {
      const idx = Math.floor(start / 60) - firstHour;
      if (idx >= 0 && idx < hours.length) byStartHour[idx] += 1;
    }
    const roomKey = `${r.building || ''}||${r.roomName || ''}`;
    roomCounts.set(roomKey, (roomCounts.get(roomKey) || 0) + 1);
    if (r.submittedAt && r.decisionAt) {
      const a = new Date(r.submittedAt).getTime();
      const b = new Date(r.decisionAt).getTime();
      if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
        decisionMinutesTotal += (b - a) / 60000;
        decisionCount += 1;
      }
    }
  });

  const topRooms = [...roomCounts.entries()]
    .map(([key, count]) => ({ name: key.split('||')[1] || 'Room', building: key.split('||')[0], count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5);

  // Class-schedule load: how many distinct facilities are occupied by the
  // recurring weekly schedule in each hour of each weekday.
  const facilityTotal = Math.max(rooms.length, 1);
  const occupied = WEEKDAYS.map(() => hours.map(() => new Set()));
  const scheduledMinutesByBuilding = new Map();
  const roomById = new Map(rooms.map(r => [Number(r.id), r]));

  weekly.forEach(item => {
    const wd = WEEKDAYS.indexOf(item.dayOfWeek);
    if (wd < 0) return;
    const start = toMinutes(item.startTime);
    const end = toMinutes(item.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    hours.forEach((h, idx) => {
      const a = h * 60;
      const b = a + 60;
      if (start < b && end > a) occupied[wd][idx].add(Number(item.facilityId));
    });
    const room = roomById.get(Number(item.facilityId));
    const building = (room && room.building) || 'Unassigned';
    const clippedStart = Math.max(start, RESERVATION_WINDOW_START_MINUTES);
    const clippedEnd = Math.min(end, RESERVATION_WINDOW_END_MINUTES);
    if (clippedEnd > clippedStart) {
      scheduledMinutesByBuilding.set(building, (scheduledMinutesByBuilding.get(building) || 0) + (clippedEnd - clippedStart));
    }
  });

  // Percentage of facilities occupied, averaged over Monday to Saturday.
  const occupancyByHour = hours.map((h, idx) => {
    const total = WEEKDAYS.reduce((sum, _day, wd) => sum + occupied[wd][idx].size, 0);
    return Math.round((total / (WEEKDAYS.length * facilityTotal)) * 1000) / 10;
  });

  const occupancyByWeekday = WEEKDAYS.map((_day, wd) => {
    const total = occupied[wd].reduce((sum, set) => sum + set.size, 0);
    return Math.round((total / (hours.length * facilityTotal)) * 1000) / 10;
  });

  const buildingLoad = [...scheduledMinutesByBuilding.entries()]
    .map(([name, minutes]) => ({ name, hours: Math.round(minutes / 6) / 10 }))
    .sort((a, b) => b.hours - a.hours);

  const total = reservations.length;
  const decided = status.APPROVED + status.REJECTED;
  const approvalRate = decided ? Math.round((status.APPROVED / decided) * 100) : null;

  const peakWeekdayIdx = byWeekday.some(n => n > 0) ? byWeekday.indexOf(Math.max(...byWeekday)) : -1;
  const peakStartIdx = byStartHour.some(n => n > 0) ? byStartHour.indexOf(Math.max(...byStartHour)) : -1;
  const busiestScheduleIdx = occupancyByHour.indexOf(Math.max(...occupancyByHour));
  // The "best hour" suggestion is limited to core teaching hours (8:00 AM to 4:59 PM);
  // the first and last hours of the window are always quiet and would hide the real choice.
  const coreIdx = hours.map((h, i) => i).filter(i => hours[i] >= 8 && hours[i] <= 16);
  const coreMin = Math.min(...coreIdx.map(i => occupancyByHour[i]));
  const quietestScheduleIdx = coreIdx.find(i => occupancyByHour[i] === coreMin);
  const busiestDayIdx = occupancyByWeekday.indexOf(Math.max(...occupancyByWeekday));
  const quietestDayIdx = occupancyByWeekday.indexOf(Math.min(...occupancyByWeekday));

  return {
    hours,
    status,
    total,
    approvalRate,
    byWeekday,
    byStartHour,
    topRooms,
    occupancyByHour,
    occupancyByWeekday,
    buildingLoad,
    averageDecisionMinutes: decisionCount ? Math.round(decisionMinutesTotal / decisionCount) : null,
    hasSchedule: weekly.length > 0,
    insights: {
      peakRequestDay: peakWeekdayIdx >= 0 ? WEEKDAYS[peakWeekdayIdx] : null,
      peakRequestHour: peakStartIdx >= 0 ? hours[peakStartIdx] : null,
      busiestScheduleHour: weekly.length ? hours[busiestScheduleIdx] : null,
      quietestScheduleHour: weekly.length ? hours[quietestScheduleIdx] : null,
      busiestScheduleDay: weekly.length ? WEEKDAYS[busiestDayIdx] : null,
      quietestScheduleDay: weekly.length ? WEEKDAYS[quietestDayIdx] : null
    }
  };
}

