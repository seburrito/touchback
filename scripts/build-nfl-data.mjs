#!/usr/bin/env node
// Builds the static NFL files for one season, so visitors' phones never
// download Sleeper's 15 MB players list or the raw weekly stats:
//
//   data/players-{season}.json  names, positions, NFL teams and birth dates
//   data/stats-{season}.json    per week: which NFL teams played whom, and for
//                               every player his team, whether he played (gp)
//                               and the raw stats that fantasy scoring uses
//   data/seasons.json           the seasons that have these files; the start
//                               screen only offers leagues from those seasons
//
// Points are not stored: each league scores the raw stats with its own
// scoring settings (src/data/nfl.js).
//
// Usage: node scripts/build-nfl-data.mjs [--season 2025] [--refresh]

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFetchJson, ROOT } from './lib/fetch-json.mjs';
import { SCORING_KEYS } from '../src/data/scoring-keys.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const season = opt('season', '2025');
const refresh = args.includes('--refresh');
const fetchJson = createFetchJson({ refresh });

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const WEEKS = 18;
const scoringKeys = new Set(SCORING_KEYS);

function statsUrl(week) {
  const pos = POSITIONS.map((p) => `position[]=${p}`).join('&');
  return `https://api.sleeper.app/stats/nfl/${season}/${week}?season_type=regular&${pos}`;
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

async function main() {
  console.log(`Building NFL data for ${season}…`);
  const allPlayers = await fetchJson('https://api.sleeper.app/v1/players/nfl');

  const weeks = {};
  const seen = new Map(); // player_id -> { team, embedded player info }
  for (let week = 1; week <= WEEKS; week++) {
    const rows = (await fetchJson(statsUrl(week))) ?? [];
    const games = {};
    const players = {};
    for (const row of rows) {
      const pid = row.player_id;
      const team = row.team ?? null;
      if (team && row.opponent) games[team] = row.opponent;
      const stats = {};
      for (const [k, v] of Object.entries(row.stats ?? {})) {
        if (scoringKeys.has(k) && typeof v === 'number' && v !== 0) stats[k] = round(v);
      }
      const gp = row.stats?.gp > 0 ? 1 : 0;
      players[pid] = Object.keys(stats).length ? [team, gp, stats] : [team, gp];
      seen.set(pid, { team: team ?? seen.get(pid)?.team ?? null, info: row.player });
    }
    weeks[week] = { games, players };
    console.log(`  week ${week}: ${rows.length} rows, ${Object.keys(games).length} teams played`);
  }

  // Trimmed players list: everyone at a covered position, with the NFL team
  // from this season's stats feed where he shows up there. Players who never
  // played this season stay in: injured all year, unsigned, or retired
  // legends that some leagues roster for fun (Tom Brady, Tim Tebow…).
  const players = {};
  const add = (pid, teamThisSeason, info) => {
    const p = allPlayers[pid];
    const first = p?.first_name ?? info?.first_name ?? '';
    const last = p?.last_name ?? info?.last_name ?? '';
    const position = p?.position ?? info?.position ?? null;
    const fp = p?.fantasy_positions ?? info?.fantasy_positions ?? (position ? [position] : []);
    const entry = { n: `${first} ${last}`.trim() || pid, p: position, t: teamThisSeason ?? p?.team ?? null };
    if (p?.birth_date) entry.b = p.birth_date;
    if (fp.length !== 1 || fp[0] !== position) entry.fp = fp;
    players[pid] = entry;
  };
  for (const [pid, { team, info }] of seen) add(pid, team, info);
  for (const [pid, p] of Object.entries(allPlayers)) {
    if (POSITIONS.includes(p.position) && !players[pid]) add(pid, p.team, null);
  }

  const built = new Date().toISOString().slice(0, 10);
  const meta = { season, built, source: 'api.sleeper.app (unofficial stats endpoint)' };
  await writeFile(
    join(ROOT, 'data', `players-${season}.json`),
    JSON.stringify({ ...meta, players }),
  );
  await writeFile(
    join(ROOT, 'data', `stats-${season}.json`),
    JSON.stringify({ ...meta, positions: POSITIONS, scoringKeys: SCORING_KEYS, weeks }),
  );
  const index = join(ROOT, 'data', 'seasons.json');
  const known = await readFile(index, 'utf8').then((t) => JSON.parse(t).seasons, () => []);
  const seasons = [...new Set([...known, String(season)])].sort().reverse();
  await writeFile(index, `${JSON.stringify({ seasons }, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(players).length} players and ${WEEKS} weeks of stats.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
