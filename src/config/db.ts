import mongoose from 'mongoose';

import { logger } from '../utils/logger';
import { env } from './env';

export async function connectDb(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  logger.info('MongoDB connected');
}
