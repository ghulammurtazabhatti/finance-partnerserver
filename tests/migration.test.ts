import { describe, expect, it } from 'vitest';

import { IncomeSource } from '../src/models/IncomeSource';
import { User } from '../src/models/User';
import { migrateIncome } from '../src/services/incomeSetup';
import { useTestDb } from './helpers/db';

useTestDb();

const user = (email: string, extra: object) => User.create({ name: 'U', email, passwordHash: 'x', ...extra });

describe('income migration', () => {
  it('makes Salary and My business sources, and adds nothing the second time', async () => {
    const a = await user('a@example.com', { salary: 50000, userType: 'salaried' });
    const b = await user('b@example.com', { userType: 'business' });
    await user('c@example.com', {});
    expect(await migrateIncome()).toEqual({ users: 3, salaries: 1, businesses: 1 });
    expect(await migrateIncome()).toEqual({ users: 0, salaries: 0, businesses: 0 });
    expect(await IncomeSource.find().sort({ name: 1 }).lean()).toMatchObject([
      { userId: b._id, name: 'My business', kind: 'side', askNightly: true },
      { userId: a._id, name: 'Salary', kind: 'fixed', amount: 50000, activeTo: null },
    ]);
  });

  it('does not bring back a salary the user removed', async () => {
    const a = await user('a@example.com', { salary: 50000 });
    await migrateIncome();
    await IncomeSource.deleteMany({ userId: a._id });
    await migrateIncome();
    expect(await IncomeSource.countDocuments()).toBe(0);
  });
});
