import { model, Schema, type Types } from 'mongoose';

import type { ActionData } from '../ai/actions';

export const ACTION_STATUSES = ['pending', 'done', 'cancelled'] as const;

// A change the AI proposed. It runs only after the user taps Yes.
export interface IPendingAction {
  userId: Types.ObjectId;
  type: ActionData['type'];
  data: ActionData;
  summary: string;
  status: (typeof ACTION_STATUSES)[number];
  expiresAt: Date;
}

const schema = new Schema<IPendingAction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    summary: { type: String, required: true },
    status: { type: String, enum: ACTION_STATUSES, default: 'pending' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const PendingAction = model<IPendingAction>('PendingAction', schema);
