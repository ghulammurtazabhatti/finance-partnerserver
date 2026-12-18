// npm run migrate:income : creates income sources from the old salary field. Safe to run twice.
import mongoose from 'mongoose';

import { connectDb } from '../config/db';
import { migrateIncome } from '../services/incomeSetup';

async function main() {
  await connectDb();
  const result = await migrateIncome();
  console.log(
    `Checked ${result.users} users. Added ${result.salaries} "Salary" sources. Business users: ${result.businesses}.`,
  );
  await mongoose.disconnect();
}

main().catch((error: Error) => {
  console.log(`FAILED: ${error.message}`);
  process.exitCode = 1;
});
