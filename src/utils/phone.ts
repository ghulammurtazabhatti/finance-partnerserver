// Pakistani mobile numbers, always kept as +92XXXXXXXXXX
const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const latinDigits = (text: string) =>
  text
    .replace(/[۰-۹]/g, (d) => String(URDU_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));

// Accepts 0300-1234567, 3001234567, +92 300 1234567, 923001234567 and 00923001234567
export function normalizePhone(text: string): string | null {
  const digits = latinDigits(text).replace(/[\s\-().]/g, '');
  const match = /^(?:\+92|0092|92|0)?(3\d{9})$/.exec(digits);
  return match ? '+92' + match[1] : null;
}

// Anything in a text that could be a phone number. Wider than a valid mobile number on
// purpose: a number with a typing mistake is private too.
export const PHONE_LIKE = new RegExp(
  [
    // 0300 1234567, +92 (300) 123-4567, also with a digit too few or too many
    String.raw`(?<![\d+])(?:(?:\+|00)?92[ \-.]*\(?0?|\(?0)3(?:[ \-.()]{0,2}\d){7,9}\d*(?<![ .]\d)`,
    // 3001234567 without the 0
    String.raw`(?<!\d)3\d{2}[ \-]?\d{7}(?!\d)`,
    // any other long number (landlines, typing mistakes)
    String.raw`\+?\d(?:-?\d){9,}`,
  ].join('|'),
  'g',
);
