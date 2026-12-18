import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

export async function getUserOrFail(userId: string) {
  const user = await User.findById(userId).select('salary timezone');
  if (!user) throw ApiError.unauthorized('Account not found');
  return user;
}

export async function getTimeZone(userId: string): Promise<string> {
  return (await getUserOrFail(userId)).timezone;
}
