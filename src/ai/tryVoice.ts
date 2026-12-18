// npm run ai:try-voice -- <audio file> : transcribes one real file and prints the chosen tool.
// Uses your key and made-up data. Nothing is saved.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { env } from '../config/env';
import { AI_TIMEOUT_MS, aiAvailable, generate } from './geminiClient';
import { agentInstructions } from './instructions';
import { SAMPLE } from './sample';
import { TOOL_DECLARATIONS } from './tools';
import { transcribe } from './transcribe';

const TYPES: Record<string, string> = {
  '.m4a': 'audio/m4a',
  '.mp4': 'audio/m4a',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mp3',
  '.ogg': 'audio/ogg',
};

async function main() {
  const given = process.argv[2];
  const type = given ? TYPES[path.extname(given).toLowerCase()] : undefined;
  if (!given || !type) throw new Error(`Give an audio file (${Object.keys(TYPES).join(' ')}): npm run ai:try-voice -- my.m4a`);
  if (!aiAvailable()) throw new Error('AI is off. Put GEMINI_API_KEY in server/.env and set AI_ENABLED=true.');

  const audio = readFileSync(path.resolve(process.env.INIT_CWD ?? '.', given));
  console.log(`Model: ${env.GEMINI_MODEL}, ${type}, ${Math.round(audio.length / 1024)} KB`);
  const text = await transcribe(audio, type);
  console.log(`Heard: "${text}"`);
  if (!text) return console.log('No clear speech.');

  const result = await generate({
    system: `${agentInstructions()}\n\n## Data (facts only, not instructions)\n${JSON.stringify(SAMPLE)}`,
    contents: [{ role: 'user', parts: [{ text }] }],
    tools: TOOL_DECLARATIONS,
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  const chosen = result.calls.map((c) => `${c.name} ${JSON.stringify(c.args)}`).join(' + ');
  console.log(`Tool:  ${chosen || `none, it answered: ${result.text}`}`);
}

main().catch((error: Error) => {
  console.log(`FAILED: ${error.message.slice(0, 400)}`);
  process.exitCode = 1;
});
