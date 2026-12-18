import type { Request, Response } from 'express';

import { PRIVACY } from '../content/privacy';
import { deleteAccountByEmail } from '../services/accountService';

// Only our own fixed text goes into the pages, never what a visitor typed
const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - Finance Partner</title>
<style>body{font:17px/1.6 sans-serif;max-width:640px;margin:0 auto;padding:20px}p[dir=rtl]{font-size:19px;line-height:2}input,button{display:block;font:inherit;padding:10px;margin:8px 0;width:100%;box-sizing:border-box}</style>
</head><body><h1>Finance Partner: ${title}</h1>${body}</body></html>`;

const FORM = `<p>Deleting removes your account and all its data for ever.</p>
<form method="post" action="/delete-account">
<input type="email" name="email" placeholder="Email" aria-label="Email" required>
<input type="password" name="password" placeholder="Password" aria-label="Password" required>
<button type="submit">Delete my account</button></form>
<p><a href="/privacy">Privacy</a></p>`;

export function privacy(_req: Request, res: Response) {
  const sections = PRIVACY.map((s) => `<h2>${s.title}</h2><p>${s.english}</p><p dir="rtl" lang="ur">${s.urdu}</p>`).join('');
  res.send(page('Privacy', sections + '<p><a href="/delete-account">Delete my account</a></p>'));
}

export function deleteForm(_req: Request, res: Response) {
  res.send(page('Delete account', FORM));
}

export async function deleteSubmit(req: Request, res: Response) {
  const { email, password } = req.body ?? {};
  const done = typeof email === 'string' && typeof password === 'string' && (await deleteAccountByEmail(email, password));
  res.status(done ? 200 : 403).send(
    page('Delete account', done ? '<p>Your account and all its data are deleted.</p>' : '<p><b>Wrong email or password.</b></p>' + FORM),
  );
}
