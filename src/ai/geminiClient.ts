// The only file that talks to Google Gemini. The key never leaves the server.
import { type Content, type FunctionCall, type FunctionDeclaration, GoogleGenAI } from '@google/genai';

import { env } from '../config/env';

export const AI_TIMEOUT_MS = 15_000;

export const aiAvailable = () => env.AI_ENABLED && env.GEMINI_API_KEY !== '';

export type GenerateInput = {
  system: string;
  contents: Content[];
  tools: FunctionDeclaration[];
  signal: AbortSignal; // one time limit for the whole chat message
};

export type GenerateResult = {
  text: string;
  calls: FunctionCall[];
  content: Content | undefined; // the model's turn, sent back after a "show" tool
  promptTokens: number;
  outputTokens: number;
};

let client: GoogleGenAI | null = null;

export async function generate({ system, contents, tools, signal }: GenerateInput): Promise<GenerateResult> {
  client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const response = await client.models.generateContent({
    model: env.GEMINI_MODEL,
    contents,
    config: {
      systemInstruction: system,
      tools: [{ functionDeclarations: tools }],
      abortSignal: signal,
      httpOptions: { timeout: AI_TIMEOUT_MS },
    },
  });
  const content = response.candidates?.[0]?.content;
  return {
    // Read the text from the parts: the .text helper warns when there are tool calls
    text: (content?.parts ?? []).map((p) => (p.thought ? '' : (p.text ?? ''))).join('').trim(),
    calls: response.functionCalls ?? [],
    content,
    promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
  };
}
