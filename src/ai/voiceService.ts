// Voice message: speech to text, then the same agent as for typed text
import { ChatMessage, type ChatMode } from '../models/ChatMessage';
import { logger } from '../utils/logger';
import { chat, type ChatReply } from './agentService';
import { aiAvailable } from './geminiClient';
import { transcribe } from './transcribe';

export const NOT_HEARD = 'Sorry, I could not hear you. Please try again or type.';
export const NEEDS_AI = 'Voice needs the AI. Please type your message.';

export type VoiceReply = ChatReply & { transcript: string };

type Voice = { audio: Buffer; mimeType: string; transcribeOnly: boolean; mode: ChatMode };

export async function voiceMessage(userId: string, { audio, mimeType, transcribeOnly, mode }: Voice): Promise<VoiceReply> {
  if (!aiAvailable()) return { transcript: '', reply: NEEDS_AI };

  let transcript: string;
  try {
    transcript = await transcribe(audio, mimeType);
  } catch (error) {
    const { name, status } = error as { name?: string; status?: number };
    logger.warn({ name, status }, 'AI voice failed');
    return { transcript: '', reply: NEEDS_AI };
  }
  if (!transcript) return { transcript: '', reply: NOT_HEARD };
  // The app is waiting for a short answer: it handles the words like typed text
  if (transcribeOnly) return { transcript, reply: '' };

  const answer = await chat(userId, transcript, { voice: true, mode });
  // The agent failed after we understood the words: keep them; the app uses its simple rules
  if (answer.fallback) await ChatMessage.create({ userId, role: 'user', text: transcript, voice: true, mode });
  return { transcript, ...answer };
}
