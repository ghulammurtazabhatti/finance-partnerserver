import { model, Schema, type Types } from 'mongoose';

export const BUSINESS_TYPES = ['milk', 'kiryana', 'medical', 'other'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

// One business per user for now. Its money is separate from home money.
export interface IBusiness {
  userId: Types.ObjectId;
  name: string;
  type: BusinessType;
  openingInvestment: number; // whole rupees
  startDate: string; // "YYYY-MM-DD"
  timezone: string;
}

const schema = new Schema<IBusiness>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: BUSINESS_TYPES, required: true },
    openingInvestment: { type: Number, required: true, min: 0, validate: Number.isInteger },
    startDate: { type: String, required: true },
    timezone: { type: String, required: true },
  },
  { timestamps: true },
);

export const Business = model<IBusiness>('Business', schema);
