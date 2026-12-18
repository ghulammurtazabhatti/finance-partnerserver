import { model, Schema, type Types } from 'mongoose';

// Money put into a goal when a month is closed
export interface IGoalDeposit {
  userId: Types.ObjectId;
  goalId: Types.ObjectId;
  month: string; // "YYYY-MM"
  amount: number;
  createdAt: Date;
}

const depositSchema = new Schema<IGoalDeposit>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    goalId: { type: Schema.Types.ObjectId, ref: 'Goal', required: true },
    month: { type: String, required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const GoalDeposit = model<IGoalDeposit>('GoalDeposit', depositSchema);
