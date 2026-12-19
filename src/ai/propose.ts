// Turns all the tool calls of one message into one card
import { MAX_LIST, type ParsedProduct } from '../services/listParser';
import { listProducts } from '../services/salesService';
import { rs } from '../utils/money';
import { type ActionData, propose } from './actions';
import { ALONE, type BatchItem, type ListRow, type SingleAction } from './batch';
import { proposeCustomers } from './customerActions';
import { matchByName } from './match';
import { toolArgs, type ToolName } from './tools';

export type Card = { reply: string; proposal?: { data: ActionData; summary: string } };

const TOO_MANY = `I can add at most ${MAX_LIST} at once. Send the first ${MAX_LIST}, then the rest.`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

const EDITABLE: Partial<Record<SingleAction['type'], ListRow['edit']>> = {
  add_extra: ['name', 'amount'],
  add_plan_item: ['name', 'amount'],
  add_business_expense: ['name', 'amount'],
};

// A row for a change that was proposed on its own
function rowOf(data: SingleAction, summary: string): ListRow {
  const text = summary.replace(/ Add sale.*\?$/, '').replace(/[?.]$/, '');
  const row: ListRow = { text, name: 'name' in data ? data.name : text, checked: true, edit: EDITABLE[data.type] ?? [] };
  if (data.type === 'add_sale') {
    return { ...row, qty: data.qty, amount: data.total, edit: data.qty ? ['qty'] : ['amount'] };
  }
  if ('amount' in data) row.amount = data.amount;
  return row;
}

// New products and new prices. A missing unit means "piece", shown on the card.
export async function proposeProducts(userId: string, products: ParsedProduct[]) {
  const { products: known } = await listProducts(userId);
  const items: BatchItem[] = [];
  const noPrice: string[] = [];
  const seen = new Set<string>();

  for (const wanted of products) {
    const name = capital(wanted.name.trim());
    if (!name) continue;
    if (!wanted.price) {
      noPrice.push(name);
      continue;
    }
    // Only the same name is the same product: "basmati chawal" is not "chawal"
    const match = matchByName(name, known);
    const old = 'found' in match && match.found.name.split(/\s+/).length === name.split(/\s+/).length ? match.found : null;
    const unit = old?.unit ?? wanted.unit ?? 'piece';
    const price = wanted.price;
    const data: SingleAction = { type: 'set_product_rate', productId: old?.id ?? null, name: old?.name ?? name, unit, price };
    const key = data.name.toLowerCase();
    const row: ListRow = {
      text: `${data.name}: ${rs(price)} per ${unit}`,
      name: data.name,
      unit,
      amount: price,
      checked: true,
      edit: old ? ['amount'] : ['name', 'unit', 'amount'],
    };
    if (seen.has(key)) {
      row.checked = false;
      row.warning = `${data.name} is twice in this list`;
    } else if (old && wanted.unit && wanted.unit !== old.unit) {
      row.checked = false;
      row.warning = `${old.name} is sold per ${old.unit}, not per ${wanted.unit}`;
    } else if (old?.rate === price) {
      row.checked = false;
      row.warning = `${old.name} is already ${rs(price)}`;
    } else if (old?.rate) {
      row.warning = `${old.name} already exists at ${rs(old.rate)}: update to ${rs(price)}?`;
    }
    seen.add(key);
    items.push({ data, row });
  }
  const ask = noPrice.length ? `What is the price of ${listNames(noPrice)}?` : '';
  return { items, ask };
}

type Call = { name: ToolName; args: unknown };
type ManyArgs = { items: Record<string, unknown>[] };

const ONE_OF: Partial<Record<ToolName, ToolName>> = { add_sales: 'add_sale', add_business_expenses: 'add_business_expense' };

export function batchCard(items: BatchItem[], ask = ''): Card {
  if (items.length > MAX_LIST) return { reply: TOO_MANY };
  const products = items.every((i) => i.data.type === 'set_product_rate');
  const customers = items.every((i) => i.data.type === 'add_customer');
  const what = products ? 'products' : customers ? 'customers' : '';
  const summary = what ? `Add these ${items.length} ${what}?` : `Save these ${items.length} changes?`;
  return { reply: ask, proposal: { data: { type: 'batch', items }, summary } };
}

export async function proposeCalls(userId: string, calls: Call[]): Promise<Card> {
  const items: BatchItem[] = [];
  const singles: { data: ActionData; summary: string }[] = [];
  const asks: string[] = [];
  let skipped = false;

  const one = async (tool: ToolName, args: unknown) => {
    const proposal = await propose(userId, tool, args);
    if ('ask' in proposal) return asks.push(proposal.ask);
    const data = proposal.data as SingleAction;
    singles.push(proposal);
    items.push({ data, row: rowOf(data, proposal.summary) });
  };

  // All new customers are checked together, so a number cannot be used twice
  const customers: unknown[] = [];

  for (const call of calls) {
    if (items.length > MAX_LIST) break;
    if (ALONE.has(call.name) && calls.length > 1) {
      skipped = true;
    } else if (call.name === 'add_products') {
      const parsed = toolArgs.add_products.safeParse(call.args);
      if (!parsed.success) asks.push('I did not get the list. Please send it again.');
      else if (parsed.data.items.length > MAX_LIST) return { reply: TOO_MANY };
      else {
        const many = await proposeProducts(userId, parsed.data.items);
        items.push(...many.items);
        if (many.ask) asks.push(many.ask);
      }
    } else if (call.name === 'add_customer') {
      customers.push(call.args);
    } else if (call.name === 'add_customers') {
      const list = (call.args as ManyArgs | undefined)?.items;
      if (!Array.isArray(list)) asks.push('I did not get the list. Please send it again.');
      else customers.push(...list);
    } else if (ONE_OF[call.name]) {
      const list = (call.args as ManyArgs | undefined)?.items;
      if (!Array.isArray(list)) asks.push('I did not get the list. Please send it again.');
      else if (list.length > MAX_LIST) return { reply: TOO_MANY };
      else for (const args of list) await one(ONE_OF[call.name]!, args);
    } else await one(call.name, call.args);
  }

  if (customers.length > MAX_LIST) return { reply: TOO_MANY };
  if (customers.length) {
    const added = await proposeCustomers(userId, customers);
    // One new customer keeps the simple Yes / No card. A taken number is only explained.
    if (customers.length === 1 && added.items.length === 1) {
      const [item] = added.items;
      if (item.row.warning) asks.push(`${item.row.warning}.`);
      else {
        singles.push({ data: item.data, summary: added.summaries[0] });
        items.push(item);
      }
    } else items.push(...added.items);
    if (added.ask) asks.push(added.ask);
  }

  // One question at a time
  const ask = asks[0] ?? (skipped ? 'Some things need their own card. Tell me those again after this.' : '');
  if (!items.length) return { reply: ask || 'Sorry, I cannot do that.' };
  // A single change keeps its simple Yes / No card
  if (items.length === 1 && singles.length === 1) return { reply: ask, proposal: singles[0] };
  return batchCard(items, ask);
}
