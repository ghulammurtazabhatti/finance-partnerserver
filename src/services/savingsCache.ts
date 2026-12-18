// Called when something in a month changes: its cached numbers are built again next time
import { MonthSummary } from '../models/MonthSummary';

export async function forgetMonth(userId: string, date: string) {
  await MonthSummary.deleteOne({ userId, month: date.slice(0, 7) });
}
