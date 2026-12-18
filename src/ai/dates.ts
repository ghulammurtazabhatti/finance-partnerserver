import { addDays, isDateKey } from '../utils/dates';

// "today", "yesterday" or "2026-12-09" -> a date key. null = not a day we can use.
export function resolveDay(value: string, today: string): string | null {
  const v = value.trim().toLowerCase();
  if (v === 'today') return today;
  if (v === 'yesterday') return addDays(today, -1);
  return isDateKey(v) && v <= today ? v : null;
}
