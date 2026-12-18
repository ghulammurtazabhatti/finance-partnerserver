import { model, Schema, type Types } from 'mongoose';

export interface IRewardClaim {
  userId: Types.ObjectId;
  rewardName: string;
  claimedAt: Date;
  monthsUsed: string[]; // "YYYY-MM"
}

const schema = new Schema<IRewardClaim>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  rewardName: { type: String, required: true },
  claimedAt: { type: Date, default: () => new Date() },
  monthsUsed: [{ type: String, required: true }],
});

// The same month can never pay for two rewards
schema.index({ userId: 1, monthsUsed: 1 }, { unique: true });

export const RewardClaim = model<IRewardClaim>('RewardClaim', schema);
