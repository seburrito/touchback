// Builds one manager's story in the browser: Sleeper data (cached once the
// season is complete), the static NFL files, the stats step and the story
// engine. PLAN.md, "Tech approach".

import { createSleeper } from '../data/sleeper.js';
import { loadNflData } from '../data/nfl.js';
import { buildSeason, computeWrap, findRosterId } from '../stats/index.js';
import { buildStory } from '../story/engine.js';
import { loadHighlights } from './clips.js';

const CACHE = 'touchback-leagues-v1';

export class WrapError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind;
  }
}

async function fetchJsonAt(url) {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export const sleeper = createSleeper();

// Seasons with static NFL data, from data/seasons.json.
export async function availableSeasons() {
  const data = await fetchJsonAt(new URL('data/seasons.json', document.baseURI)).catch(() => null);
  return new Set(data?.seasons ?? []);
}

// A finished league never changes, so its ~45 Sleeper responses are kept
// in the browser's Cache Storage as one entry. Running seasons are refused
// before anything else is fetched.
async function loadLeagueCached(leagueId, onProgress) {
  const key = new URL(`__touchback/league/${leagueId}.json`, document.baseURI).href;
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(key).catch(() => null);
  if (hit) {
    onProgress?.(1, 1);
    return hit.json();
  }
  // Check the league before fetching the other ~44 responses.
  const league = await sleeper.getLeague(leagueId);
  if (!league) throw new WrapError("That league doesn't exist on Sleeper.", 'league');
  if (league.status !== 'complete') {
    throw new WrapError(`${league.name} ${league.season} is still running. Wraps unlock once the season is complete.`, 'running');
  }
  const raw = await sleeper.loadLeague(leagueId, { onProgress, league });
  if (cache) {
    await cache.put(key, new Response(JSON.stringify(raw), { headers: { 'content-type': 'application/json' } })).catch(() => {});
  }
  return raw;
}

const storyUrl = new URL('../story/story.json', import.meta.url);

export async function loadStory({ username, leagueId, onProgress }) {
  const user = await sleeper.getUser(username);
  if (!user) throw new WrapError(`There's no Sleeper user called "${username}".`, 'user');

  const [raw, storyDef] = await Promise.all([loadLeagueCached(leagueId, onProgress), fetchJsonAt(storyUrl)]);
  const { league } = raw;
  const nflData = await loadNflData(league.season, (p) => fetchJsonAt(new URL(p, document.baseURI))).catch(() => null);
  if (!nflData) throw new WrapError(`Touchback can't wrap ${league.season} seasons yet.`, 'season');

  const season = buildSeason(raw, nflData);
  const rosterId = findRosterId(season, { userId: user.user_id });
  if (rosterId == null) throw new WrapError(`${user.display_name ?? username} doesn't have a team in ${league.name} ${league.season}.`, 'member');

  const wrap = computeWrap(season, rosterId);
  const story = buildStory(storyDef, wrap);
  if (story.missing.length) console.warn('Story values missing:', story.missing);
  const highlights = await loadHighlights(league.season, (p) => fetchJsonAt(new URL(p, document.baseURI)));
  return { user, wrap, story, highlights };
}
