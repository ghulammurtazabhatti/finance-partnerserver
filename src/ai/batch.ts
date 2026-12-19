// Many changes on one card. One "Yes" saves all of them, or none (a database transaction).
import mongoose from 'mongoose';

import type { Unit } from '../models/Product';
import { ApiError } from '../utils/ApiError';
import { type ActionData, execute } from './actions';

// The services need no session argument: every query inside a transaction joins it
mongoose.set('transactionAsyncLocalStorage', true);

export type SingleAction = Exclude<ActionData, { type: 'batch' }>;
export type RowField = 'name' | 'unit' | 'amount' | 'qty';

export type ListRow = {
  text: string; // what will happen, in one line
  name: string;
  unit?: Unit;
  amount?: number; // price, or money
  qty?: number;
  checked: boolean;
  warning?: string;
  edit: RowField[]; // what the user may change
};

export type BatchItem = { data: SingleAction; row: ListRow };
export type BatchData = { type: 'batch'; items: BatchItem[] };
export type ListCard = { rows: ListRow[] };

export type RowEdit = { index: number; include: boolean; name?: string; unit?: Unit; amount?: number; qty?: number };

export const listCard = (data: BatchData): ListCard => ({ rows: data.items.map((i) => i.row) });

// Only the fields this row allows are taken from the user
function withRowEdit({ data, row }: BatchItem, edit: RowEdit): SingleAction {
  const allowed = <K extends RowField>(field: K) => (row.edit.includes(field) ? edit[field] : undefined);
  const name = allowed('name');
  const amount = allowed('amount');
  const unit = allowed('unit');
  const qty = allowed('qty');
  switch (data.type) {
    case 'add_customer':
      return { ...data, name: name ?? data.name };
    case 'set_product_rate':
      return { ...data, name: name ?? data.name, unit: unit ?? data.unit, price: amount ?? data.price };
    case 'add_sale':
      return { ...data, qty: qty ?? data.qty, total: amount ?? data.total };
    case 'add_extra':
    case 'add_plan_item':
    case 'add_business_expense':
      return { ...data, name: name ?? data.name, amount: amount ?? data.amount };
    default:
      return data;
  }
}

// Runs the ticked rows. The caller has opened the transaction.
export async function executeBatch(userId: string, data: BatchData, edits: RowEdit[] = []): Promise<string> {
  const byIndex = new Map(edits.map((e) => [e.index, e]));
  const chosen = data.items.flatMap((item, index) => {
    const edit = byIndex.get(index);
    if (!(edit?.include ?? item.row.checked)) return [];
    return [{ name: edit?.name ?? item.row.name, data: edit ? withRowEdit(item, edit) : item.data }];
  });
  if (!chosen.length) throw ApiError.badRequest('Tick at least one item');

  // One after another: a transaction does not allow parallel writes
  for (const item of chosen) {
    try {
      await execute(userId, item.data);
    } catch (error) {
      if (error instanceof ApiError) throw ApiError.badRequest(`${item.name}: ${error.message}. Nothing was saved.`);
      throw error;
    }
  }
  return `Done. Saved ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'}.`;
}

// Changes from the model that must be confirmed on a card of their own
export const ALONE = new Set(['split_month_end', 'setup_business', 'withdraw_savings', 'update_bill']);
