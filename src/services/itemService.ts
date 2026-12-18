import { isValidObjectId, Types } from 'mongoose';

import { DayLog } from '../models/DayLog';
import { ExpenseItem, type ExpenseItemDoc, type ItemType, toPublicItem } from '../models/ExpenseItem';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import {
  type BulkItemsInput,
  type CreateItemInput,
  fieldsMatchType,
  type UpdateItemInput,
} from '../validators/items.validator';
import { endDate, startOf } from './itemHistory';
import { getTimeZone } from './userService';

// Items that still run today (ended ones are history)
export const CURRENT = { active: true, activeTo: null };

export async function listItems(userId: string) {
  const items = await ExpenseItem.find({ userId, ...CURRENT }).sort({ _id: 1 });
  return items.map(toPublicItem);
}

async function end(item: ExpenseItemDoc, today: string) {
  item.set({ active: false, activeTo: endDate(today) });
  await item.save();
}

// Made today: no old day can show it, so it is really deleted. Older: keep it for history.
async function removeItem(item: ExpenseItemDoc, today: string, timeZone: string) {
  if (startOf(item, timeZone) >= today) await item.deleteOne();
  else await end(item, today);
}

// Used by setup: ends this type's items for the user and saves the new list
export async function replaceItems(userId: string, { type, items }: BulkItemsInput) {
  const timeZone = await getTimeZone(userId);
  const today = dateKeyIn(timeZone);
  const old = await ExpenseItem.find({ userId, type, ...CURRENT });
  for (const item of old) await removeItem(item, today, timeZone);
  const uid = new Types.ObjectId(userId);
  const docs = await ExpenseItem.insertMany(
    items.map((i) => ({ ...i, isCustom: i.isCustom ?? false, userId: uid, type, activeFrom: today })),
  );
  return docs.map(toPublicItem);
}

export async function createItem(userId: string, input: CreateItemInput) {
  const today = dateKeyIn(await getTimeZone(userId));
  const item = await ExpenseItem.create({ ...input, userId, activeFrom: today });
  return toPublicItem(item);
}

async function findOwnItem(userId: string, id: string) {
  if (!isValidObjectId(id)) throw ApiError.notFound('Item not found');
  const item = await ExpenseItem.findOne({ _id: id, userId });
  if (!item) throw ApiError.notFound('Item not found');
  return item;
}

// A new copy of an item that counts from today
function copyFrom(item: ExpenseItemDoc, patch: UpdateItemInput, today: string) {
  const { userId, type, name, amount, dueDay, weekday, isCustom } = item;
  return ExpenseItem.create({
    userId, type, name, amount, dueDay, weekday, isCustom,
    ...patch,
    active: true,
    activeFrom: today,
  });
}

export async function updateItem(userId: string, id: string, patch: UpdateItemInput) {
  const item = await findOwnItem(userId, id);
  if (!fieldsMatchType(item.type as ItemType, patch)) {
    throw ApiError.badRequest('dueDay is only for monthly items, weekday only for weekly items');
  }
  const timeZone = await getTimeZone(userId);
  const today = dateKeyIn(timeZone);

  // Already ended: turning it on again starts a new copy, so the gap stays empty
  if (!item.active || item.activeTo) {
    if (patch.active !== true) throw ApiError.badRequest('This item was removed');
    return toPublicItem(await copyFrom(item, patch, today));
  }

  if (patch.active === false) {
    item.set(patch);
    await end(item, today);
    return toPublicItem(item);
  }

  // These change what a day costs, so old days must keep the old values
  const changesDays = (['amount', 'dueDay', 'weekday'] as const).some(
    (key) => patch[key] !== undefined && patch[key] !== item[key],
  );
  if (changesDays && startOf(item, timeZone) < today) {
    const next = await copyFrom(item, patch, today);
    // "Not bought" today stays true for the new copy
    await DayLog.updateOne({ userId, date: today, skipped: item._id }, { $set: { 'skipped.$': next._id } });
    await end(item, today);
    return toPublicItem(next);
  }

  item.set(patch);
  await item.save();
  return toPublicItem(item);
}

export async function deleteItem(userId: string, id: string) {
  const item = await findOwnItem(userId, id);
  const timeZone = await getTimeZone(userId);
  const today = dateKeyIn(timeZone);
  const madeToday = startOf(item, timeZone) >= today;
  if (!madeToday && (!item.active || item.activeTo)) throw ApiError.notFound('Item not found');
  await removeItem(item, today, timeZone);
}
