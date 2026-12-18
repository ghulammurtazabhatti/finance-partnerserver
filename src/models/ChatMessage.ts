import { model, Schema, type Types } from 'mongoose';

export const CHAT_MODES = ['home', 'business'] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

// Messages saved before business mode have no mode: they are home
export const inMode = (mode: ChatMode): { mode: ChatMode | { $ne: ChatMode } } => ({ mode: mode === 'business' ? 'business' : { $ne: 'business' } });

export interface IChatMessage {
  userId: Types.ObjectId;
  role: 'user' | 'bot';
  text: string;
  voice?: boolean; // the words were spoken
  mode: ChatMode; // home and business chats are kept apart
  actionId?: Types.ObjectId;
  createdAt: Date;
}

const schema = new Schema<IChatMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'bot'], required: true },
    text: { type: String, required: true },
    voice: { type: Boolean, default: false },
    mode: { type: String, enum: CHAT_MODES, default: 'home' },
    actionId: { type: Schema.Types.ObjectId, ref: 'PendingAction' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ userId: 1, _id: -1 });

export const ChatMessage = model<IChatMessage>('ChatMessage', schema);
