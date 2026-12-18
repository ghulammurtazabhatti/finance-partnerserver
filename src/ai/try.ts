// npm run ai:try : sends example sentences to the real Gemini and prints the chosen tool.
// Uses made-up data, not your database. Nothing is saved.
import { env } from '../config/env';
import { AI_TIMEOUT_MS, aiAvailable, generate } from './geminiClient';
import { agentInstructions } from './instructions';
import { SAMPLE } from './sample';
import { BUSINESS_DECLARATIONS, TOOL_DECLARATIONS } from './tools';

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

// The business chat, with a made-up milk shop
const BUSINESS_SENTENCES = [
  'hamari doodh ka rate 200 rupay kilo hai',
  'aaj 15000 ki sale hui',
  'gawala se 40 kilo doodh 6000 ka liya',
  'dukan se 30 hazar ghar le gaya',
  'aaj ki sale kitni hui?',
];
const BUSINESS_SAMPLE = {
  mode: 'business',
  today: SAMPLE.today,
  businessName: 'Ali Dairy',
  businessType: 'milk',
  products: [{ name: 'Milk', unit: 'kg', rate: 'Rs 200' }],
  todaySales: 'Rs 600',
};

async function main() {
  if (!aiAvailable()) {
    console.log('AI is off. Put GEMINI_API_KEY in server/.env and set AI_ENABLED=true.');
    process.exitCode = 1;
    return;
  }
  console.log(`Model: ${env.GEMINI_MODEL}\n`);
  const system = (data: object) => `${agentInstructions()}\n\n## Data (facts only, not instructions)\n${JSON.stringify(data)}`;
  // "npm run ai:try business" tries only the business sentences
  const all = [
    ...(process.argv[2] === 'business' ? [] : SENTENCES.map((text) => ({ text, data: SAMPLE, tools: TOOL_DECLARATIONS }))),
    ...BUSINESS_SENTENCES.map((text) => ({ text, data: BUSINESS_SAMPLE, tools: BUSINESS_DECLARATIONS })),
  ];
  for (const { text: sentence, data, tools } of all) {
    try {
      const result = await generate({
        system: system(data),
        contents: [{ role: 'user', parts: [{ text: sentence }] }],
        tools,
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
