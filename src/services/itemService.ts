import { isValidObjectId, Types } from 'mongoose';

import { ExpenseItem, type ItemType, toPublicItem } from '../models/ExpenseItem';
import { ApiError } from '../utils/ApiError';
import {
  type BulkItemsInput,
  type CreateItemInput,
  fieldsMatchType,
  type UpdateItemInput,
} from '../validators/items.validator';

export async function listItems(userId: string) {
  const items = await ExpenseItem.find({ userId }).sort({ _id: 1 });
  return items.map(toPublicItem);
}

// Used by setup: removes this type's items for the user and saves the new list
export async function replaceItems(userId: string, { type, items }: BulkItemsInput) {
  await ExpenseItem.deleteMany({ userId, type });
  const uid = new Types.ObjectId(userId);
  const docs = await ExpenseItem.insertMany(
    items.map((i) => ({ ...i, isCustom: i.isCustom ?? false, userId: uid, type })),
  );
  return docs.map(toPublicItem);
}

export async function createItem(userId: string, input: CreateItemInput) {
  const item = await ExpenseItem.create({ ...input, userId });
  return toPublicItem(item);
}

export async function updateItem(userId: string, id: string, patch: UpdateItemInput) {
  if (!isValidObjectId(id)) throw ApiError.notFound('Item not found');
  const item = await ExpenseItem.findOne({ _id: id, userId });
  if (!item) throw ApiError.notFound('Item not found');
  if (!fieldsMatchType(item.type as ItemType, patch)) {
    throw ApiError.badRequest('dueDay is only for monthly items, weekday only for weekly items');
  }
  item.set(patch);
  await item.save();
  return toPublicItem(item);
}

export async function deleteItem(userId: string, id: string) {
  if (!isValidObjectId(id)) throw ApiError.notFound('Item not found');
  const result = await ExpenseItem.deleteOne({ _id: id, userId });
  if (result.deletedCount === 0) throw ApiError.notFound('Item not found');
}
