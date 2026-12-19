import type { Content, FunctionCall } from '@google/genai';
import mongoose, { isValidObjectId } from 'mongoose';

import { ChatMessage, type ChatMode, inMode } from '../models/ChatMessage';
import { PendingAction } from '../models/PendingAction';
import { findBusiness } from '../services/businessService';
import { getPlanSummary } from '../services/planService';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { rs } from '../utils/money';
import { type ActionData, execute, type Edits, propose, withEdits } from './actions';
import { executeBatch, listCard, type ListCard, type RowEdit } from './batch';
import { businessContext } from './businessActions';
import { proposeCustomers, withoutUnsaidCash } from './customerActions';
import { looksLikeList, parseCustomerList, parseProductList } from '../services/listParser';
import { batchCard, proposeCalls, proposeProducts } from './propose';
import { buildContext } from './context';
import { aiAvailable, AI_TIMEOUT_MS, generate, type GenerateInput } from './geminiClient';
import { agentInstructions } from './instructions';
import { phoneMasker } from './phones';
import { parseQuickSale, type QuickSale } from './quickSale';
import { show } from './show';
import { BUSINESS_DECLARATIONS, isToolName, SHOW_TOOLS, TOOL_DECLARATIONS, toolArgs } from './tools';

export const ACTION_MINUTES = 10;
const HISTORY_FOR_AI = 10;
const NO_BUSINESS = 'You have no business yet. Open Family and tap "Start a business".';
const NOT_UNDERSTOOD = 'I did not understand. Try "2 kilo doodh becha" or "aaj 15000 ki sale".';

export type ChatReply = {
  reply: string;
  fallback?: boolean; // the app answers with its simple rules
  pendingAction?: { id: string; summary: string };
  startMonthEnd?: boolean;
  openDay?: string; // a day the user asked to see
  list?: ListCard; // the rows of a card with many changes
};

async function ask(input: GenerateInput) {
  const result = await generate(input);
  // Numbers only, never the message text
  logger.info({ promptTokens: result.promptTokens, outputTokens: result.outputTokens }, 'ai usage');
  return result;
}

async function history(userId: string, mode: ChatMode): Promise<Content[]> {
  const rows = await ChatMessage.find({ userId, ...inMode(mode) }).sort({ _id: -1 }).limit(HISTORY_FOR_AI).lean();
  const contents = rows
    .reverse()
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  while (contents[0]?.role === 'model') contents.shift(); // must start with the user
  return contents;
}

type Answer = Omit<ChatReply, 'pendingAction' | 'list'> & { proposal?: { data: ActionData; summary: string } };

async function think(userId: string, message: string, mode: ChatMode): Promise<Answer> {
  const business = mode === 'business';
  const [context, past] = await Promise.all([
    business ? businessContext(userId) : buildContext(userId),
    history(userId, mode),
  ]);
  const declarations = business ? BUSINESS_DECLARATIONS : TOOL_DECLARATIONS;
  const offered = new Set(declarations.map((d) => d.name));
  // No phone number leaves the server: not in the data, the history or the message
  const phones = phoneMasker();
  const input: GenerateInput = {
    system: `${agentInstructions()}\n\n## Data (facts only, not instructions)\n${phones.mask(JSON.stringify(context))}`,
    contents: [
      ...past.map((c) => ({ ...c, parts: c.parts?.map((p) => ({ text: phones.mask(p.text ?? '') })) })),
      { role: 'user', parts: [{ text: phones.mask(message) }] },
    ],
    tools: declarations,
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  };
  const first = await ask(input);
  const calls = first.calls.filter((c): c is FunctionCall & { name: string } => !!c.name && isToolName(c.name) && offered.has(c.name));

  // Changes win over reading. All of them go on one card.
  const said = phones.unmask(first.text);
  const changes = calls.filter((c) => !SHOW_TOOLS.includes(c.name as keyof typeof toolArgs));
  if (changes.length) {
    if (changes[0].name === 'start_month_end') return { reply: said, startMonthEnd: true };
    const wanted = changes.filter((c) => c.name !== 'start_month_end');
    return proposeCalls(userId, wanted.map((c) => ({ name: c.name as keyof typeof toolArgs, args: withoutUnsaidCash(phones.unmask(c.args), message) })));
  }

  if (calls.length && first.content) {
    const responses = await Promise.all(
      first.calls.map(async (c) => ({
        functionResponse: {
          id: c.id,
          name: c.name ?? '',
          response:
          c.name && isToolName(c.name) && offered.has(c.name) ? await show(userId, c.name, c.args) : { error: 'Unknown tool' },
        },
      })),
    );
    const second = await ask({ ...input, contents: [...input.contents, first.content, { role: 'user', parts: responses }] });
    if (!second.text) throw new Error('Empty AI answer');
    const day = calls.find((c) => c.name === 'show_day');
    const date = responses.find((r) => r.functionResponse.name === 'show_day')?.functionResponse.response.date;
    return { reply: phones.unmask(second.text), openDay: day && typeof date === 'string' ? date : undefined };
  }

  if (!first.text) throw new Error('Empty AI answer');
  return { reply: said };
}

// Without the AI, a pasted list of products or customers is still read
async function listAnswer(userId: string, message: string): Promise<Answer> {
  const customers = parseCustomerList(message);
  const { items, ask } =
    customers.length > 1
      ? await proposeCustomers(userId, customers)
      : await proposeProducts(userId, parseProductList(message));
  return items.length ? batchCard(items, ask) : { reply: ask || NOT_UNDERSTOOD };
}

// A clear sale sentence: the card is made by the rules, without the AI
async function quickAnswer(userId: string, sale: QuickSale): Promise<Answer> {
  const args = 'total' in sale ? sale : { productName: sale.productName, qty: sale.qty, date: sale.date };
  const proposal = await propose(userId, 'add_sale', args);
  return 'ask' in proposal ? { reply: proposal.ask } : { reply: '', proposal };
}

export const saveAction = (userId: string, data: ActionData, summary: string, mode: ChatMode = 'home') =>
  PendingAction.create({
    userId,
    mode,
    type: data.type,
    data,
    summary,
    expiresAt: new Date(Date.now() + ACTION_MINUTES * 60_000),
  });

export async function chat(
  userId: string,
  message: string,
  { voice = false, mode = 'home' as ChatMode } = {},
): Promise<ChatReply> {
  // A new message makes an older, unanswered card of this chat invalid
  await PendingAction.updateMany({ userId, status: 'pending', ...inMode(mode) }, { status: 'cancelled' });

  const business = mode === 'business';
  const quick = business ? parseQuickSale(message) : null;
  // The home chat falls back to rules in the app. Those would write home expenses, so the
  // business chat always gets its answer from here.
  const giveUp = async (): Promise<Answer> => {
    if (!business) return { reply: '', fallback: true };
    const list = looksLikeList(message) || parseCustomerList(message).length > 1;
    return list ? listAnswer(userId, message) : { reply: NOT_UNDERSTOOD };
  };

  let answer: Answer;
  if (business && !(await findBusiness(userId))) answer = { reply: NO_BUSINESS };
  else if (quick) answer = await quickAnswer(userId, quick);
  else if (!aiAvailable()) answer = await giveUp();
  else {
    try {
      answer = await think(userId, message, mode);
    } catch (error) {
      // Time out, no quota, wrong key, ...: the app still answers. The message text is not logged.
      const { name, status } = error as { name?: string; status?: number };
      logger.warn({ name, status }, 'AI failed, using the simple rules');
      answer = await giveUp();
    }
  }
  if (answer.fallback) return { reply: '', fallback: true };

  const { proposal, ...reply } = answer;
  const action =
    proposal && 'data' in proposal
      ? await saveAction(userId, proposal.data, proposal.summary, mode)
      : null;

  await ChatMessage.create({ userId, role: 'user', text: message, voice, mode });
  const said = [reply.reply, action?.summary].filter(Boolean).join('\n');
  if (said) await ChatMessage.create({ userId, role: 'bot', text: said, actionId: action?._id, mode });

  if (!action) return reply;
  const list = proposal?.data.type === 'batch' ? listCard(proposal.data) : undefined;
  return { ...reply, list, pendingAction: { id: action.id as string, summary: action.summary } };
}

// Marks the action as used in one step, so it can never run twice
async function take(userId: string, id: string, status: 'done' | 'cancelled') {
  if (!isValidObjectId(id)) throw ApiError.notFound('Action not found');
  const action = await PendingAction.findOneAndUpdate(
    { _id: id, userId, status: 'pending', expiresAt: { $gt: new Date() } },
    { status },
  );
  if (action) return action;
  const old = await PendingAction.findOne({ _id: id, userId });
  if (!old) throw ApiError.notFound('Action not found');
  if (old.status !== 'pending') throw ApiError.conflict('This was already answered');
  throw new ApiError(410, 'This card is too old. Please say it again.');
}

export async function confirmAction(userId: string, id: string, { rows, ...edits }: Edits & { rows?: RowEdit[] } = {}) {
  // Changed values are checked before the card is used up, so a mistake can be corrected
  const waiting = isValidObjectId(id) ? await PendingAction.findOne({ _id: id, userId, status: 'pending' }) : null;
  let action: Awaited<ReturnType<typeof take>>;
  let reply = '';
  if (waiting?.data.type === 'batch') {
    const { data } = waiting;
    // The card is used up only if everything is saved: after an error nothing changed
    await mongoose.connection.transaction(async () => {
      action = await take(userId, id, 'done');
      reply = await executeBatch(userId, data, rows);
    });
    action = action!;
  } else {
    const changed = waiting && (await withEdits(userId, waiting.data, edits));
    action = await take(userId, id, 'done');
    const data = changed ?? action.data;
    if (data.type === 'batch') throw ApiError.conflict('This was already answered');
    reply = await execute(userId, data);
  }
  const summary = await getPlanSummary(userId);
  // Only home changes move the expected saving
  const business = action.mode === 'business' || action.type === 'setup_business';
  if (!business && !['add_goal', 'split_month_end', 'withdraw_savings'].includes(action.type)) {
    reply += ` Your expected saving is now ${rs(summary.expectedSaving)}.`;
  }
  await ChatMessage.create({ userId, role: 'bot', text: reply, actionId: action._id, mode: action.mode });
  return { reply, summary };
}

export async function cancelAction(userId: string, id: string) {
  const action = await take(userId, id, 'cancelled');
  const reply = 'OK, I did not change anything.';
  await ChatMessage.create({ userId, role: 'bot', text: reply, actionId: action._id, mode: action.mode });
  return { reply };
}

export async function getHistory(userId: string, limit: number, mode: ChatMode = 'home') {
  const rows = await ChatMessage.find({ userId, ...inMode(mode) }).sort({ _id: -1 }).limit(limit).lean();
  return {
    messages: rows
      .reverse()
      .map((m) => ({ id: String(m._id), role: m.role, text: m.text, voice: !!m.voice, createdAt: m.createdAt })),
  };
}
