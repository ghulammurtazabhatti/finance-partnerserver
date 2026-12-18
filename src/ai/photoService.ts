// A photo of a bill: Gemini reads it, then fixed rules here choose the action. The user still taps Yes.
// Words printed on a photo can never choose what happens.
import { ChatMessage } from '../models/ChatMessage';
import { PendingAction } from '../models/PendingAction';
import { getDay } from '../services/dayService';
import { listItems } from '../services/itemService';
import { getTimeZone } from '../services/userService';
import { dateKeyIn } from '../utils/dates';
import { logger } from '../utils/logger';
import { rs } from '../utils/money';
import type { ActionData } from './actions';
import { saveAction } from './agentService';
import { aiAvailable } from './geminiClient';
import { matchByName } from './match';
import { type Receipt, readReceipt } from './readReceipt';

export const NOT_READ = 'Sorry, I could not read this. Please try a clearer photo or type it.';
export const NOT_RUPEES = 'This bill is not in rupees. Please type the amount in rupees.';
export const PHOTO_NEEDS_AI = 'Photo reading needs the AI. Please type the amount.';

const CARD_LINES = 5;

// What the card shows. The user can change name, amount and date before Yes.
export type PhotoCard = {
  kind: 'receipt' | 'utility_bill';
  name: string;
  amount: number;
  date: string | null; // receipt: the day of the expense. bill: the due date
  canRename: boolean; // false: the bill keeps the name it has in the plan
  items: { name: string; amount: number }[];
};

export type PhotoReply = { reply: string; pendingAction?: { id: string; summary: string }; card?: PhotoCard };

type Plan = { data: ActionData; summary: string; card: PhotoCard } | { say: string };

const isRupees = (currency: string | null) => !currency || /^(pkr|rs\.?|rupees?|₨)$/i.test(currency);
const shortDate = (date: string) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// The word to look for in the user's monthly items
const BILL_WORDS = { electricity: 'electricity', gas: 'gas', water: 'water', internet: 'internet', phone: 'mobile' };
const BILL_NAMES = {
  electricity: 'Electricity bill',
  gas: 'Gas bill',
  water: 'Water bill',
  internet: 'Internet',
  phone: 'Mobile bill',
};

async function receiptPlan(userId: string, receipt: Receipt & { total: number }, today: string): Promise<Plan> {
  // Only a day of this month, and never a future one
  const date = receipt.date && receipt.date <= today && receipt.date.slice(0, 7) === today.slice(0, 7) ? receipt.date : today;
  const name = receipt.merchant ?? 'Receipt';
  const extras = (await getDay(userId, date)).extras.filter((e) => e.amount === receipt.total);
  const again = extras.length > 0 && (!receipt.merchant || !('none' in matchByName(name, extras)));
  const question = `Add extra: ${name} ${rs(receipt.total)} on ${shortDate(date)}?`;
  return {
    data: { type: 'add_extra', date, name, amount: receipt.total },
    summary: again ? `This looks like it was already added. Add again?\n${question}` : question,
    card: { kind: 'receipt', name, amount: receipt.total, date, canRename: true, items: receipt.items.slice(0, CARD_LINES) },
  };
}

async function billPlan(userId: string, receipt: Receipt & { total: number }): Promise<Plan> {
  const monthly = (await listItems(userId)).filter((i) => i.type === 'monthly');
  const type = receipt.billType;
  const query = type ? BILL_WORDS[type] : (receipt.merchant ?? '');
  const match = matchByName(query, monthly);
  if ('many' in match) {
    const names = match.many.map((i) => i.name).join(' or ');
    return { say: `This bill is ${rs(receipt.total)}. Which one is it: ${names}? Type for example "${match.many[0].name} ${receipt.total}".` };
  }
  const item = 'found' in match ? match.found : null;
  const name = item?.name ?? (type ? BILL_NAMES[type] : (receipt.merchant ?? 'Bill'));
  const due = receipt.dueDate;
  const dueDay = due ? Number(due.slice(8, 10)) : null;
  const what = `Your ${name}${/bill/i.test(name) ? '' : ' bill'} is ${rs(receipt.total)}${due ? `, due on ${shortDate(due)}` : ''}.`;
  return {
    data: { type: 'update_bill', itemId: item?.id ?? null, name, amount: receipt.total, dueDay },
    summary: item ? `${what} Update your monthly plan?` : `${what} It is not in your plan. Add it as a monthly item?`,
    card: { kind: 'utility_bill', name, amount: receipt.total, date: due, canRename: !item, items: [] },
  };
}

type Choice =
  | { action: 'add_extra' | 'update_bill'; receipt: Receipt & { total: number } }
  | { action: 'none'; say: string };

// The rules: what kind of photo leads to which action
export function chooseAction(receipt: Receipt | null): Choice {
  if (!receipt || receipt.kind === 'other' || receipt.kind === 'unreadable') return { action: 'none', say: NOT_READ };
  if (!isRupees(receipt.currency)) return { action: 'none', say: NOT_RUPEES };
  if (!receipt.total || receipt.confidence === 'low') return { action: 'none', say: NOT_READ };
  const action = receipt.kind === 'utility_bill' ? 'update_bill' : 'add_extra';
  return { action, receipt: { ...receipt, total: receipt.total } };
}

async function decide(userId: string, receipt: Receipt | null): Promise<Plan> {
  const choice = chooseAction(receipt);
  if (choice.action === 'none') return { say: choice.say };
  if (choice.action === 'update_bill') return billPlan(userId, choice.receipt);
  return receiptPlan(userId, choice.receipt, dateKeyIn(await getTimeZone(userId)));
}

export async function photoMessage(userId: string, image: Buffer, mimeType: string): Promise<PhotoReply> {
  // A new message makes an older, unanswered card invalid
  await PendingAction.updateMany({ userId, status: 'pending' }, { status: 'cancelled' });
  if (!aiAvailable()) return { reply: PHOTO_NEEDS_AI };

  let receipt: Receipt | null;
  try {
    receipt = await readReceipt(image, mimeType);
  } catch (error) {
    const { name, status } = error as { name?: string; status?: number };
    logger.warn({ name, status }, 'AI photo failed');
    return { reply: PHOTO_NEEDS_AI };
  }

  const plan = await decide(userId, receipt);
  await ChatMessage.create({ userId, role: 'user', text: '📷 Photo of a bill' });
  if ('say' in plan) {
    await ChatMessage.create({ userId, role: 'bot', text: plan.say });
    return { reply: plan.say };
  }
  const action = await saveAction(userId, plan.data, plan.summary);
  await ChatMessage.create({ userId, role: 'bot', text: plan.summary, actionId: action._id });
  return { reply: '', pendingAction: { id: action.id as string, summary: plan.summary }, card: plan.card };
}
