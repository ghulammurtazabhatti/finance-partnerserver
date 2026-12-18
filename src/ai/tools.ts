// The actions the AI may choose. It only chooses: the server checks, the user taps Yes.
import type { FunctionDeclaration } from '@google/genai';
import { z } from 'zod';

const date = { type: 'string', description: '"today", "yesterday" or YYYY-MM-DD. Never a future date.' };
const name = { type: 'string', description: 'The name as the user said it' };
const rupees = { type: 'integer', description: 'Whole rupees' };
const planType = { type: 'string', enum: ['monthly', 'weekly', 'daily'] };

function declare(toolName: string, description: string, properties: object = {}, required = Object.keys(properties)): FunctionDeclaration {
  return {
    name: toolName,
    description,
    parametersJsonSchema: { type: 'object', properties, required, additionalProperties: false },
  };
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  declare('skip_daily_item', 'The user did not buy a daily item on a day.', { date, itemName: name }),
  declare('unskip_daily_item', 'The user did buy a daily item that was marked as not bought.', { date, itemName: name }),
  declare('add_extra', 'A one-time expense on a day, not part of the plan.', { date, name, amount: rupees }),
  declare('add_plan_item', 'Add a repeating expense to the plan.', { type: planType, name, amount: rupees }),
  declare('remove_plan_item', 'Remove a repeating expense from the plan.', { itemName: name }),
  declare('confirm_day', 'The user says everything listed for a day is correct.', { date }),
  declare('show_day', 'Read what was bought on a day.', { date }),
  declare('show_month', 'Read the totals of this month.'),
  declare('show_goals', 'Read the savings goals and their progress.'),
  declare('add_goal', 'Create a savings goal.', { name, target: rupees, alreadySaved: rupees }, ['name', 'target']),
  declare('start_month_end', 'The user wants to do the month-end saving but gave no goals or amounts yet.'),
  declare(
    'split_month_end',
    'Save money of this month into goals.',
    {
      amount: { ...rupees, description: 'The total to save, in whole rupees' },
      splits: {
        type: 'array',
        items: {
          type: 'object',
          properties: { goalName: name, amount: { ...rupees, description: 'Leave out to share equally' } },
          required: ['goalName'],
          additionalProperties: false,
        },
      },
    },
  ),
  declare('set_salary', 'Change the monthly salary.', { amount: rupees }),
  declare(
    'add_side_income',
    'Record money the user earned from side income (business, freelance, tuition, rent...).',
    {
      sourceName: { ...name, description: 'The user\'s own words for where the money came from, e.g. "tuition" or "side business". Never pick a source they did not say.' },
      date,
      amount: rupees,
      note: { type: 'string', description: 'Only for extra detail the user gave. Usually leave out.' },
    },
    ['date', 'amount'],
  ),
  declare(
    'add_income_source',
    'Add a new income source. It does not record money earned.',
    { name, kind: { type: 'string', enum: ['fixed', 'side'], description: 'fixed = same every month' }, amount: { ...rupees, description: 'Monthly amount, only for fixed' } },
    ['name', 'kind'],
  ),
  declare('show_income', 'Read the income sources and the income of this month.'),
  declare('show_savings', 'Read the total savings since the user started, month by month.'),
  declare(
    'withdraw_savings',
    'Take money out of the savings (emergency, family reward, ...).',
    {
      amount: rupees,
      goalName: { ...name, description: 'The goal to take it from, only if the user named one' },
      reason: { type: 'string', description: 'What it is for, in the user\'s words' },
    },
    ['amount'],
  ),
];

const day = z.string().min(1);
const text = z.string().trim().min(1).max(80);
const money = z.number().int().min(0).max(1_000_000_000);
const positive = money.min(1);

export const toolArgs = {
  skip_daily_item: z.object({ date: day, itemName: text }),
  unskip_daily_item: z.object({ date: day, itemName: text }),
  add_extra: z.object({ date: day, name: text, amount: positive }),
  add_plan_item: z.object({ type: z.enum(['monthly', 'weekly', 'daily']), name: text, amount: positive }),
  remove_plan_item: z.object({ itemName: text }),
  confirm_day: z.object({ date: day }),
  show_day: z.object({ date: day }),
  show_month: z.object({}),
  show_goals: z.object({}),
  add_goal: z.object({ name: text, target: positive, alreadySaved: money.optional() }),
  start_month_end: z.object({}),
  split_month_end: z.object({
    amount: positive,
    splits: z.array(z.object({ goalName: text, amount: money.optional() })).min(1).max(20),
  }),
  set_salary: z.object({ amount: money }),
  add_side_income: z.object({
    sourceName: z.string().trim().max(80).optional(),
    date: day,
    amount: positive,
    note: z.string().trim().max(120).optional(),
  }),
  add_income_source: z.object({ name: text, kind: z.enum(['fixed', 'side']), amount: money.optional() }),
  show_income: z.object({}),
  show_savings: z.object({}),
  withdraw_savings: z.object({
    amount: positive,
    goalName: z.string().trim().max(80).optional(),
    reason: z.string().trim().max(120).optional(),
  }),
};

export type ToolName = keyof typeof toolArgs;
export type ArgsOf<T extends ToolName> = z.infer<(typeof toolArgs)[T]>;

export const isToolName = (value: string): value is ToolName => value in toolArgs;
export const SHOW_TOOLS: ToolName[] = ['show_day', 'show_month', 'show_goals', 'show_income', 'show_savings'];
