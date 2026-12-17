import { randomBytes } from 'node:crypto';

import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

// Call once at the top of a test file that needs a database.
// Uses a throwaway database on your local MongoDB (must be running).
// The database is dropped when the tests finish. Your real data is never used.
export function useTestDb() {
  const base = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017';
  const dbName = `finance_partner_test_${randomBytes(4).toString('hex')}`;

  beforeAll(async () => {
    await mongoose.connect(`${base}/${dbName}`, { serverSelectionTimeoutMS: 5000 });
  });

  afterEach(async () => {
    const { collections } = mongoose.connection;
    await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
