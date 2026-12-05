// Loads one league season in Node: Sleeper data through the disk cache,
// NFL data from data/, then builds the season model.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSleeper } from '../../src/data/sleeper.js';
import { loadNflData } from '../../src/data/nfl.js';
import { buildSeason } from '../../src/stats/season.js';
import { createFetchJson, ROOT } from './fetch-json.mjs';

const readJson = async (path) => {
  try {
    return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
  } catch {
    return null;
  }
};

export async function loadSeason(leagueId, { refresh = false } = {}) {
  const sleeper = createSleeper({ fetchJson: createFetchJson({ refresh }) });
  const raw = await sleeper.loadLeague(leagueId);
  const nflData = await loadNflData(raw.league.season, readJson);
  return { raw, season: buildSeason(raw, nflData), sleeper };
}
