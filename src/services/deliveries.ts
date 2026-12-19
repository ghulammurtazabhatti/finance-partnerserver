// What was delivered to customers: the regular order of each day plus that day's changes.
// Nothing is stored per day; it is worked out with the rate of that day.
import type { ICustomer } from '../models/Customer';
import { Customer } from '../models/Customer';
import { DeliveryChange, type IDeliveryChange } from '../models/DeliveryChange';
import { Product, type IProduct } from '../models/Product';
import { addDays } from '../utils/dates';
import { groupBy } from '../utils/groupBy';
import { rateOn, saleTotal } from './salesService';

export type Delivery = {
  customerId: string;
  date: string;
  productId: string;
  name: string;
  unit: string;
  qty: number;
  total: number;
  credit: boolean;
  kind: 'regular' | 'extra';
};

type WithId<T> = T & { _id: unknown };

export function deliveriesOf(
  customer: WithId<ICustomer>,
  changes: IDeliveryChange[],
  products: Map<string, WithId<IProduct>>,
  until: string,
): Delivery[] {
  const byDate = new Map(changes.map((c) => [c.date, c]));
  const result: Delivery[] = [];
  const add = (date: string, productId: unknown, qty: number, credit: boolean, kind: Delivery['kind']) => {
    const product = products.get(String(productId));
    if (!product || !(qty > 0)) return;
    const total = saleTotal(qty, rateOn(product.rates, date) ?? 0);
    result.push({ customerId: String(customer._id), date, productId: String(productId), name: product.name, unit: product.unit, qty, total, credit, kind });
  };

  for (let date = customer.startDate; date <= until; date = addDays(date, 1)) {
    const change = byDate.get(date);
    if (!change?.skipped) {
      for (const order of customer.regular) {
        if (order.from > date || (order.to && order.to < date)) continue;
        const changed = change?.qty.find((q) => String(q.productId) === String(order.productId));
        add(date, order.productId, changed?.qty ?? order.qty, order.credit, 'regular');
      }
    }
    for (const extra of change?.extra ?? []) add(date, extra.productId, extra.qty, extra.credit, 'extra');
  }
  return result;
}

// Everything the business needs to work out deliveries, in three reads
export async function loadDeliveries(userId: string, businessId: unknown, until: string) {
  const mine = { userId, businessId: businessId as string };
  const [customers, changes, products] = await Promise.all([
    Customer.find(mine).lean(),
    DeliveryChange.find(mine).lean(),
    Product.find(mine).lean(),
  ]);
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const changesOf = groupBy(changes, (c) => String(c.customerId));
  const byCustomer = new Map(
    customers.map((c) => [String(c._id), deliveriesOf(c, changesOf.get(String(c._id)) ?? [], byId, until)]),
  );
  return { customers, byCustomer, products: byId, all: [...byCustomer.values()].flat() };
}
