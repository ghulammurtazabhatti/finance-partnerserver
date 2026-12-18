import { model, Schema, type Types } from 'mongoose';

// Savings the user took out (emergency, family reward, ...)
export interface ISavingsWithdrawal {
  userId: Types.ObjectId;
  goalId?: Types.ObjectId; // empty: from money not given to a goal
  amount: number;
  reason: string;
  date: string; // "YYYY-MM-DD"
}

const schema = new Schema<ISavingsWithdrawal>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    goalId: { type: Schema.Types.ObjectId, ref: 'Goal' },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
    reason: { type: String, required: true, trim: true },
    date: { type: String, required: true },
  },
  { timestamps: true },
);

export const SavingsWithdrawal = model<ISavingsWithdrawal>('SavingsWithdrawal', schema);
