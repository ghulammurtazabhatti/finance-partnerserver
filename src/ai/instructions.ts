import { readFileSync } from 'node:fs';
import path from 'node:path';

import { env } from '../config/env';

// Works from src/ai and from dist/ai
const FILE = path.join(__dirname, '../../src/ai/instructions/agent.md');
let cached = readFileSync(FILE, 'utf8'); // read at start-up

// In development the file is read every time, so edits show at once
export function agentInstructions(): string {
  if (env.NODE_ENV === 'development') cached = readFileSync(FILE, 'utf8');
  return cached;
}
