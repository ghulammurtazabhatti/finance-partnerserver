import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

// Only the CHANGES of one day. The normal items are never copied here.
export interface IDayLog {
  userId: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  skipped: Types.ObjectId[]; // daily items that were not bought
  extras: { _id: Types.ObjectId; name: string; amount: number }[];
  confirmed: boolean;
  noIncome: Types.ObjectId[]; // side sources answered with "Nothing today"
}

const extraSchema = new Schema({
  name: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0, validate: Number.isInteger },
});

const dayLogSchema = new Schema<IDayLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    skipped: [{ type: Schema.Types.ObjectId, ref: 'ExpenseItem' }],
    extras: [extraSchema],
    confirmed: { type: Boolean, default: false },
    noIncome: [{ type: Schema.Types.ObjectId, ref: 'IncomeSource' }],
  },
  { timestamps: true },
);

dayLogSchema.index({ userId: 1, date: 1 }, { unique: true });

export const DayLog = model<IDayLog>('DayLog', dayLogSchema);
export type DayLogDoc = HydratedDocument<IDayLog>;
