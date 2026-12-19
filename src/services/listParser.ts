// Reads a pasted product list without the AI: "cheeni 160 kilo, chawal 320 kilo, anday 380 darjan"
import type { Unit } from '../models/Product';

export const MAX_LIST = 50;

export type ParsedProduct = { name: string; price?: number; unit?: Unit };

const UNIT_WORDS: Record<string, Unit> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', 'کلو': 'kg',
  litre: 'litre', liter: 'litre', ltr: 'litre', 'لیٹر': 'litre',
  piece: 'piece', pieces: 'piece', pcs: 'piece', 'عدد': 'piece',
  dozen: 'dozen', darjan: 'dozen', 'درجن': 'dozen',
  pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack', 'پیکٹ': 'pack',
};
// Words that are neither the name nor the price
const FILLER = /^(rs|rupay|rupees|rupaye|rupee|روپے|ka|ki|ke|rate|price|per|wala|@|=|-|–|:)$/i;
const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const latinDigits = (text: string) =>
  text
    .replace(/[۰-۹]/g, (d) => String(URDU_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));

function parseLine(line: string): ParsedProduct | null {
  const words = line
    .replace(/^\s*(\d{1,2}[.)]\s+|[-*•]\s*)/, '') // "1. " or "- "
    .replace(/(\d)\/-/g, '$1')
    .replace(/[=:@]/g, ' ')
    .replace(/(\d)(?=[a-z؀-ۿ])/gi, '$1 ') // "160kilo"
    .split(/\s+/)
    .filter(Boolean);
  const name: string[] = [];
  const numbers: number[] = [];
  let unit: Unit | undefined;
  for (const word of words) {
    const found = UNIT_WORDS[word.toLowerCase()];
    if (found) unit = found;
    else if (/^rs\.?\d+$/i.test(word)) numbers.push(Number(word.replace(/\D/g, '')));
    else if (/^\d+$/.test(word)) numbers.push(Number(word));
    else if (!FILLER.test(word)) name.push(word);
  }
  if (!name.length || name.join(' ').length > 60) return null;
  // Two numbers: it is not clear which is the price, so it is asked
  const price = numbers.length === 1 && numbers[0] >= 1 && numbers[0] <= 1_000_000_000 ? numbers[0] : undefined;
  return { name: name.join(' '), price, unit };
}

export function parseProductList(text: string): ParsedProduct[] {
  // "1,200" is one number; other commas separate items
  let clean = latinDigits(text).replace(/(\d),(?=\d{3}(\D|$))/g, '$1');
  // "ye items add karo: ..." - the words before the colon are the request, not an item
  const intro = /^[^\n,:]*\b(add|items?|products?|list|rates?)\b[^\n,:]*:/i.exec(clean);
  if (intro) clean = clean.slice(intro[0].length);
  return clean
    .split(/[\n;،]|,/)
    .map((line) => parseLine(line.replace(/\.\s*$/, '')))
    .filter((p): p is ParsedProduct => p !== null);
}

// A message that is surely a list: most parts have a name and one price
export function looksLikeList(text: string): boolean {
  const parsed = parseProductList(text);
  const priced = parsed.filter((p) => p.price).length;
  return priced >= 2 && priced >= parsed.length / 2;
}
