// Pure goal maths (whole rupees). No database.
export type Progress = {
  saved: number;
  remaining: number;
  percent: number; // 0 to 100, rounded down
  monthsLeft: number | null; // null when there is no expected saving
};

export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.floor((part * 100) / whole)) : 0;
}

export function goalProgress(target: number, saved: number, expectedSaving: number): Progress {
  const remaining = Math.max(0, target - saved);
  let monthsLeft: number | null = 0;
  if (remaining > 0) monthsLeft = expectedSaving > 0 ? Math.ceil(remaining / expectedSaving) : null;
  return { saved, remaining, percent: percentOf(saved, target), monthsLeft };
}
