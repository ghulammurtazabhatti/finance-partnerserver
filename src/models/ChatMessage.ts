import { model, Schema, type Types } from 'mongoose';

export interface IChatMessage {
  userId: Types.ObjectId;
  role: 'user' | 'bot';
  text: string;
  actionId?: Types.ObjectId;
  createdAt: Date;
}

const schema = new Schema<IChatMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'bot'], required: true },
    text: { type: String, required: true },
    actionId: { type: Schema.Types.ObjectId, ref: 'PendingAction' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ userId: 1, _id: -1 });

export const ChatMessage = model<IChatMessage>('ChatMessage', schema);
