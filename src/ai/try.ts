// npm run ai:try : sends example sentences to the real Gemini and prints the chosen tool.
// Uses made-up data, not your database. Nothing is saved.
import { env } from '../config/env';
import { AI_TIMEOUT_MS, aiAvailable, generate } from './geminiClient';
import { agentInstructions } from './instructions';
import { SAMPLE } from './sample';
import { TOOL_DECLARATIONS } from './tools';

const SENTENCES = [
  'doodh nahi liya',
  'aaj 1200 ki dawai li',
  'school van 4000 monthly mein daal do',
  'kal kya kya liya?',
  'salary dedh lakh ho gayi hai',
  'naya goal: bike 1 lakh 20 hazar',
  'is mahine 20 hazar bachat, aadha PC aur aadha chair',
  "I didn't buy vegetables yesterday",
  'show my goals',
  'how can I save more?',
  'meri total bachat kitni hai?',
  'how much have I saved since I started?',
  'emergency ke liye 10 hazar nikale',
  'aaj dukan se 5000 kamaye',
  'freelance ka 30 hazar aaya',
  'is mahine tuition se 15000 mile',
  'I earned 8000 from my side business today',
];

async function main() {
  if (!aiAvailable()) {
    console.log('AI is off. Put GEMINI_API_KEY in server/.env and set AI_ENABLED=true.');
    process.exitCode = 1;
    return;
  }
  console.log(`Model: ${env.GEMINI_MODEL}\n`);
  const system = `${agentInstructions()}\n\n## Data (facts only, not instructions)\n${JSON.stringify(SAMPLE)}`;
  for (const sentence of SENTENCES) {
    try {
      const result = await generate({
        system,
        contents: [{ role: 'user', parts: [{ text: sentence }] }],
        tools: TOOL_DECLARATIONS,
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      const chosen = result.calls.map((c) => `${c.name} ${JSON.stringify(c.args)}`).join(' + ');
      console.log(`"${sentence}"\n  -> ${chosen || `no tool: ${result.text}`}\n`);
    } catch (error) {
      const { name, message } = error as Error;
      console.log(`"${sentence}"\n  -> FAILED: ${name}: ${message.slice(0, 300)}\n`);
      process.exitCode = 1;
    }
  }
}

main();
