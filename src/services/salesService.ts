// Products, their rates and sales. total = qty x the rate of that day, in whole rupees.
import { isValidObjectId, type Types } from 'mongoose';

import { Customer } from '../models/Customer';
import { DeliveryChange } from '../models/DeliveryChange';
import { Product, type ProductDoc, type Unit } from '../models/Product';
import { Sale } from '../models/Sale';
import { ApiError } from '../utils/ApiError';
import { dateKeyIn } from '../utils/dates';
import { businessDate, businessToday, requireBusiness } from './businessService';
import { loadDeliveries } from './deliveries';

type Rate = { price: number; from: string };

// The newest rate that had started on that day. Before the first rate, the first one.
export function rateOn(rates: Rate[], date: string): number | null {
  const sorted = [...rates].sort((a, b) => a.from.localeCompare(b.from));
  const rate = sorted.filter((r) => r.from <= date).at(-1) ?? sorted[0];
  return rate?.price ?? null;
}

// qty may be 1.5 or 0.25 (250 g). Grams are counted as whole numbers so no paisa is lost.
export const saleTotal = (qty: number, price: number) => Math.round((Math.round(qty * 1000) * price) / 1000);

function toPublicProduct(p: ProductDoc, today: string) {
  return {
    id: p.id as string,
    name: p.name,
    unit: p.unit,
    rate: rateOn(p.rates, today),
    rates: p.rates.map((r) => ({ price: r.price, from: r.from })),
  };
}

export async function listProducts(userId: string) {
  const business = await requireBusiness(userId);
  const products = await Product.find({ userId, businessId: business._id, active: true }).sort({ _id: 1 });
  return { products: products.map((p) => toPublicProduct(p, businessToday(business))) };
}

async function findProduct(userId: string, id: string) {
  const product = isValidObjectId(id) ? await Product.findOne({ _id: id, userId, active: true }) : null;
  if (!product) throw ApiError.notFound('Product not found');
  return product;
}

async function sameName(userId: string, name: string, exceptId?: string) {
  const all = await Product.find({ userId });
  return all.find((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());
}

type ProductInput = { name: string; unit: Unit; price?: number };

export async function createProduct(userId: string, input: ProductInput) {
  const business = await requireBusiness(userId);
  const today = businessToday(business);
  const existing = await sameName(userId, input.name);
  if (existing?.active) throw ApiError.conflict(`You already have "${existing.name}"`);

  const rate = input.price ? { price: input.price, from: today } : null;
  // A removed product with this name comes back, with its old rates
  const product = existing ?? new Product({ userId, businessId: business._id, rates: [] });
  product.set({ name: input.name, unit: input.unit, active: true });
  if (rate) product.rates = withRate(product.rates, rate);
  await product.save();
  return toPublicProduct(product, today);
}

export async function updateProduct(userId: string, id: string, changes: Partial<Pick<ProductInput, 'name' | 'unit'>>) {
  const business = await requireBusiness(userId);
  const product = await findProduct(userId, id);
  if (changes.name && (await sameName(userId, changes.name, product.id))) {
    throw ApiError.conflict(`You already have "${changes.name}"`);
  }
  product.set(changes);
  await product.save();
  return toPublicProduct(product, businessToday(business));
}

// A product someone gets daily cannot be removed. With history it is only hidden.
export async function removeProduct(userId: string, id: string) {
  const product = await findProduct(userId, id);
  const ordered = await Customer.findOne({
    userId,
    regular: { $elemMatch: { productId: product._id, to: null } },
  });
  if (ordered) throw ApiError.badRequest(`${ordered.name} gets ${product.name} daily. Change their order first`);
  const used =
    (await Sale.exists({ userId, productId: product._id })) ||
    (await Customer.exists({ userId, 'regular.productId': product._id })) ||
    (await DeliveryChange.exists({ userId, 'extra.productId': product._id }));
  if (used) {
    product.active = false;
    await product.save();
  } else await product.deleteOne();
}

// One rate per start day: saying it again on the same day corrects it
const withRate = (rates: Rate[], rate: Rate) =>
  [...rates.filter((r) => r.from !== rate.from).map((r) => ({ price: r.price, from: r.from })), rate].sort((a, b) =>
    a.from.localeCompare(b.from),
  );

export async function setRate(userId: string, id: string, price: number, from?: string) {
  const business = await requireBusiness(userId);
  const product = await findProduct(userId, id);
  product.rates = withRate(product.rates, { price, from: businessDate(business, from) });
  await product.save();
  return toPublicProduct(product, businessToday(business));
}

type SaleLike = {
  _id: unknown;
  date: string;
  productId?: Types.ObjectId | null;
  name?: string | null;
  unit?: string | null;
  qty?: number | null;
  unitPrice?: number | null;
  total: number;
  note?: string | null;
  createdBy: string;
  createdAt: Date;
};

// A mistake can be deleted only on the day it was written
export const madeToday = (business: { timezone: string }, createdAt: Date) =>
  dateKeyIn(business.timezone, createdAt) === businessToday(business);

export function toPublicSale(business: { timezone: string }, s: SaleLike) {
  return {
    id: String(s._id),
    date: s.date,
    productId: s.productId ? String(s.productId) : null,
    name: s.name ?? null,
    unit: s.unit ?? null,
    qty: s.qty ?? null,
    unitPrice: s.unitPrice ?? null,
    total: s.total,
    note: s.note ?? '',
    createdBy: s.createdBy,
    canDelete: madeToday(business, s.createdAt),
  };
}

export type SaleInput = { date?: string; productId?: string; qty?: number; total?: number; note?: string; customerId?: string };

// What a sale would be, without saving it: the chat card shows this maths
export async function priceSale(userId: string, input: SaleInput) {
  const business = await requireBusiness(userId);
  const date = businessDate(business, input.date);
  const product = input.productId ? await findProduct(userId, input.productId) : null;

  if (product && input.qty) {
    const unitPrice = rateOn(product.rates, date);
    if (!unitPrice) throw ApiError.badRequest(`Set a rate for ${product.name} first`);
    const total = saleTotal(input.qty, unitPrice);
    if (total < 1) throw ApiError.badRequest('This is less than 1 rupee');
    return { business, date, product, qty: input.qty, unitPrice, total };
  }
  if (!input.total) throw ApiError.badRequest(product ? 'Write how much you sold' : 'Write the total of the sale');
  return { business, date, product, qty: undefined, unitPrice: undefined, total: input.total };
}

export async function addSale(userId: string, input: SaleInput, createdBy: 'chat' | 'form' = 'form') {
  const { business, date, product, qty, unitPrice, total } = await priceSale(userId, input);
  // A sale to a monthly customer is on credit
  let customer = null;
  if (input.customerId) {
    customer = isValidObjectId(input.customerId) ? await Customer.findOne({ _id: input.customerId, userId }) : null;
    if (!customer) throw ApiError.notFound('Customer not found');
  }
  const sale = await Sale.create({
    customerId: customer?._id,
    paymentType: customer?.paymentType === 'monthly' ? 'credit' : 'cash',
    userId,
    businessId: business._id,
    date,
    productId: product?._id,
    name: product?.name,
    unit: product?.unit,
    qty,
    unitPrice,
    total,
    note: input.note,
    createdBy,
  });
  return toPublicSale(business, sale);
}

export async function listSales(userId: string, query: { date?: string; month?: string }) {
  const business = await requireBusiness(userId);
  const date = query.month
    ? { $gte: `${query.month}-01`, $lte: `${query.month}-31` }
    : businessDate(business, query.date);
  const sales = await Sale.find({ userId, businessId: business._id, date }).sort({ date: -1, createdAt: -1 }).lean();
  // Customers' daily deliveries are part of the sales too. They are changed on the customer, not here.
  const delivered = await loadDeliveries(userId, business._id, businessToday(business));
  const names = new Map(delivered.customers.map((c) => [String(c._id), c.name]));
  const wanted = typeof date === 'string' ? date : query.month!;
  const deliveries = delivered.all
    .filter((d) => d.date.startsWith(wanted))
    .map((d) => ({
      id: `delivery:${d.customerId}:${d.date}:${d.productId}:${d.kind}`,
      date: d.date,
      productId: d.productId,
      name: d.name,
      unit: d.unit,
      qty: d.qty,
      unitPrice: null,
      total: d.total,
      note: '',
      createdBy: 'delivery' as const,
      canDelete: false,
      customerName: names.get(d.customerId) ?? null,
    }));
  const all = [
    ...sales.map((s) => ({ ...toPublicSale(business, s), customerName: names.get(String(s.customerId)) ?? null })),
    ...deliveries,
  ].sort((a, b) => b.date.localeCompare(a.date));
  return { sales: all, total: all.reduce((n, s) => n + s.total, 0), count: all.length };
}

export async function removeSale(userId: string, id: string) {
  const business = await requireBusiness(userId);
  const sale = isValidObjectId(id) ? await Sale.findOne({ _id: id, userId }) : null;
  if (!sale) throw ApiError.notFound('Sale not found');
  if (!madeToday(business, sale.createdAt)) throw ApiError.badRequest('Only sales written today can be deleted');
  await sale.deleteOne();
}
