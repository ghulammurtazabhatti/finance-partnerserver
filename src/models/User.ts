import { type HydratedDocument, model, Schema } from 'mongoose';

import { env } from '../config/env';

export const USER_TYPES = ['salaried', 'business'] as const;
export type UserType = (typeof USER_TYPES)[number];

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  userType: UserType | null;
  salary: number; // whole rupees
  timezone: string;
  onboardingDone: boolean;
  monthlySavingGoal: number; // whole rupees
  reward: { name: string; budget: number };
  incomeMigratedAt?: Date; // income sources were made from the old salary field
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    userType: { type: String, enum: USER_TYPES, default: null },
    salary: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    timezone: { type: String, default: () => env.DEFAULT_TIME_ZONE },
    onboardingDone: { type: Boolean, default: false },
    monthlySavingGoal: { type: Number, default: 10000, min: 1, validate: Number.isInteger },
    incomeMigratedAt: { type: Date },
    reward: {
      name: { type: String, default: 'Family dinner outside', trim: true },
      budget: { type: Number, default: 5000, min: 0, validate: Number.isInteger },
    },
  },
  { timestamps: true },
);

export const User = model<IUser>('User', userSchema);
export type UserDoc = HydratedDocument<IUser>;

// The only shape of a user that may leave the server. No passwordHash.
export function toPublicUser(user: UserDoc) {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    userType: user.userType,
    salary: user.salary,
    timezone: user.timezone,
    onboardingDone: user.onboardingDone,
    createdAt: user.createdAt,
  };
}
