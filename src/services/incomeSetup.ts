// Makes the standard income sources: "Salary" and, for business owners, "My business"
import { Business } from '../models/Business';
import { IncomeSource } from '../models/IncomeSource';
import { User } from '../models/User';
import { dateKeyIn } from '../utils/dates';
import { changeAmount } from './incomeAmounts';
import { getTimeZone } from './userService';

export const SALARY = 'Salary';
export const BUSINESS = 'My business';

const today = async (userId: string) => dateKeyIn(await getTimeZone(userId));

const markMigrated = (userId: string) => User.updateOne({ _id: userId }, { incomeMigratedAt: new Date() });

// Setup and "my salary is now ..." change the running "Salary" source
export async function setSalary(userId: string, amount: number) {
  const salary = await IncomeSource.findOne({ userId, kind: 'fixed', name: SALARY, activeTo: null });
  if (salary) {
    changeAmount(salary, amount, (await today(userId)).slice(0, 7));
    await salary.save();
  } else if (amount > 0) {
    await IncomeSource.create({ userId, name: SALARY, kind: 'fixed', amount, activeFrom: await today(userId) });
  }
  await markMigrated(userId);
}

export async function ensureBusinessSource(userId: string) {
  // A business set up in the app has its own money: only transfers add to Home
  if (await Business.exists({ userId })) return;
  if (await IncomeSource.exists({ userId, kind: 'side', name: BUSINESS })) return;
  await IncomeSource.create({ userId, name: BUSINESS, kind: 'side', askNightly: true, activeFrom: await today(userId) });
}

// One time per user, so running it again adds nothing
export async function migrateIncome() {
  const users = await User.find({ incomeMigratedAt: null }).select('salary userType');
  let salaries = 0;
  let businesses = 0;
  for (const user of users) {
    const userId = user.id as string;
    if (user.salary > 0 && !(await IncomeSource.exists({ userId, name: SALARY }))) {
      await setSalary(userId, user.salary);
      salaries += 1;
    }
    if (user.userType === 'business') {
      await ensureBusinessSource(userId);
      businesses += 1;
    }
    await markMigrated(userId);
  }
  return { users: users.length, salaries, businesses };
}
