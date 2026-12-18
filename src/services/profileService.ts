import { toPublicUser, User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import type { UpdateProfileInput } from '../validators/profile.validator';
import { ensureBusinessSource, setSalary } from './incomeSetup';

export async function updateProfile(userId: string, patch: UpdateProfileInput) {
  const user = await User.findByIdAndUpdate(userId, { $set: patch }, { returnDocument: 'after', runValidators: true });
  if (!user) throw ApiError.unauthorized('Account not found');
  // The salary now lives in an income source
  if (patch.salary !== undefined) await setSalary(userId, patch.salary);
  if (patch.userType === 'business') await ensureBusinessSource(userId);
  return toPublicUser(user);
}
