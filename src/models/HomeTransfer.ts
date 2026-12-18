import { model, Schema, type Types } from 'mongoose';

// Business money taken home. The only way business money reaches Home.
export interface IHomeTransfer {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  date: string;
  amount: number;
  note?: string;
  incomeEntryId: Types.ObjectId; // the matching Home income
  createdAt: Date;
}

const schema = new Schema<IHomeTransfer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    date: { type: String, required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
    note: String,
    incomeEntryId: { type: Schema.Types.ObjectId, ref: 'IncomeEntry', required: true },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: -1 });

export const HomeTransfer = model<IHomeTransfer>('HomeTransfer', schema);
