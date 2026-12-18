import request from 'supertest';

import { app } from '../../src/app';

export type Auth = { Authorization: string };

// A new user with a salary. Returns the header to send with requests.
export async function newUser(email = 'u@example.com', salary = 100000): Promise<Auth> {
  const reg = await request(app).post('/api/auth/register').send({ name: 'U', email, password: 'secret123' });
  const auth = { Authorization: 'Bearer ' + reg.body.token };
  await request(app).patch('/api/me/profile').set(auth).send({ salary });
  return auth;
}

export const get = (auth: Auth, url: string) => request(app).get('/api' + url).set(auth);
export const post = (auth: Auth, url: string, body: object = {}) => request(app).post('/api' + url).set(auth).send(body);
export const patch = (auth: Auth, url: string, body: object) => request(app).patch('/api' + url).set(auth).send(body);
export const del = (auth: Auth, url: string) => request(app).delete('/api' + url).set(auth);
