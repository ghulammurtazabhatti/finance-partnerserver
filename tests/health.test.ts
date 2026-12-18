import mongoose from 'mongoose';
import request from 'supertest';
import { expect, it } from 'vitest';

import { app } from '../src/app';

// No database is connected in this file: /health must answer anyway (cold start check)
it('answers without the database', async () => {
  expect(mongoose.connection.readyState).toBe(0);
  const res = await request(app).get('/api/health');
  expect(res.body).toEqual({ ok: true });
});
