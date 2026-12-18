import { model, Schema, type Types } from 'mongoose';

// A cache of one month's numbers, so old months are not built again on every visit
export interface IMonthSummary {
  userId: Types.ObjectId;
  month: string; // "YYYY-MM"
  income: number;
  spent: number;
  leftOver: number; // income - spent, can be negative
  savedToGoals: number;
  final: boolean; // the month is over
}

const money = { type: Number, required: true, validate: Number.isInteger };

const schema = new Schema<IMonthSummary>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true },
    income: money,
    spent: money,
    leftOver: money,
    savedToGoals: money,
    final: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ userId: 1, month: 1 }, { unique: true });

export const MonthSummary = model<IMonthSummary>('MonthSummary', schema);
