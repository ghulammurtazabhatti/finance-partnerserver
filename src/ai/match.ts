// Finds the user's real item or goal from the name the AI sent ("doodh" -> "Milk")
const SAME_WORD: Record<string, string> = {
  doodh: 'milk',
  dudh: 'milk',
  'دودھ': 'milk',
  sabzi: 'vegetables',
  sabji: 'vegetables',
  'سبزی': 'vegetables',
  vegetable: 'vegetables',
  phal: 'fruit',
  chai: 'tea',
  dawai: 'medicine',
  dawa: 'medicine',
  dukan: 'shop',
  dukaan: 'shop',
  'دکان': 'shop',
  kiraya: 'rent',
  karaya: 'rent',
};
const GENERIC = new Set(['the', 'and', 'for', 'new', 'own', 'my', 'kids', 'money']);

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[\s/(),.]+/)
    .filter(Boolean)
    .map((w) => SAME_WORD[w] ?? w);

export type Match<T> = { found: T } | { none: true } | { many: T[] };

export function matchByName<T extends { name: string }>(query: string, list: T[]): Match<T> {
  const wanted = words(query);
  let hits = list.filter((item) => words(item.name).join(' ') === wanted.join(' '));
  if (!hits.length) {
    const useful = wanted.filter((w) => w.length > 1 && !GENERIC.has(w));
    hits = list.filter((item) => words(item.name).some((w) => useful.includes(w)));
  }
  if (hits.length === 1) return { found: hits[0] };
  return hits.length ? { many: hits } : { none: true };
}
