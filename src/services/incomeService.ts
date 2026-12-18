// All income maths (whole rupees). Fixed income is the same every month and is used for the plan.
// Side income is never guessed: it counts only when the user records it.
import { isValidObjectId, Types } from 'mongoose';

import { DayLog } from '../models/DayLog';
import { IncomeEntry } from '../models/IncomeEntry';
import { IncomeSource, type IncomeSourceDoc } from '../models/IncomeSource';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import { amountIn, changeAmount } from './incomeAmounts';
import { SALARY } from './incomeSetup';
import { forgetMonth } from './savingsCache';
import { addMonths } from './streak';
import { getTimeZone } from './userService';

const AVERAGE_MONTHS = 3;

const inMonths = (from: string, to = from) => ({ $gte: `${from}-01`, $lte: `${to}-31` });
const sum = (list: { amount: number }[]) => list.reduce((total, x) => total + x.amount, 0);
const today = async (userId: string) => dateKeyIn(await getTimeZone(userId));

export async function fixedIncome(userId: string): Promise<number> {
  return sum(await IncomeSource.find({ userId, kind: 'fixed', activeTo: null }).lean());
}

// Fixed income of one month (past or current). The salary entered at setup counts from the start.
export async function fixedIncomeFor(userId: string, month: string): Promise<number> {
  const sources = await IncomeSource.find({ userId, kind: 'fixed' }).lean();
  return sources
    .filter((s) => (s.name === SALARY || s.activeFrom.slice(0, 7) <= month) && (!s.activeTo || s.activeTo.slice(0, 7) > month))
    .reduce((total, s) => total + amountIn(s, month), 0);
}

export async function sideIncomeThisMonth(userId: string, month: string): Promise<number> {
  return sum(await IncomeEntry.find({ userId, date: inMonths(month) }).lean());
}

// The last 3 full months, only as information
export async function sideIncomeAvg3(userId: string, month: string): Promise<number> {
  const entries = await IncomeEntry.find({ userId, date: inMonths(addMonths(month, -3), addMonths(month, -1)) }).lean();
  return Math.floor(sum(entries) / AVERAGE_MONTHS);
}

function toPublicSource(source: IncomeSourceDoc, monthTotal = 0) {
  return {
    id: source.id as string,
    name: source.name,
    kind: source.kind,
    amount: source.amount,
    askNightly: source.askNightly,
    linked: Boolean(source.businessId), // a business: only "Transfer to home" adds to it
    activeFrom: source.activeFrom,
    monthTotal,
  };
}

// Running sources with what each earned in this month, and the totals
export async function listSources(userId: string) {
  const month = (await today(userId)).slice(0, 7);
  const [sources, entries, avg3] = await Promise.all([
    IncomeSource.find({ userId, activeTo: null }).sort({ kind: 1, _id: 1 }),
    IncomeEntry.find({ userId, date: inMonths(month) }).lean(),
    sideIncomeAvg3(userId, month),
  ]);
  return {
    month,
    sources: sources.map((s) => toPublicSource(s, sum(entries.filter((e) => String(e.sourceId) === s.id)))),
    fixedIncome: sum(sources.filter((s) => s.kind === 'fixed')),
    sideIncomeThisMonth: sum(entries),
    sideIncomeAvg3: avg3,
  };
}

type SourceInput = { name: string; kind: 'fixed' | 'side'; amount?: number; askNightly?: boolean };

export async function createSource(userId: string, input: SourceInput) {
  const fixed = input.kind === 'fixed';
  if (fixed && !input.amount) throw ApiError.badRequest('Write the amount you get every month');
  const source = await IncomeSource.create({
    userId,
    name: input.name,
    kind: input.kind,
    amount: fixed ? input.amount : 0,
    askNightly: fixed ? false : (input.askNightly ?? false),
    activeFrom: await today(userId),
  });
  return toPublicSource(source);
}

const USE_TRANSFER = 'This is your business. Use "Transfer to home"';

// For changes by the user. A business source is managed by the business screens.
async function ownSource(userId: string, id: string) {
  const source = await runningSource(userId, id);
  if (source.businessId) throw ApiError.badRequest(USE_TRANSFER);
  return source;
}

async function runningSource(userId: string, id: string) {
  const source = isValidObjectId(id) ? await IncomeSource.findOne({ _id: id, userId, activeTo: null }) : null;
  if (!source) throw ApiError.notFound('Income source not found');
  return source;
}

export async function updateSource(userId: string, id: string, changes: Partial<Omit<SourceInput, 'kind'>>) {
  const source = await ownSource(userId, id);
  if (changes.name !== undefined) source.name = changes.name;
  if (source.kind === 'fixed' && changes.amount !== undefined) {
    if (!changes.amount) throw ApiError.badRequest('Write the amount you get every month');
    changeAmount(source, changes.amount, (await today(userId)).slice(0, 7));
  }
  if (source.kind === 'side' && changes.askNightly !== undefined) source.askNightly = changes.askNightly;
  await source.save();
  return toPublicSource(source);
}

// With entries it only stops (history stays). Without entries it is deleted.
export async function removeSource(userId: string, id: string) {
  const source = await ownSource(userId, id);
  const now = await today(userId);
  // Older months must keep this income
  const older = source.kind === 'fixed' && source.activeFrom.slice(0, 7) < now.slice(0, 7);
  if (older || (await IncomeEntry.exists({ userId, sourceId: source._id }))) {
    source.activeTo = now;
    await source.save();
    return { stopped: true };
  }
  await source.deleteOne();
  return { stopped: false };
}

async function withNames(userId: string, entries: { _id: unknown; sourceId: Types.ObjectId; date: string; amount: number; note?: string }[]) {
  const sources = await IncomeSource.find({ userId }).select('name').lean();
  const names = new Map(sources.map((s) => [String(s._id), s.name]));
  return entries.map((e) => ({
    id: String(e._id),
    sourceId: String(e.sourceId),
    sourceName: names.get(String(e.sourceId)) ?? 'Income',
    date: e.date,
    amount: e.amount,
    note: e.note ?? '',
  }));
}

export async function listEntries(userId: string, month: string) {
  const entries = await IncomeEntry.find({ userId, date: inMonths(month) }).sort({ date: -1, _id: -1 }).lean();
  return { month, entries: await withNames(userId, entries), total: sum(entries) };
}

type EntryInput = { sourceId: string; date: string; amount: number; note?: string };

export async function addEntry(userId: string, input: EntryInput) {
  const source = await ownSource(userId, input.sourceId);
  // Fixed income is already counted every month: an entry would count it twice
  if (source.kind !== 'side') throw ApiError.badRequest('Only side income is recorded');
  const now = await today(userId);
  const date = input.date === 'today' ? now : input.date;
  if (date > now) throw ApiError.badRequest('This day has not come yet');
  const entry = await IncomeEntry.create({ ...input, date, userId });
  await forgetMonth(userId, date);
  return (await withNames(userId, [entry]))[0];
}

export async function removeEntry(userId: string, id: string) {
  const entry = isValidObjectId(id) ? await IncomeEntry.findOne({ _id: id, userId }) : null;
  if (!entry) throw ApiError.notFound('Entry not found');
  if (await IncomeSource.exists({ _id: entry.sourceId, userId, businessId: { $ne: null } })) {
    throw ApiError.badRequest('This came from your business. Delete the transfer there');
  }
  await entry.deleteOne();
  await forgetMonth(userId, entry.date);
}

// Side sources the night check should still ask about on this day
export async function askIncomeOn(userId: string, date: string) {
  const [sources, entries, log] = await Promise.all([
    IncomeSource.find({ userId, kind: 'side', askNightly: true, activeTo: null, businessId: null }).sort({ _id: 1 }).lean(),
    IncomeEntry.find({ userId, date }).lean(),
    DayLog.findOne({ userId, date }).lean(),
  ]);
  const answered = new Set([...entries.map((e) => String(e.sourceId)), ...(log?.noIncome ?? []).map(String)]);
  return sources.filter((s) => !answered.has(String(s._id))).map((s) => ({ sourceId: String(s._id), name: s.name }));
}

// "Nothing today"
export async function noIncomeToday(userId: string, sourceId: string) {
  const source = await runningSource(userId, sourceId);
  await DayLog.updateOne({ userId, date: await today(userId) }, { $addToSet: { noIncome: source._id } }, { upsert: true });
}
