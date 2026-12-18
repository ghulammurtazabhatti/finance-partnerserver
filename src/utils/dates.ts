// Dates are "YYYY-MM-DD" strings. "Today" depends on the user's time zone.
// Maths on these keys is done in UTC, so daylight saving can never shift a day.

export function dateKeyIn(timeZone: string, date: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

const toUtc = (key: string) => new Date(key + 'T00:00:00Z');

export function addDays(key: string, days: number): string {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// 0 = Sunday
export function weekdayOf(key: string): number {
  return toUtc(key).getUTCDay();
}

// month is "YYYY-MM"
export function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

// True only for real dates: "2026-02-30" is false
export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = toUtc(value);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
