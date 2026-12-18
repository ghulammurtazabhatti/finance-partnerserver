import { readFileSync } from 'node:fs';
import path from 'node:path';

import { env } from '../config/env';

// A text file from the instructions folder (the path works from src/ai and from dist/ai)
function instructionFile(name: string) {
  const file = path.join(__dirname, '../../src/ai/instructions', name);
  let cached = readFileSync(file, 'utf8'); // read at start-up
  // In development the file is read every time, so edits show at once
  return () => {
    if (env.NODE_ENV === 'development') cached = readFileSync(file, 'utf8');
    return cached;
  };
}

export const agentInstructions = instructionFile('agent.md');
export const transcribeInstructions = instructionFile('transcribe.md');
export const receiptInstructions = instructionFile('receipt.md');
