import { model, Schema, type Types } from 'mongoose';

import type { Unit } from './Product';

export interface ISale {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  date: string;
  productId?: Types.ObjectId; // empty: only a total was given
  name?: string; // product name, unit and price as they were when sold
  unit?: Unit;
  qty?: number; // can be 0.25
  unitPrice?: number;
  total: number; // whole rupees
  paymentType: 'cash' | 'credit';
  customerId?: Types.ObjectId;
  note?: string;
  createdBy: 'chat' | 'form';
  createdAt: Date;
}

const schema = new Schema<ISale>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    date: { type: String, required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    name: String,
    unit: String,
    qty: Number,
    unitPrice: Number,
    total: { type: Number, required: true, min: 1, validate: Number.isInteger },
    paymentType: { type: String, enum: ['cash', 'credit'], default: 'cash' },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    note: String,
    createdBy: { type: String, enum: ['chat', 'form'], required: true },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: -1 });

export const Sale = model<ISale>('Sale', schema);
