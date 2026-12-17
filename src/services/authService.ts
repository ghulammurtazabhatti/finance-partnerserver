import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { env } from '../config/env';
import { toPublicUser, User, type UserDoc } from '../models/User';
import type { LoginInput, RegisterInput } from '../validators/auth.validator';
import { ApiError } from '../utils/ApiError';

const TOKEN_EXPIRY = '30d';
const SALT_ROUNDS = 10;

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
}

// Returns the user id, or null if the token is wrong or expired
export function verifyToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

function session(user: UserDoc) {
  return { token: signToken(user.id), user: toPublicUser(user) };
}

export async function register(input: RegisterInput) {
  if (await User.exists({ email: input.email })) {
    throw new ApiError(409, 'This email is already registered');
  }
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  try {
    const user = await User.create({ name: input.name, email: input.email, passwordHash });
    return session(user);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new ApiError(409, 'This email is already registered');
    }
    throw err;
  }
}

export async function login(input: LoginInput) {
  const user = await User.findOne({ email: input.email });
  const ok = user ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!user || !ok) throw ApiError.unauthorized('Wrong email or password');
  return session(user);
}

export async function getMe(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account not found');
  return toPublicUser(user);
}
