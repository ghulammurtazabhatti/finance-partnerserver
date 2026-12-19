import { type RequestHandler, Router } from 'express';
import type { ZodType } from 'zod';

import * as business from '../controllers/business.controller';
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
