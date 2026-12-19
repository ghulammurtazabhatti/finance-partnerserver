// Pakistani mobile numbers, always kept as +92XXXXXXXXXX
import { latinDigits } from '../services/listParser';

// Accepts 0300-1234567, 3001234567, +92 300 1234567, 923001234567 and 00923001234567
export function normalizePhone(text: string): string | null {
  const digits = latinDigits(text).replace(/[\s\-().]/g, '');
  const match = /^(?:\+92|0092|92|0)?(3\d{9})$/.exec(digits);
  return match ? '+92' + match[1] : null;
}
