import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const UNITS = ['kg', 'litre', 'piece', 'dozen', 'pack'] as const;
export type Unit = (typeof UNITS)[number];

export interface IProduct {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  unit: Unit;
  active: boolean;
  rates: { price: number; from: string }[]; // a new rate counts from its day
}

const schema = new Schema<IProduct>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    unit: { type: String, enum: UNITS, required: true },
    active: { type: Boolean, default: true },
    rates: [
      new Schema(
        { price: { type: Number, required: true, min: 1, validate: Number.isInteger }, from: { type: String, required: true } },
        { _id: false },
      ),
    ],
  },
  { timestamps: true },
);

export const Product = model<IProduct>('Product', schema);
export type ProductDoc = HydratedDocument<IProduct>;
