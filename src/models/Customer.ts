import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const PAYMENT_TYPES = ['monthly', 'cash'] as const; // monthly = on credit, paid later
export type PaymentType = (typeof PAYMENT_TYPES)[number];

// A daily order. It is never changed in the past: a new quantity is a new entry from today.
export interface IRegular {
  productId: Types.ObjectId;
  qty: number;
  from: string;
  to?: string; // the last day it counts
  credit: boolean;
  paused?: boolean; // stopped with the customer: comes back when they are active again
}

export interface ICustomer {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  phone: string; // +92XXXXXXXXXX
  address?: string;
  startDate: string;
  paymentType: PaymentType;
  dueDay: number;
  regular: IRegular[];
  active: boolean;
  notes?: string;
}

const regular = new Schema<IRegular>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    qty: { type: Number, required: true },
    from: { type: String, required: true },
    to: String,
    credit: { type: Boolean, required: true },
    paused: Boolean,
  },
  { _id: false },
);

const schema = new Schema<ICustomer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true },
    address: { type: String, trim: true },
    startDate: { type: String, required: true },
    paymentType: { type: String, enum: PAYMENT_TYPES, default: 'monthly' },
    dueDay: { type: Number, default: 5, min: 1, max: 28 },
    regular: [regular],
    active: { type: Boolean, default: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

schema.index({ businessId: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $exists: true } } });

export const Customer = model<ICustomer>('Customer', schema);
export type CustomerDoc = HydratedDocument<ICustomer>;
