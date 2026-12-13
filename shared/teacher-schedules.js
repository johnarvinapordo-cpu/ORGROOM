const WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  timeZone: 'UTC'
});

const DAY_NAMES = new Set([
  'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'
]);

export function normalizeInstructorName(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/^(?:mr|mrs|ms|miss|dr|prof|professor)\.?\s+/i, '')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function dateAddDaysISO(value, days) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match || !Number.isInteger(days)) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days, 12));
  if (!Number.isFinite(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function clock24ToMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

export function formatMinuteClock(value) {
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 24 * 60) return 'Time unavailable';
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const hour12 = hour24 % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${hour24 >= 12 ? 'PM' : 'AM'}`;
}

function validISODate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) &&
    Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

export function expandWeeklyScheduleRows(rows, startDate, endDate) {
  if (!validISODate(startDate) || !validISODate(endDate) || endDate < startDate) return [];
  const dates = [];
  for (let cursor = startDate; cursor <= endDate; cursor = dateAddDaysISO(cursor, 1)) {
    if (!cursor) break;
    dates.push(cursor);
    if (dates.length > 46) break;
  }

  const result = [];
  for (const row of rows || []) {
    if (!row || Number(row.is_active) !== 1 && row.is_active !== true) continue;
    const teacherName = String(row.instructor || '').trim();
    const dayOfWeek = String(row.day_of_week || '').trim().toUpperCase();
    if (!teacherName || !DAY_NAMES.has(dayOfWeek)) continue;
    const startMinutes = clock24ToMinutes(row.start_time);
    const endMinutes = clock24ToMinutes(row.end_time);
    if (startMinutes == null || endMinutes == null || endMinutes <= startMinutes) continue;
    const termStart = row.term_start ? String(row.term_start).slice(0, 10) : '';
    const termEnd = row.term_end ? String(row.term_end).slice(0, 10) : '';

    for (const date of dates) {
      if (termStart && date < termStart) continue;
      if (termEnd && date > termEnd) continue;
      const dayName = WEEKDAY_FORMATTER.format(new Date(`${date}T12:00:00Z`)).toUpperCase();
      if (dayName !== dayOfWeek) continue;
      const timeSlot = `${formatMinuteClock(startMinutes)} - ${formatMinuteClock(endMinutes)}`;
      const activityName = String(row.activity_name || row.course_title || 'Class schedule').trim();
      const activityDetails = [row.course_code, row.course_title && row.course_title !== activityName ? row.course_title : '', row.program, row.year_block]
        .map(value => String(value || '').trim())
        .filter(Boolean)
        .join(' · ');
      result.push({
        id: `W-${Number(row.id)}-${date}`,
        weeklyScheduleId: Number(row.id),
        date,
        teacherName,
        instructorUserId: row.instructor_user_id == null ? null : Number(row.instructor_user_id),
        timeSlot,
        startTime: formatMinuteClock(startMinutes),
        endTime: formatMinuteClock(endMinutes),
        startMinutes,
        endMinutes,
        building: String(row.facility_building || row.building || 'Building not specified'),
        roomName: String(row.facility_name || row.room_name || 'Room not specified'),
        facilityId: row.facility_id == null ? null : Number(row.facility_id),
        floor: String(row.facility_floor || ''),
        purpose: activityName,
        activityName,
        activityDetails,
        approvalStatus: 'SCHEDULED',
        status: 'SCHEDULED',
        scheduleType: 'WEEKLY',
        timeStatus: 'UPCOMING',
        isOwn: false
      });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes || a.teacherName.localeCompare(b.teacherName) || a.weeklyScheduleId - b.weeklyScheduleId);
}

export function classifyPersonScheduleWindow(items, { today, nowMinutes } = {}) {
  const result = { previous: [], current: [], upcoming: [] };
  for (const item of items || []) {
    if (!validISODate(item.date) || !Number.isFinite(item.startMinutes) || !Number.isFinite(item.endMinutes) || item.endMinutes <= item.startMinutes) continue;
    if (item.date < today || (item.date === today && item.endMinutes <= nowMinutes)) {
      result.previous.push(item);
    } else if (item.date === today && item.startMinutes <= nowMinutes && nowMinutes < item.endMinutes) {
      result.current.push(item);
    } else {
      result.upcoming.push(item);
    }
  }
  const compare = (a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes || String(a.id).localeCompare(String(b.id));
  result.previous.sort(compare);
  result.current.sort(compare);
  result.upcoming.sort(compare);
  return result;
}

export function dedupeInstructorRows(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const key = normalizeInstructorName(row.instructor);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { normalizedName: key, name: String(row.instructor).trim(), aliases: new Set(), rows: [], instructorUserIds: new Set() });
    const group = groups.get(key);
    group.aliases.add(String(row.instructor).trim());
    group.rows.push(row);
    if (row.instructor_user_id != null && Number(row.instructor_user_id) > 0) group.instructorUserIds.add(Number(row.instructor_user_id));
    if (String(row.instructor).trim().length > group.name.length) group.name = String(row.instructor).trim();
  }
  return [...groups.values()].map(group => ({
    ...group,
    aliases: [...group.aliases],
    instructorUserIds: [...group.instructorUserIds]
  }));
}
