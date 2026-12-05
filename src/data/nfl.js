// Access to the static NFL files (data/players-{season}.json and
// data/stats-{season}.json), built by scripts/build-nfl-data.mjs.

export async function loadNflData(season, fetchJson, base = 'data') {
  const [players, stats] = await Promise.all([
    fetchJson(`${base}/players-${season}.json`),
    fetchJson(`${base}/stats-${season}.json`),
  ]);
  if (!players || !stats) throw new Error(`No NFL data for ${season}. Run: npm run build:nfl -- --season ${season}`);
  return { players: players.players, stats };
}

export function scoreStats(stats, scoring) {
  if (!stats) return 0;
  let pts = 0;
  for (const key in stats) {
    const mult = scoring[key];
    if (mult) pts += mult * stats[key];
  }
  return Math.round(pts * 100) / 100;
}

// Wraps the raw files with lookups. `scoring` is the league's
// scoring_settings, so points come out in that league's format.
export function createNfl({ players, stats }, scoring) {
  const weeks = stats.weeks;
  const covered = new Set(stats.scoringKeys ?? []);
  const unscoredKeys = Object.entries(scoring)
    .filter(([k, v]) => v && covered.size && !covered.has(k))
    .map(([k]) => k);

  function player(pid) {
    const p = players[pid];
    if (!p) return { id: pid, name: `Player ${pid}`, position: null, fantasyPositions: [], team: null, birthDate: null };
    return {
      id: pid,
      name: p.n,
      position: p.p,
      fantasyPositions: p.fp ?? (p.p ? [p.p] : []),
      team: p.t ?? null,
      birthDate: p.b ?? null,
    };
  }

  function line(pid, week) {
    const row = weeks[week]?.players?.[pid];
    if (!row) return null;
    return { team: row[0], gp: row[1] === 1, stats: row[2] ?? null };
  }

  // The player's NFL team in a given week: from that week's stats row, else
  // the nearest week before, then after, then the players file.
  function teamOf(pid, week) {
    const here = line(pid, week)?.team;
    if (here) return here;
    for (let d = 1; d <= 18; d++) {
      const before = line(pid, week - d)?.team;
      if (before) return before;
      const after = line(pid, week + d)?.team;
      if (after) return after;
    }
    return players[pid]?.t ?? null;
  }

  const teamPlayed = (team, week) => Boolean(team && weeks[week]?.games?.[team]);
  const opponentOf = (team, week) => weeks[week]?.games?.[team] ?? null;

  // Did the player play in an NFL game that week? Team defenses play
  // whenever their team does.
  function played(pid, week) {
    if (!/^\d+$/.test(pid)) return teamPlayed(pid, week);
    return line(pid, week)?.gp ?? false;
  }

  const points = (pid, week) => scoreStats(line(pid, week)?.stats, scoring);

  // Every player id with a stats row in any of the given weeks.
  function playerIdsIn(weekList) {
    const ids = new Set();
    for (const w of weekList) for (const pid in weeks[w]?.players ?? {}) ids.add(pid);
    return ids;
  }

  return { player, line, teamOf, teamPlayed, opponentOf, played, points, playerIdsIn, unscoredKeys };
}
