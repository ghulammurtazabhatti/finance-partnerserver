import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { useTestDb } from './helpers/db';

useTestDb();

const user = { name: 'Ali', email: 'Ali@Example.com', password: 'secret123' };

describe('auth', () => {
  it('registers a user and returns token + user without passwordHash', async () => {
    const res = await request(app).post('/api/auth/register').send(user);
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      name: 'Ali',
      email: 'ali@example.com',
      userType: null,
      salary: 0,
      timezone: 'Asia/Karachi',
      onboardingDone: false,
    });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('rejects a short password and a bad email', async () => {
    const short = await request(app).post('/api/auth/register').send({ ...user, password: '1234567' });
    expect(short.status).toBe(400);
    expect(short.body.error).toMatch(/at least 8/);
    const bad = await request(app).post('/api/auth/register').send({ ...user, email: 'nope' });
    expect(bad.status).toBe(400);
  });

  it('rejects a second register with the same email (any case)', async () => {
    await request(app).post('/api/auth/register').send(user);
    const again = await request(app).post('/api/auth/register').send({ ...user, email: 'ALI@example.com' });
    expect(again.status).toBe(409);
  });

  it('logs in with the right password', async () => {
    await request(app).post('/api/auth/register').send(user);
    const res = await request(app).post('/api/auth/login').send({ email: 'ali@example.com', password: 'secret123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.email).toBe('ali@example.com');
  });

  it('rejects a wrong password and an unknown email with 401', async () => {
    await request(app).post('/api/auth/register').send(user);
    const wrong = await request(app).post('/api/auth/login').send({ email: 'ali@example.com', password: 'wrongpass1' });
    expect(wrong.status).toBe(401);
    const unknown = await request(app).post('/api/auth/login').send({ email: 'x@example.com', password: 'secret123' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toBe(wrong.body.error);
  });

  it('GET /me needs a valid token', async () => {
    const reg = await request(app).post('/api/auth/register').send(user);
    const ok = await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + reg.body.token);
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('ali@example.com');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });
});
