// Your stadium (chapter 18): a place that fits the shape of your season
// (PLAN.md, "Stadium settings"). The champion gets the owner's box. Everyone
// else gets the setting where they stand out most from the rest of the
// league, in standard deviations, among the ones they qualify for and are
// at least average at:
//
//   frozen  Frozen Lambeau in December    wins by fewer than 5 points, at least 2
//   monday  Monday night under the lights  second-half wins minus first-half wins, at least +2
//   rain    An empty stadium in the rain   longest losing streak, at least 3 games
//   goat    A party at the Goat House      week-to-week swings, top 3 in the league
//
// Nobody qualifies: Monday night, for your best week.

import { mean, round2, stdDev } from './util.js';

export const STADIUMS = {
  owner: "The owner's box",
  frozen: 'Frozen Lambeau in December',
  monday: 'Monday night under the lights',
  rain: 'An empty stadium in the rain',
  goat: 'A party at the Goat House',
};

const record = (games) => ({
  wins: games.filter((g) => g.result === 'W').length,
  losses: games.filter((g) => g.result === 'L').length,
  ties: games.filter((g) => g.result === 'T').length,
});

// The numbers behind every setting, for one team.
function measuresOf(a, regularWeeks) {
  const games = [...a.realGames].sort((x, y) => x.week - y.week);
  const regular = games.filter((g) => g.week <= regularWeeks);
  const half = Math.ceil(regularWeeks / 2);
  const early = record(regular.filter((g) => g.week <= half));
  const late = record(regular.filter((g) => g.week > half));

  // Longest run of losses, bracket games included.
  let streak = { games: 0, from: null, to: null };
  let run = 0;
  games.forEach((g, i) => {
    run = g.result === 'L' ? run + 1 : 0;
    if (run > streak.games) streak = { games: run, from: games[i - run + 1].week, to: g.week };
  });

  const regularPts = a.weekly.filter((w) => w.week <= regularWeeks).map((w) => w.pts);
  const best = a.weekly.reduce((b, w) => (w.pts > (b?.pts ?? -Infinity) ? w : b), null);
  return {
    closeWins: a.closeWins,
    surge: { value: late.wins - early.wins, early, late, fromWeek: half + 1 },
    streak,
    swings: { value: a.weeklyStdDev, low: Math.min(...regularPts), high: Math.max(...regularPts) },
    best: best && { week: best.week, pts: best.pts },
  };
}

const RULES = [
  { id: 'frozen', value: (m) => m.closeWins, qualifies: (m) => m.closeWins >= 2 },
  { id: 'monday', value: (m) => m.surge.value, qualifies: (m) => m.surge.value >= 2 },
  { id: 'rain', value: (m) => m.streak.games, qualifies: (m) => m.streak.games >= 3 },
  { id: 'goat', value: (m) => m.swings.value, qualifies: (m, rank) => rank <= 3 },
];

// rosterId → { id, title, reason, z, ...numbers } for every team.
export function assignStadiums(season, analyses) {
  const ids = [...analyses.keys()];
  const measures = new Map(ids.map((id) => [id, measuresOf(analyses.get(id), season.league.regularWeeks)]));
  const champion = [...season.places.entries()].find(([, place]) => place === 1)?.[0];

  const scored = new Map(ids.map((id) => [id, []]));
  for (const rule of RULES) {
    const values = ids.map((id) => rule.value(measures.get(id)));
    const avg = mean(values);
    const sd = stdDev(values);
    ids.forEach((id, i) => {
      const rank = 1 + values.filter((v) => v > values[i]).length;
      const z = sd ? round2((values[i] - avg) / sd) : 0;
      if (z < 0 || !rule.qualifies(measures.get(id), rank)) return;
      scored.get(id).push({ id: rule.id, z, rank, of: ids.length });
    });
  }

  const out = new Map();
  for (const id of ids) {
    const m = measures.get(id);
    // The order of RULES breaks ties.
    const pick = id === champion ? { id: 'owner', z: null } : (scored.get(id).sort((x, y) => y.z - x.z)[0] ?? { id: 'monday', z: null, fallback: true });
    out.set(id, {
      ...pick,
      title: STADIUMS[pick.id],
      fallback: Boolean(pick.fallback),
      record: season.teams.get(id).record,
      ...m,
    });
  }
  return out;
}
