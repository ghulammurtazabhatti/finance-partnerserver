import { toPublicUser, User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import type { UpdateProfileInput } from '../validators/profile.validator';

export async function updateProfile(userId: string, patch: UpdateProfileInput) {
  const user = await User.findByIdAndUpdate(userId, { $set: patch }, { returnDocument: 'after', runValidators: true });
  if (!user) throw ApiError.unauthorized('Account not found');
  return toPublicUser(user);
}
