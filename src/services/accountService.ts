// Deleting an account removes every record of that user. There is no way back.
import bcrypt from 'bcryptjs';

import { Business } from '../models/Business';
import { BusinessExpense } from '../models/BusinessExpense';
import { ChatMessage } from '../models/ChatMessage';
import { Customer } from '../models/Customer';
import { DeliveryChange } from '../models/DeliveryChange';
import { DayLog } from '../models/DayLog';
import { ExpenseItem } from '../models/ExpenseItem';
import { Goal } from '../models/Goal';
import { GoalDeposit } from '../models/GoalDeposit';
import { HomeTransfer } from '../models/HomeTransfer';
import { IncomeEntry } from '../models/IncomeEntry';
import { IncomeSource } from '../models/IncomeSource';
import { MonthClose } from '../models/MonthClose';
import { MonthSummary } from '../models/MonthSummary';
import { PendingAction } from '../models/PendingAction';
import { Product } from '../models/Product';
import { RewardClaim } from '../models/RewardClaim';
import { Sale } from '../models/Sale';
import { SavingsWithdrawal } from '../models/SavingsWithdrawal';
import { User, type UserDoc } from '../models/User';
import { ApiError } from '../utils/ApiError';

// Every model with a userId. A test fails if a new one is missing here.
export const USER_DATA = [
  ChatMessage, DayLog, ExpenseItem, Goal, GoalDeposit, IncomeEntry, IncomeSource, MonthClose, PendingAction, RewardClaim,
  MonthSummary, SavingsWithdrawal, Business, Product, Sale, BusinessExpense, HomeTransfer, Customer, DeliveryChange,
];

async function erase(user: UserDoc, password: string): Promise<boolean> {
  if (!(await bcrypt.compare(password, user.passwordHash))) return false;
  for (const data of USER_DATA) await (data as typeof ChatMessage).deleteMany({ userId: user._id });
  // Last: if something failed above, the user can still log in and try again
  await user.deleteOne();
  return true;
}

export async function deleteAccount(userId: string, password: string) {
  const user = await User.findById(userId);
  // 403, not 401: a wrong password must not log the app out
  if (!user || !(await erase(user, password))) throw ApiError.forbidden('Wrong password');
}

// For the web page, where the user is not logged in
export async function deleteAccountByEmail(email: string, password: string): Promise<boolean> {
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  return user ? erase(user, password) : false;
}
