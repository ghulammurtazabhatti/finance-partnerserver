import { type HydratedDocument, model, Schema, type Types } from 'mongoose';

export const GOAL_STATUSES = ['active', 'reached', 'archived'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface IGoal {
  userId: Types.ObjectId;
  name: string;
  target: number; // whole rupees
  startSaved: number; // what the user already had
  status: GoalStatus;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const money = { type: Number, required: true, min: 0, validate: Number.isInteger };

const goalSchema = new Schema<IGoal>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    target: money,
    startSaved: { ...money, default: 0 },
    status: { type: String, enum: GOAL_STATUSES, default: 'active' },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Goal = model<IGoal>('Goal', goalSchema);
export type GoalDoc = HydratedDocument<IGoal>;
