import { logger } from '../utils/logger';
import { generateFromAudio } from './geminiClient';
import { transcribeInstructions } from './instructions';

// What the app may upload, and the name Gemini gets for it
export const AUDIO_TYPES: Record<string, string> = {
  'audio/m4a': 'audio/m4a',
  'audio/x-m4a': 'audio/m4a',
  'audio/mp4': 'audio/m4a',
  'audio/aac': 'audio/aac',
  'audio/webm': 'audio/webm', // web testing
};

const MAX_CHARS = 500; // the same limit as typed messages

// "" means: no clear speech
export async function transcribe(audio: Buffer, mimeType: string): Promise<string> {
  const result = await generateFromAudio(transcribeInstructions(), audio, AUDIO_TYPES[mimeType] ?? mimeType);
  // Numbers only: never the audio or the words
  logger.info({ promptTokens: result.promptTokens, outputTokens: result.outputTokens }, 'ai voice usage');
  return result.text
    .replace(/^["'“”\s]+|["'“”\s]+$/g, '')
    .slice(0, MAX_CHARS);
}
