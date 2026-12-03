export const ACTIVE_RESERVATION_STATUSES = Object.freeze(['PENDING', 'APPROVED']);

export function intervalsOverlap(startA, endA, startB, endB) {
  return [startA, endA, startB, endB].every(Number.isFinite)
    && endA > startA && endB > startB
    && startA < endB && endA > startB;
}

export function isActiveReservationStatus(status) {
  return ACTIVE_RESERVATION_STATUSES.includes(String(status || '').trim().toUpperCase());
}

export function sameReservationDate(dateA, dateB) {
  return String(dateA || '').slice(0, 10) === String(dateB || '').slice(0, 10);
}

export function sameFacility(a, b) {
  if (Number(a?.facilityId ?? a?.facility_id) > 0 && Number(b?.facilityId ?? b?.facility_id) > 0) {
    return Number(a?.facilityId ?? a?.facility_id) === Number(b?.facilityId ?? b?.facility_id);
  }
  return String(a?.roomName ?? a?.room_name ?? '').trim().toLowerCase()
      === String(b?.roomName ?? b?.room_name ?? '').trim().toLowerCase()
    && String(a?.building || '').trim().toLowerCase()
      === String(b?.building || '').trim().toLowerCase();
}

export function sameRoomSameDate(existing, requested) {
  return sameReservationDate(existing?.date ?? existing?.reservation_date, requested?.date)
    && sameFacility(existing, requested);
}

export function reservationConflict(existing, requested) {
  if (!isActiveReservationStatus(existing?.status)) return false;
  if (!sameReservationDate(existing?.date ?? existing?.reservation_date, requested?.date)) return false;
  if (!sameFacility(existing, requested)) return false;
  return intervalsOverlap(existing.start, existing.end, requested.start, requested.end);
}

export function validateAttendeeCapacity({ attendees, capacity, isClassroom = false }) {
  const count = Number(attendees);
  if (!Number.isInteger(count) || count < 1) {
    return { valid: false, message: isClassroom ? 'Enter a whole number of students from 1 to 55.' : 'Enter a whole number of attendees greater than zero.' };
  }
  const max = isClassroom ? 55 : (capacity == null || Number(capacity) <= 0 ? null : Number(capacity));
  if (max != null && count > max) return { valid: false, message: `The selected facility capacity is ${max}.` };
  return { valid: true, count };
}

export function validateReservationInterval(start, end, operatingStart, operatingEnd) {
  if (![start, end].every(Number.isFinite) || start < 0 || end > 1440 || end <= start) {
    return { valid: false, code: 'INVALID_TIME', message: 'Invalid reservation time. End time must be later than start time.' };
  }
  if (start < operatingStart || end > operatingEnd) {
    return { valid: false, code: 'OUTSIDE_OPERATING_WINDOW', message: 'The requested time is outside the configured reservation hours.' };
  }
  return { valid: true };
}
