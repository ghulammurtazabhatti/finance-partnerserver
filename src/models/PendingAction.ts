import { model, Schema, type Types } from 'mongoose';

import type { ActionData } from '../ai/actions';
import { CHAT_MODES, type ChatMode } from './ChatMessage';

export const ACTION_STATUSES = ['pending', 'done', 'cancelled'] as const;

// A change the AI proposed. It runs only after the user taps Yes.
export interface IPendingAction {
  userId: Types.ObjectId;
  type: ActionData['type'];
  data: ActionData;
  summary: string;
  mode: ChatMode; // the chat the card is shown in
  status: (typeof ACTION_STATUSES)[number];
  expiresAt: Date;
}

const schema = new Schema<IPendingAction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    summary: { type: String, required: true },
    mode: { type: String, enum: CHAT_MODES, default: 'home' },
    status: { type: String, enum: ACTION_STATUSES, default: 'pending' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const PendingAction = model<IPendingAction>('PendingAction', schema);
