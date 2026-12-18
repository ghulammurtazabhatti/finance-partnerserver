import { model, Schema, type Types } from 'mongoose';

// One closed month: how much the user saved and where it went
export interface IMonthClose {
  userId: Types.ObjectId;
  month: string; // "YYYY-MM"
  amount: number;
  splits: { goalId: Types.ObjectId; amount: number }[];
  savingGoal: number; // the monthly saving goal on the day of closing
  closedAt: Date;
}

const rupees = { type: Number, required: true, min: 1, validate: Number.isInteger };

const schema = new Schema<IMonthClose>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  month: { type: String, required: true },
  amount: rupees,
  splits: [new Schema({ goalId: { type: Schema.Types.ObjectId, ref: 'Goal', required: true }, amount: rupees }, { _id: false })],
  savingGoal: rupees,
  closedAt: { type: Date, default: () => new Date() },
});

schema.index({ userId: 1, month: 1 }, { unique: true });

export const MonthClose = model<IMonthClose>('MonthClose', schema);
