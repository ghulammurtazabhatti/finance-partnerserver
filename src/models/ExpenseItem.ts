import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const ITEM_TYPES = ['monthly', 'weekly', 'daily'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export interface IExpenseItem {
  userId: Types.ObjectId;
  type: ItemType;
  name: string;
  amount: number; // whole rupees
  active: boolean;
  dueDay?: number; // 1-31, monthly only
  weekday?: number; // 0-6, weekly only
  isCustom: boolean;
}

const expenseItemSchema = new Schema<IExpenseItem>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ITEM_TYPES, required: true },
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0, validate: Number.isInteger },
    active: { type: Boolean, default: true },
    dueDay: { type: Number, min: 1, max: 31 },
    weekday: { type: Number, min: 0, max: 6 },
    isCustom: { type: Boolean, default: false },
  },
  { timestamps: true },
);

expenseItemSchema.index({ userId: 1, type: 1 });

export const ExpenseItem = model<IExpenseItem>('ExpenseItem', expenseItemSchema);
export type ExpenseItemDoc = HydratedDocument<IExpenseItem>;

export function toPublicItem(item: ExpenseItemDoc) {
  return {
    id: item.id as string,
    type: item.type,
    name: item.name,
    amount: item.amount,
    active: item.active,
    dueDay: item.dueDay ?? null,
    weekday: item.weekday ?? null,
    isCustom: item.isCustom,
  };
}
