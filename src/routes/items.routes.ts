import { Router } from 'express';

import * as items from '../controllers/items.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { bulkItemsSchema, createItemSchema, updateItemSchema } from '../validators/items.validator';

export const itemsRouter = Router();

itemsRouter.use(requireAuth);
itemsRouter.get('/', asyncHandler(items.list));
itemsRouter.post('/bulk', validate(bulkItemsSchema), asyncHandler(items.bulk));
itemsRouter.post('/', validate(createItemSchema), asyncHandler(items.create));
itemsRouter.patch('/:id', validate(updateItemSchema), asyncHandler(items.update));
itemsRouter.delete('/:id', asyncHandler(items.remove));
