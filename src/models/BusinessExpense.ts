import { model, Schema, type Types } from 'mongoose';

export const EXPENSE_CATEGORIES = ['stock', 'rent', 'bills', 'salary', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface IBusinessExpense {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  date: string;
  name: string;
  category: ExpenseCategory;
  amount: number;
}

const schema = new Schema<IBusinessExpense>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    date: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: -1 });

export const BusinessExpense = model<IBusinessExpense>('BusinessExpense', schema);
