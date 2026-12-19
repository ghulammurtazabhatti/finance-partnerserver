// Phone numbers never go to Gemini. They are swapped for [PHONE_1], [PHONE_2] before a
// message is sent, and put back into what the model answers.
import { latinDigits, PHONE_LIKE } from '../utils/phone';

export function phoneMasker() {
  const numbers: string[] = [];

  const mask = (text: string) =>
    // Urdu digits become 0-9 first, so those numbers are hidden too
    latinDigits(text).replace(PHONE_LIKE, (found) => {
      let index = numbers.indexOf(found);
      if (index < 0) index = numbers.push(found) - 1;
      return `[PHONE_${index + 1}]`;
    });

  const unmask = <T>(value: T): T => {
    if (typeof value === 'string') {
      return value.replace(/\[PHONE_(\d+)\]/g, (whole, n) => numbers[Number(n) - 1] ?? whole) as T;
    }
    if (Array.isArray(value)) return value.map(unmask) as T;
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unmask(v)])) as T;
    }
    return value;
  };

  return { mask, unmask };
}
