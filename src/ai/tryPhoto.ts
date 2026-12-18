// npm run ai:try-photo -- <path-to-image> : reads one real photo with your key.
// Prints what Gemini read and the chosen action. Nothing is saved.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { env } from '../config/env';
import { aiAvailable } from './geminiClient';
import { chooseAction } from './photoService';
import { readReceipt } from './readReceipt';

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

async function main() {
  const file = process.argv[2];
  if (!file) return fail('Use: npm run ai:try-photo -- "C:/path/to/photo.jpg"');
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) return fail('Use a .jpg, .png or .webp picture.');
  if (!aiAvailable()) return fail('AI is off. Put GEMINI_API_KEY in server/.env and set AI_ENABLED=true.');

  console.log(`Model: ${env.GEMINI_MODEL}`);
  const receipt = await readReceipt(readFileSync(file), type);
  console.log(JSON.stringify(receipt, null, 2));
  const choice = chooseAction(receipt);
  console.log(choice.action === 'none' ? `Action: none. "${choice.say}"` : `Action: ${choice.action}`);
}

function fail(message: string) {
  console.log(message);
  process.exitCode = 1;
}

main().catch((error: Error) => fail(`FAILED: ${error.name}: ${error.message.slice(0, 300)}`));
