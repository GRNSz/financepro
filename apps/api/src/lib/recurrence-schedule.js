function dateForDay(reference, day) {
  const date = new Date(`${reference}T12:00:00Z`);
  const finalDay = Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate());
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), finalDay)).toISOString().slice(0, 10);
}

export function nextOccurrenceOn(day, reference = new Date().toISOString().slice(0, 10)) {
  const candidate = dateForDay(reference, day);
  if (candidate >= reference) return candidate;
  const nextMonth = new Date(`${reference}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
  return dateForDay(nextMonth.toISOString().slice(0, 10), day);
}

export function followingOccurrenceOn(occurrence, day) {
  const nextMonth = new Date(`${occurrence}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
  return dateForDay(nextMonth.toISOString().slice(0, 10), day);
}
