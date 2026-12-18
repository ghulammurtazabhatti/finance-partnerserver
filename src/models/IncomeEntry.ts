import { model, Schema, type Types } from 'mongoose';

// Side income the user recorded
export interface IIncomeEntry {
  userId: Types.ObjectId;
  sourceId: Types.ObjectId;
  date: string; // "YYYY-MM-DD"
  amount: number;
  note?: string;
}

const schema = new Schema<IIncomeEntry>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sourceId: { type: Schema.Types.ObjectId, ref: 'IncomeSource', required: true },
    date: { type: String, required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: 1 });

export const IncomeEntry = model<IIncomeEntry>('IncomeEntry', schema);
