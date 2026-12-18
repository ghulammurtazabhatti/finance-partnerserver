// Shares an amount equally. A goal that becomes full passes the rest on.
export function splitEqually(amount: number, goals: { id: string; remaining: number }[]): Map<string, number> {
  const parts = new Map(goals.map((g) => [g.id, 0]));
  let left = amount;
  let open = goals.filter((g) => g.remaining > 0);
  while (left > 0 && open.length) {
    const share = Math.floor(left / open.length) || 1;
    for (const goal of open) {
      const had = parts.get(goal.id)!;
      const give = Math.min(share, goal.remaining - had, left);
      parts.set(goal.id, had + give);
      left -= give;
    }
    open = open.filter((g) => parts.get(g.id)! < g.remaining);
  }
  return parts;
}
