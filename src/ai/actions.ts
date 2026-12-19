// Turns a change the AI chose into a proposal, and runs it after the user's Yes.
// Money work is done by the existing services.
import { User } from '../models/User';
import { getDay, addExtra, confirmDay, skipItem, unskipItem } from '../services/dayService';
import { createGoal, listGoals, loadGoals } from '../services/goalService';
import { savingsSummary, withdraw } from '../services/savingsService';
import { addEntry, createSource, listSources } from '../services/incomeService';
import { BUSINESS } from '../services/incomeSetup';
import { createItem, deleteItem, listItems, updateItem } from '../services/itemService';
import { closeMonth, closeStatus } from '../services/monthCloseService';
import { updateProfile } from '../services/profileService';
import { splitEqually } from '../services/splitEqually';
import { getTimeZone } from '../services/userService';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn, daysInMonth } from '../utils/dates';
import { rs } from '../utils/money';
import type { BatchData } from './batch';
import { type BusinessActionData, executeBusiness, proposeBusiness } from './businessActions';
import { type CustomerActionData, executeCustomer, proposeExtra, proposeSkip } from './customerActions';
import { resolveDay } from './dates';
import { type Match, matchByName } from './match';
import { type ArgsOf, toolArgs, type ToolName } from './tools';

export type ActionData =
  | BatchData // many changes on one card
  | BusinessActionData
  | CustomerActionData
  | { type: 'skip_daily_item' | 'unskip_daily_item'; date: string; itemId: string; name: string }
  | { type: 'add_extra'; date: string; name: string; amount: number }
  | { type: 'add_plan_item'; itemType: 'monthly' | 'weekly' | 'daily'; name: string; amount: number }
  | { type: 'remove_plan_item'; itemId: string; name: string }
  | { type: 'confirm_day'; date: string }
  | { type: 'add_goal'; name: string; target: number; startSaved: number }
  | { type: 'split_month_end'; month: string; amount: number; splits: { goalId: string; amount: number }[] }
  | { type: 'set_salary'; salary: number }
  | { type: 'add_side_income'; date: string; sourceId: string; name: string; amount: number; note?: string }
  | { type: 'add_income_source'; name: string; kind: 'fixed' | 'side'; amount: number }
  | { type: 'withdraw_savings'; goalId?: string; name: string; amount: number; reason: string }
  | { type: 'update_bill'; itemId: string | null; name: string; amount: number; dueDay: number | null }; // from a photo

// Either a card to confirm, or a short question / explanation for the user
export type Proposal = { data: ActionData; summary: string } | { ask: string };

const BAD_DATE = 'I can only use today or a past day. Which day do you mean?';

function pick<T extends { name: string }>(match: Match<T>, query: string, list: T[]): T | { ask: string } {
  if ('found' in match) return match.found;
  if ('many' in match) return { ask: `Which one do you mean: ${match.many.map((i) => i.name).join(' or ')}?` };
  const names = list.map((i) => i.name).join(', ');
  return { ask: names ? `I could not find "${query}". I can see: ${names}. Which one?` : `I could not find "${query}".` };
}

const onDay = (date: string, today: string) => (date === today ? 'today' : `on ${date}`);

export async function propose(userId: string, tool: ToolName, raw: unknown): Promise<Proposal> {
  const parsed = toolArgs[tool].safeParse(raw ?? {});
  if (!parsed.success) return { ask: 'I did not get all the details. Please say the name and the amount again.' };
  const today = dateKeyIn(await getTimeZone(userId));

  switch (tool) {
    case 'skip_daily_item':
    case 'unskip_daily_item': {
      const args = parsed.data as ArgsOf<'skip_daily_item'>;
      const date = resolveDay(args.date, today);
      if (!date) return { ask: BAD_DATE };
      const skipping = tool === 'skip_daily_item';
      const list = (await getDay(userId, date)).items.filter((i) => i.kind === 'daily' && i.skipped !== skipping);
      const item = pick(matchByName(args.itemName, list), args.itemName, list);
      if ('ask' in item) return item;
      return {
        data: { type: tool, date, itemId: item.itemId, name: item.name },
        summary: `Mark ${item.name} (${rs(item.amount)}) as ${skipping ? 'NOT bought' : 'bought'} ${onDay(date, today)}?`,
      };
    }
    case 'add_extra': {
      const args = parsed.data as ArgsOf<'add_extra'>;
      const date = resolveDay(args.date, today);
      if (!date) return { ask: BAD_DATE };
      return {
        data: { type: tool, date, name: args.name, amount: args.amount },
        summary: `Add an extra expense ${onDay(date, today)}: ${args.name}, ${rs(args.amount)}?`,
      };
    }
    case 'add_plan_item': {
      const args = parsed.data as ArgsOf<'add_plan_item'>;
      return {
        data: { type: tool, itemType: args.type, name: args.name, amount: args.amount },
        summary: `Add ${args.name}, ${rs(args.amount)}, to your ${args.type} plan?`,
      };
    }
    case 'remove_plan_item': {
      const args = parsed.data as ArgsOf<'remove_plan_item'>;
      const list = await listItems(userId);
      const item = pick(matchByName(args.itemName, list), args.itemName, list);
      if ('ask' in item) return item;
      return {
        data: { type: tool, itemId: item.id, name: item.name },
        summary: `Remove ${item.name} (${item.type}, ${rs(item.amount)}) from your plan?`,
      };
    }
    case 'confirm_day': {
      const date = resolveDay((parsed.data as ArgsOf<'confirm_day'>).date, today);
      if (!date) return { ask: BAD_DATE };
      const day = await getDay(userId, date);
      return {
        data: { type: tool, date },
        summary: `Is everything ${onDay(date, today)} correct? Total ${rs(day.total)}.`,
      };
    }
    case 'add_goal': {
      const args = parsed.data as ArgsOf<'add_goal'>;
      const startSaved = args.alreadySaved ?? 0;
      return {
        data: { type: tool, name: args.name, target: args.target, startSaved },
        summary: `New goal: ${args.name}, target ${rs(args.target)}${startSaved ? `, already saved ${rs(startSaved)}` : ''}?`,
      };
    }
    case 'add_side_income':
      return proposeIncome(userId, today, parsed.data as ArgsOf<'add_side_income'>);
    case 'add_income_source': {
      const { name, kind, amount = 0 } = parsed.data as ArgsOf<'add_income_source'>;
      const same = (await listSources(userId)).sources.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (same) return { ask: `You already have an income source called ${same.name}.` };
      if (kind === 'fixed' && !amount) return { ask: `How much do you get from ${name} every month?` };
      return {
        data: { type: tool, name, kind, amount: kind === 'fixed' ? amount : 0 },
        summary:
          kind === 'fixed'
            ? `Add ${name} as fixed income, ${rs(amount)} every month?`
            : `Add ${name} as side income? It counts only when you record what you earn.`,
      };
    }
    case 'withdraw_savings':
      return proposeWithdrawal(userId, parsed.data as ArgsOf<'withdraw_savings'>);
    case 'split_month_end':
      return proposeSplit(userId, today.slice(0, 7), parsed.data as ArgsOf<'split_month_end'>);
    case 'set_salary': {
      const { amount } = parsed.data as ArgsOf<'set_salary'>;
      return { data: { type: tool, salary: amount }, summary: `Change your monthly salary to ${rs(amount)}?` };
    }
    case 'customer_skip_day':
      return proposeSkip(userId, parsed.data as ArgsOf<'customer_skip_day'>);
    case 'customer_extra':
      return proposeExtra(userId, parsed.data as ArgsOf<'customer_extra'>);
    default:
      return proposeBusiness(userId, tool, parsed.data);
  }
}

// Words that only say "side income", not which one
const ANY_SOURCE = new Set(['side', 'business', 'work', 'income', 'job', 'my', 'the']);

async function proposeIncome(userId: string, today: string, args: ArgsOf<'add_side_income'>): Promise<Proposal> {
  const date = resolveDay(args.date, today);
  if (!date) return { ask: BAD_DATE };
  const sides = (await listSources(userId)).sources.filter((s) => s.kind === 'side' && !s.linked);
  if (!sides.length) {
    return { ask: 'You have no side income yet. First say its name, for example: "add Shop as side income".' };
  }
  const query = args.sourceName ?? '';
  const unclear = query.toLowerCase().split(/\s+/).every((w) => !w || ANY_SOURCE.has(w));
  let match = matchByName(query, sides);
  // With one source there is nothing to choose, unless the user named something else
  if ('none' in match && sides.length === 1 && (unclear || sides[0].name === BUSINESS)) match = { found: sides[0] };
  if ('none' in match && unclear) match = { many: sides };
  const source = pick(match, query, sides);
  if ('ask' in source) return source;
  return {
    data: { type: 'add_side_income', date, sourceId: source.id, name: source.name, amount: args.amount, note: args.note },
    summary: `Record ${rs(args.amount)} income from ${source.name} ${onDay(date, today)}?`,
  };
}

async function proposeWithdrawal(userId: string, args: ArgsOf<'withdraw_savings'>): Promise<Proposal> {
  const { amount, goalName, reason } = args;
  if (!reason) return { ask: `What is the ${rs(amount)} for?` };
  const goals = (await loadGoals(userId))
    .filter((g) => g.saved > 0)
    .map((g) => ({ id: g.goal.id as string, name: g.goal.name, saved: g.saved }));
  const free = (await savingsSummary(userId)).notAssigned;
  const card = (name: string, goalId?: string): Proposal => ({
    data: { type: 'withdraw_savings', goalId, name, amount, reason },
    summary: `Take ${rs(amount)} from ${name} for "${reason}"?`,
  });
  const list = goals.map((g) => `${g.name} (${rs(g.saved)})`).join(' or ');

  if (goalName) {
    const goal = pick(matchByName(goalName, goals), goalName, goals);
    if ('ask' in goal) return goal;
    return amount > goal.saved ? { ask: `${goal.name} has only ${rs(goal.saved)}.` } : card(goal.name, goal.id);
  }
  // No goal named: money that is in no goal goes first
  if (amount <= free) return card('money not in a goal');
  if (!goals.length) return { ask: `You can take at most ${rs(free)} now.` };
  return { ask: `Which goal should it come from: ${list}?` };
}

async function proposeSplit(userId: string, month: string, args: ArgsOf<'split_month_end'>): Promise<Proposal> {
  const status = await closeStatus(userId, month);
  if (status.closed) return { ask: 'This month is already closed. You can undo it on the Goals tab.' };
  if (!status.canClose) return { ask: 'You can save into goals from the 28th to the last day of the month.' };

  const goals = (await listGoals(userId)).goals.filter((g) => g.status === 'active');
  const chosen: { goal: (typeof goals)[number]; amount?: number }[] = [];
  for (const split of args.splits) {
    const goal = pick(matchByName(split.goalName, goals), split.goalName, goals);
    if ('ask' in goal) return goal;
    if (chosen.some((c) => c.goal.id === goal.id)) return { ask: `${goal.name} is listed twice. How should I split it?` };
    chosen.push({ goal, amount: split.amount });
  }

  // Goals without an amount share what is left
  const open = chosen.filter((c) => c.amount === undefined);
  const rest = args.amount - chosen.reduce((sum, c) => sum + (c.amount ?? 0), 0);
  const shares = splitEqually(Math.max(0, rest), open.map((c) => c.goal));
  const splits = chosen.map((c) => ({ goal: c.goal, amount: c.amount ?? shares.get(c.goal.id)! }));

  const tooMuch = splits.find((s) => s.amount > s.goal.remaining);
  if (tooMuch) return { ask: `${tooMuch.goal.name} only needs ${rs(tooMuch.goal.remaining)}. How should I split it?` };
  if (splits.reduce((sum, s) => sum + s.amount, 0) !== args.amount) {
    return { ask: `The goal amounts do not add up to ${rs(args.amount)}. How should I split it?` };
  }
  const used = splits.filter((s) => s.amount > 0);
  return {
    data: { type: 'split_month_end', month, amount: args.amount, splits: used.map((s) => ({ goalId: s.goal.id, amount: s.amount })) },
    summary: `Save ${rs(args.amount)} this month?\n${used.map((s) => `• ${s.goal.name}: ${rs(s.amount)}`).join('\n')}`,
  };
}

// What the user changed on a photo card
export type Edits = { name?: string; amount?: number; date?: string };

export async function withEdits(userId: string, data: ActionData, edits: Edits): Promise<ActionData> {
  if (!Object.keys(edits).length) return data;
  const { name = undefined, amount = undefined, date } = edits;
  if (data.type === 'add_extra') {
    if (date && date > dateKeyIn(await getTimeZone(userId))) throw ApiError.badRequest('This day has not come yet');
    return { ...data, name: name ?? data.name, amount: amount ?? data.amount, date: date ?? data.date };
  }
  if (data.type === 'update_bill') {
    // The bill keeps its plan name. A new item can be renamed.
    return {
      ...data,
      name: data.itemId ? data.name : (name ?? data.name),
      amount: amount ?? data.amount,
      dueDay: date ? Number(date.slice(8, 10)) : data.dueDay,
    };
  }
  throw ApiError.badRequest('This card cannot be changed');
}

// A new due day is used only if it does not move this month's bill: a day that has passed
// would be counted again, and a day before today would not be counted at all.
async function updateBill(userId: string, data: Extract<ActionData, { type: 'update_bill' }>): Promise<string> {
  const { itemId, name, amount, dueDay } = data;
  if (!itemId) {
    await createItem(userId, { type: 'monthly', name, amount, dueDay: dueDay ?? undefined, isCustom: true });
    return `${name} is added to your plan.`;
  }
  const item = (await listItems(userId)).find((i) => i.id === itemId);
  if (!item) throw ApiError.notFound('This item is not in your plan any more');
  const today = dateKeyIn(await getTimeZone(userId));
  const todayDay = Number(today.slice(8, 10));
  const oldDay = Math.min(item.dueDay ?? 1, daysInMonth(today.slice(0, 7)));
  const move = !!dueDay && dueDay !== oldDay && oldDay > todayDay && dueDay >= todayDay;
  await updateItem(userId, itemId, { amount, ...(move && { dueDay }) });
  const kept = dueDay && !move && dueDay !== oldDay ? ` It stays on day ${oldDay} in your plan.` : '';
  return `${name} is now ${rs(amount)} in your monthly plan.${kept}`;
}

// Runs a confirmed action. Returns what the bot says.
export async function execute(userId: string, data: Exclude<ActionData, BatchData>): Promise<string> {
  switch (data.type) {
    case 'setup_business':
    case 'set_product_rate':
    case 'add_sale':
    case 'add_business_expense':
    case 'transfer_to_home':
      return executeBusiness(userId, data);
    case 'add_customer':
    case 'customer_skip':
    case 'customer_extra':
      return executeCustomer(userId, data);
    case 'skip_daily_item':
      await skipItem(userId, data.date, data.itemId);
      return `Done. ${data.name} is marked as not bought.`;
    case 'unskip_daily_item':
      await unskipItem(userId, data.date, data.itemId);
      return `Done. ${data.name} is marked as bought.`;
    case 'add_extra':
      await addExtra(userId, data.date, { name: data.name, amount: data.amount });
      return 'Saved.';
    case 'add_plan_item':
      await createItem(userId, { type: data.itemType, name: data.name, amount: data.amount, isCustom: true });
      return 'Added to your plan.';
    case 'remove_plan_item':
      await deleteItem(userId, data.itemId);
      return `${data.name} is removed from your plan.`;
    case 'confirm_day':
      await confirmDay(userId, data.date);
      return 'Thank you! The day is saved.';
    case 'add_goal':
      await createGoal(userId, { name: data.name, target: data.target, startSaved: data.startSaved });
      return `Goal added: ${data.name}.`;
    case 'update_bill':
      return updateBill(userId, data);
    case 'withdraw_savings': {
      const after = await withdraw(userId, data);
      return `Done. ${rs(data.amount)} taken from ${data.name}. Total savings is now ${rs(after.totalSavings)}.`;
    }
    case 'set_salary':
      await updateProfile(userId, { salary: data.salary });
      return `Your salary is now ${rs(data.salary)}.`;
    case 'add_side_income':
      await addEntry(userId, { sourceId: data.sourceId, date: data.date, amount: data.amount, note: data.note });
      return `Saved: ${rs(data.amount)} from ${data.name}.`;
    case 'add_income_source':
      await createSource(userId, data);
      return `${data.name} is added to your income.`;
    case 'split_month_end': {
      const result = await closeMonth(userId, data.month, data.amount, data.splits);
      const lines = result.goals.map((g) => `• ${g.name}: now ${g.percent}%${g.reached ? '. Goal reached!' : ''}`);
      const reward = result.rewardUnlocked
        ? `\nYour family reward is unlocked: ${(await User.findById(userId))?.reward.name}! See the Rewards tab.`
        : '';
      return `Mashallah! ${rs(data.amount)} saved this month.\n${lines.join('\n')}${reward}`;
    }
  }
}
