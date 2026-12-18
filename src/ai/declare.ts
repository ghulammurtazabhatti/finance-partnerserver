// How a tool is described to the AI
import type { FunctionDeclaration } from '@google/genai';

export const date = { type: 'string', description: '"today", "yesterday" or YYYY-MM-DD. Never a future date.' };
export const name = { type: 'string', description: 'The name as the user said it' };
export const rupees = { type: 'integer', description: 'Whole rupees' };

export function declare(toolName: string, description: string, properties: object = {}, required = Object.keys(properties)): FunctionDeclaration {
  return {
    name: toolName,
    description,
    parametersJsonSchema: { type: 'object', properties, required, additionalProperties: false },
  };
}
