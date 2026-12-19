import { model, Schema, type Types } from 'mongoose';

type Line = { productId: Types.ObjectId; qty: number };

// What was different for one customer on one day. Regular orders are not copied day by day.
export interface IDeliveryChange {
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  customerId: Types.ObjectId;
  date: string;
  skipped: boolean;
  extra: (Line & { credit: boolean })[];
  qty: Line[]; // instead of the regular quantity
}

const productId = { type: Schema.Types.ObjectId, ref: 'Product', required: true };
const quantity = { type: Number, required: true };

const schema = new Schema<IDeliveryChange>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    date: { type: String, required: true },
    skipped: { type: Boolean, default: false },
    extra: [new Schema({ productId, qty: quantity, credit: { type: Boolean, required: true } }, { _id: false })],
    qty: [new Schema({ productId, qty: quantity }, { _id: false })],
  },
  { timestamps: true },
);

schema.index({ customerId: 1, date: 1 }, { unique: true, partialFilterExpression: { date: { $exists: true } } });

export const DeliveryChange = model<IDeliveryChange>('DeliveryChange', schema);
