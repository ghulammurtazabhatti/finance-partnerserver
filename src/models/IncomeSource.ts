import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const INCOME_KINDS = ['fixed', 'side'] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];

export interface IIncomeSource {
  userId: Types.ObjectId;
  name: string; // "Salary", "Shop", "Freelance"...
  kind: IncomeKind; // fixed: same every month. side: counts only when recorded.
  amount: number; // fixed only (whole rupees), 0 for side
  // Old amounts of a fixed source: each counts from its month on. Empty = never changed.
  history: { from: string; amount: number }[];
  activeFrom: string; // "YYYY-MM-DD"
  activeTo: string | null; // null = still running
  askNightly: boolean; // side only
  businessId?: Types.ObjectId; // filled only by "Transfer to home" of this business
}

const schema = new Schema<IIncomeSource>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: INCOME_KINDS, required: true },
    amount: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    history: [new Schema({ from: { type: String, required: true }, amount: { type: Number, required: true } }, { _id: false })],
    activeFrom: { type: String, required: true },
    activeTo: { type: String, default: null },
    askNightly: { type: Boolean, default: false },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business' },
  },
  { timestamps: true },
);

export const IncomeSource = model<IIncomeSource>('IncomeSource', schema);
export type IncomeSourceDoc = HydratedDocument<IIncomeSource>;
