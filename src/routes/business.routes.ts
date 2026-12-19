import { type RequestHandler, Router } from 'express';
import type { ZodType } from 'zod';

import * as business from '../controllers/business.controller';
import * as customer from '../controllers/customer.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import * as v from '../validators/business.validator';

export const businessRouter = Router();
businessRouter.use(requireAuth);

const route = (method: 'get' | 'post' | 'patch' | 'delete', path: string, handler: Parameters<typeof asyncHandler>[0], body?: ZodType) => {
  const checks: RequestHandler[] = body ? [validate(body)] : [];
  businessRouter[method](path, ...checks, asyncHandler(handler));
};

route('get', '/setup', business.get);
route('post', '/setup', business.setup, v.setupSchema);
route('patch', '/setup', business.update, v.updateBusinessSchema);
route('get', '/dashboard', business.dashboard);

route('get', '/products', business.products);
route('post', '/products', business.createProduct, v.productSchema);
route('post', '/products/preview', business.previewProducts, v.listTextSchema);
route('patch', '/products/:id', business.updateProduct, v.updateProductSchema);
route('delete', '/products/:id', business.removeProduct);
route('post', '/products/:id/rate', business.setRate, v.rateSchema);

route('get', '/sales', business.listSales);
route('post', '/sales', business.createSale, v.saleSchema);
route('delete', '/sales/:id', business.removeSale);

route('get', '/expenses', business.expenses);
route('post', '/expenses', business.createExpense, v.expenseSchema);
route('patch', '/expenses/:id', business.updateExpense, v.updateExpenseSchema);
route('delete', '/expenses/:id', business.removeExpense);

route('get', '/transfers', business.transfers);
route('post', '/transfers', business.createTransfer, v.transferSchema);
route('delete', '/transfers/:id', business.removeTransfer);

route('get', '/customers', customer.list);
route('post', '/customers', customer.create, v.customerSchema);
route('post', '/customers/preview', customer.preview, v.listTextSchema);
route('post', '/customers/bulk', customer.bulk, v.bulkCustomersSchema);
route('get', '/customers/:id', customer.get);
route('patch', '/customers/:id', customer.update, v.updateCustomerSchema);
route('delete', '/customers/:id', customer.remove);
route('post', '/customers/:id/days/:date/skip', customer.skip, v.skipDaySchema);
route('post', '/customers/:id/days/:date/extra', customer.extra, v.orderSchema);
route('delete', '/customers/:id/days/:date/extra', customer.removeExtra);
route('post', '/customers/:id/days/:date/qty', customer.qty, v.orderSchema);
