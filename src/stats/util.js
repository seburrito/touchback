export const round1 = (n) => Math.round(n * 10) / 10;
export const round2 = (n) => Math.round(n * 100) / 100;
export const sum = (arr, f = (x) => x) => arr.reduce((acc, x) => acc + f(x), 0);
export const mean = (arr) => (arr.length ? sum(arr) / arr.length : 0);
export function stdDev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(mean(arr.map((x) => (x - m) ** 2)));
}

export function maxBy(arr, f) {
  let best = null;
  let bestVal = -Infinity;
  for (const x of arr) {
    const v = f(x);
    if (v > bestVal) {
      best = x;
      bestVal = v;
    }
  }
  return best;
}
export const minBy = (arr, f) => maxBy(arr, (x) => -f(x));

// Competition ranking ("1, 2, 2, 4"): rank 1 is the highest value, or the
// lowest with { desc: false }.
export function rankIn(values, id, { desc = true } = {}) {
  const mine = values.get(id);
  let better = 0;
  for (const v of values.values()) if (desc ? v > mine : v < mine) better++;
  return better + 1;
}

// Which copy a stat gets: top, middle or bottom third of the league.
export function tierOf(rank, of) {
  const third = Math.ceil(of / 3);
  if (rank <= third) return 'top';
  if (rank > of - third) return 'bottom';
  return 'middle';
}

// A ranked stat with everything a screen needs for context.
export function ranked(values, id, opts = {}) {
  const rank = rankIn(values, id, opts);
  const of = values.size;
  const all = [...values.values()];
  const average = mean(all);
  return {
    value: values.get(id),
    rank,
    of,
    tier: tierOf(rank, of),
    leagueAverage: round2(average),
    vsAverage: round2(values.get(id) - average),
  };
}

export const isDefense = (pid) => !/^\d+$/.test(pid);
