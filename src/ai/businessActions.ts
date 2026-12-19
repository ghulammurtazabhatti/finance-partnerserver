// Proposals and confirmed changes of the business chat. The card always shows the maths.
import type { BusinessType } from '../models/Business';
import type { ExpenseCategory } from '../models/BusinessExpense';
import type { Unit } from '../models/Product';
import { addExpense, transferToHome } from '../services/businessMoneyService';
import { businessToday, dashboard, findBusiness, requireBusiness, setupBusiness } from '../services/businessService';
import { addSale, createProduct, listProducts, priceSale, setRate } from '../services/salesService';
import { rs } from '../utils/money';
import type { Proposal } from './actions';
import { resolveDay } from './dates';
import { matchByName } from './match';
import type { ArgsOf, ToolName } from './tools';

export type BusinessActionData =
  | { type: 'setup_business'; name: string; businessType: BusinessType; openingInvestment: number }
  | { type: 'set_product_rate'; productId: string | null; name: string; unit: Unit; price: number }
  | { type: 'add_sale'; date: string; productId?: string; qty?: number; total?: number }
  | { type: 'add_business_expense'; date: string; name: string; category: ExpenseCategory; amount: number }
  | { type: 'transfer_to_home'; amount: number };

const BAD_DATE = 'I can only use today or a past day. Which day do you mean?';
const RATE_EXAMPLE = 'First tell me its rate, for example: "doodh ka rate 200 kilo".';
const TYPE_NAME: Record<BusinessType, string> = { milk: 'milk shop', kiryana: 'kiryana store', medical: 'medical store', other: 'business' };

const onDay = (date: string, today: string) => (date === today ? 'today' : `on ${date}`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Product = Awaited<ReturnType<typeof listProducts>>['products'][number];
const names = (list: Product[]) => list.map((p) => p.name).join(' or ');

// The product the user means. With no name, a business with one product sells that one.
export function findByName(query: string, list: Product[]): Product | { ask: string } | null {
  if (!query) {
    if (list.length === 1) return list[0];
    return { ask: list.length ? `Which product: ${names(list)}?` : RATE_EXAMPLE };
  }
  const match = matchByName(query, list);
  if ('found' in match) return match.found;
  return 'many' in match ? { ask: `Which one do you mean: ${names(match.many)}?` } : null;
}

async function proposeSetup(userId: string, args: ArgsOf<'setup_business'>): Promise<Proposal> {
  const existing = await findBusiness(userId);
  if (existing) return { ask: `You already have a business: ${existing.name}.` };
  const { name, type, openingInvestment } = args;
  return {
    data: { type: 'setup_business', name, businessType: type, openingInvestment },
    summary: `Start your business "${name}" (${TYPE_NAME[type]}) with ${rs(openingInvestment)}?`,
  };
}

async function proposeRate(userId: string, args: ArgsOf<'set_product_rate'>): Promise<Proposal> {
  const { products } = await listProducts(userId);
  const match = matchByName(args.productName, products);
  if ('many' in match) return { ask: `Which one do you mean: ${names(match.many)}?` };
  const { price } = args;

  if ('none' in match) {
    const name = capital(args.productName);
    if (!args.unit) return { ask: `Is ${rs(price)} for one kg, litre, piece, dozen or pack of ${name}?` };
    return {
      data: { type: 'set_product_rate', productId: null, name, unit: args.unit, price },
      summary: `New product ${name} at ${rs(price)} per ${args.unit}. Add it?`,
    };
  }
  const product = match.found;
  // People say "kilo" for milk measured in litres. Other units would be a different price.
  const loose = ['kg', 'litre'];
  if (args.unit && args.unit !== product.unit && !(loose.includes(args.unit) && loose.includes(product.unit))) {
    return { ask: `${product.name} is sold per ${product.unit}. What is the rate per ${product.unit}?` };
  }
  return {
    data: { type: 'set_product_rate', productId: product.id, name: product.name, unit: product.unit, price },
    summary: product.rate
      ? `Change the ${product.name} rate from ${rs(product.rate)} to ${rs(price)} per ${product.unit}, from today?`
      : `Set the ${product.name} rate to ${rs(price)} per ${product.unit}?`,
  };
}

async function proposeSale(userId: string, args: ArgsOf<'add_sale'>): Promise<Proposal> {
  const business = await requireBusiness(userId);
  const today = businessToday(business);
  const date = resolveDay(args.date, today);
  if (!date) return { ask: BAD_DATE };
  const { qty, total } = args;
  const query = args.productName?.trim() ?? '';
  if (!qty && !total) return { ask: 'How much did you sell?' };

  let product: Product | undefined;
  // "15000 ki sale" names no product: none is guessed
  if (qty || query) {
    const { products } = await listProducts(userId);
    const found = findByName(query, products);
    if (!found) return { ask: `I could not find "${query}" in your products. ${RATE_EXAMPLE}` };
    if ('ask' in found) return found;
    product = found;
  }

  if (product && qty) {
    if (!product.rate) return { ask: `What is the rate of ${product.name} per ${product.unit}?` };
    const price = await priceSale(userId, { date, productId: product.id, qty });
    const when = date === today ? '' : ` ${onDay(date, today)}`;
    return {
      data: { type: 'add_sale', date, productId: product.id, qty },
      summary: `${qty} ${product.unit} ${product.name} x ${rs(price.unitPrice!)} = ${rs(price.total)}. Add sale${when}?`,
    };
  }
  if (!total) return { ask: 'How much did you sell?' };
  return {
    data: { type: 'add_sale', date, productId: product?.id, total },
    summary: `Add a sale of ${rs(total)}${product ? ` (${product.name})` : ''} ${onDay(date, today)}?`,
  };
}

export async function proposeBusiness(userId: string, tool: ToolName, args: unknown): Promise<Proposal> {
  if (tool === 'setup_business') return proposeSetup(userId, args as ArgsOf<'setup_business'>);
  if (tool === 'set_product_rate') return proposeRate(userId, args as ArgsOf<'set_product_rate'>);
  if (tool === 'add_sale') return proposeSale(userId, args as ArgsOf<'add_sale'>);

  const business = await requireBusiness(userId);
  const today = businessToday(business);
  if (tool === 'add_business_expense') {
    const { name, category, amount, date: said } = args as ArgsOf<'add_business_expense'>;
    const date = resolveDay(said, today);
    if (!date) return { ask: BAD_DATE };
    return {
      data: { type: 'add_business_expense', date, name, category, amount },
      summary: `Add a business expense ${onDay(date, today)}: ${name} (${category}), ${rs(amount)}?`,
    };
  }
  if (tool === 'transfer_to_home') {
    const { amount } = args as ArgsOf<'transfer_to_home'>;
    return {
      data: { type: 'transfer_to_home', amount },
      summary: `Move ${rs(amount)} from ${business.name} to Home? It is added to your home income.`,
    };
  }
  return { ask: 'Sorry, I cannot do that.' };
}

export async function executeBusiness(userId: string, data: BusinessActionData): Promise<string> {
  switch (data.type) {
    case 'setup_business':
      await setupBusiness(userId, { name: data.name, type: data.businessType, openingInvestment: data.openingInvestment });
      return `${data.name} is ready. Now tell me your rates, for example: "doodh ka rate 200 kilo".`;
    case 'set_product_rate':
      if (data.productId) await setRate(userId, data.productId, data.price);
      else await createProduct(userId, data);
      return `Done. ${data.name} is ${rs(data.price)} per ${data.unit}.`;
    case 'add_sale': {
      const sale = await addSale(userId, data, 'chat');
      const { todaySales } = await dashboard(userId);
      return `Sale added: ${rs(sale.total)}. Today's sales: ${rs(todaySales)}.`;
    }
    case 'add_business_expense':
      await addExpense(userId, data);
      return `Expense saved: ${data.name}, ${rs(data.amount)}.`;
    case 'transfer_to_home':
      await transferToHome(userId, { amount: data.amount });
      return `Done. ${rs(data.amount)} moved to Home.`;
  }
}

// The only facts about the business that are sent to the AI
export async function businessContext(userId: string) {
  const [board, { products }] = await Promise.all([dashboard(userId), listProducts(userId)]);
  return {
    mode: 'business',
    today: board.date,
    businessName: board.business.name,
    businessType: board.business.type,
    products: products.slice(0, 40).map((p) => ({ name: p.name, unit: p.unit, rate: p.rate ? rs(p.rate) : 'not set' })),
    todaySales: rs(board.todaySales),
  };
}

export async function showBusinessToday(userId: string) {
  const board = await dashboard(userId);
  return { date: board.date, todaySales: rs(board.todaySales), numberOfSales: board.todayCount };
}
