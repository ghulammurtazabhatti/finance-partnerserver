// Items are never changed "in the past". Each item is valid from activeFrom to activeTo.
import { addDays, dateKeyIn } from '../utils/dates';

export type ItemPeriod = {
  activeFrom?: string;
  activeTo?: string | null;
  active: boolean;
  createdAt?: Date;
};

// Items saved before activeFrom existed: use the day they were created
export function startOf(item: ItemPeriod, timeZone: string): string {
  return item.activeFrom ?? dateKeyIn(timeZone, item.createdAt ?? new Date());
}

export function isActiveOn(item: ItemPeriod, date: string, timeZone: string): boolean {
  // Turned off before items had dates: we do not know when, so never count it
  if (!item.active && !item.activeTo) return false;
  return startOf(item, timeZone) <= date && (!item.activeTo || item.activeTo >= date);
}

// The last day of an item that is removed or replaced today
export function endDate(today: string): string {
  return addDays(today, -1);
}
