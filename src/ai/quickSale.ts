// Clear sale sentences ("2 kilo doodh becha", "aaj 15000 ki sale hui") are read by these rules,
// without the AI: they work when it is off and do not use up the hourly AI limit.
export type QuickSale =
  | { qty: number; productName: string; hasSaleWord: boolean; date: 'today' | 'yesterday' }
  | { total: number; date: 'today' | 'yesterday' };

const WORD_QTY: Record<string, number> = {
  aadha: 0.5, adha: 0.5, adhaa: 0.5, half: 0.5, 'آدھا': 0.5,
  pao: 0.25, pav: 0.25, 'پاؤ': 0.25,
  dedh: 1.5, derh: 1.5, 'ڈیڑھ': 1.5,
  dhai: 2.5, 'ڈھائی': 2.5,
  ek: 1, aik: 1, one: 1, 'ایک': 1,
  do: 2, two: 2, 'دو': 2,
};
const UNIT = '(kg|kgs|kilo|kilos|kilogram|کلو|litre|litres|liter|liters|ltr|لیٹر|gram|grams|gm|g|dozen|darjan|درجن|piece|pieces|pcs|pack|packs|packet|packets)';
const SALE_WORD = /^(becha|bechi|beche|bech|bika|biki|bikay|bikaya|sale|sell|sold|فروخت|بیچا|بیچی|بیچے|بکا|بکی)$/;
// Words that carry no meaning here
const FILLER = /^(aaj|aj|today|maine|mein|main|ne|hum|ham|ka|ki|ke|kay|of|a|i|hui|hua|huye|hue|gayi|gaya|diya|di|kiya|hai|tha|bhi|rs|rupay|rupees|rupaye|total|آج|میں|نے|کی|کا|کے|ہوئی|دیا)$/;
// A rate, buying goods, waste or "not sold": never a sale. The AI reads these.
const NOT_A_SALE = /^(rate|price|qeemat|keemat|bhav|liya|lia|liye|li|kharida|khareeda|kharidi|khareedi|mangwaya|bought|buy|udhar|udhaar|ko|extra|کو|wapis|wapas|return|kharab|zaya|waste|nahi|nahin|not|ریٹ|لیا|خریدا|نہیں)$/;
const YESTERDAY = /^(kal|yesterday|کل)$/;

function toNumber(text: string): number | null {
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  return WORD_QTY[text] ?? null;
}

export function parseQuickSale(message: string): QuickSale | null {
  if (/[?؟]/.test(message)) return null;
  const text = message
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/(\d+(\.\d+)?)\s*(hazar|hazaar|thousand|k|ہزار)(?![a-z])/g, (_, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d+(\.\d+)?)\s*(lakh|lac|لاکھ)(?![a-z])/g, (_, n) => String(Math.round(Number(n) * 100000)))
    .replace(/(\d)(?=[a-z؀-ۿ])/g, '$1 ') // "2kg"
    .replace(/[.!۔،,]+(?=\s|$)/g, ' ');

  let date: 'today' | 'yesterday' = 'today';
  let hasSaleWord = false;
  const words: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (NOT_A_SALE.test(word)) return null;
    if (YESTERDAY.test(word)) date = 'yesterday';
    else if (SALE_WORD.test(word)) hasSaleWord = true;
    else if (!FILLER.test(word)) words.push(word);
  }
  const rest = words.join(' ');

  // "2 kilo doodh" or "doodh 2 kilo". A number with its unit is enough.
  const match = new RegExp(`^(?:(\\D*?) )?(\\S+) ${UNIT}(?: (\\D*))?$`).exec(rest);
  if (match) {
    const [, before = '', amount, unit, after = ''] = match;
    const number = toNumber(amount);
    const productName = `${before} ${after}`.trim();
    if (!number || (productName && productName.split(' ').length > 2)) return null;
    const qty = /^(gram|grams|gm|g)$/.test(unit) ? number / 1000 : number;
    return { qty, productName, hasSaleWord, date };
  }

  // "aaj 15000 ki sale": only a total, so the word "sale" is needed
  if (hasSaleWord && /^\d+$/.test(rest) && Number(rest) >= 1) return { total: Number(rest), date };
  return null;
}
