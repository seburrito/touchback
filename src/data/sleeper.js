// Sleeper API client. Runs in the browser and in Node: pass in a fetchJson
// function that returns parsed JSON (or null for a 404).

export const SLEEPER_API = 'https://api.sleeper.app/v1';

export const sleeperAvatarUrl = (avatarId, thumb = false) =>
  avatarId ? `https://sleepercdn.com/avatars/${thumb ? 'thumbs/' : ''}${avatarId}` : null;

export const playerHeadshotUrl = (playerId) =>
  /^\d+$/.test(playerId)
    ? `https://sleepercdn.com/content/nfl/players/${playerId}.jpg`
    : `https://sleepercdn.com/images/team_logos/nfl/${String(playerId).toLowerCase()}.png`;

const defaultFetchJson = async (url) => {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Sleeper API: HTTP ${res.status} for ${url}`);
  return res.json();
};

// Runs async tasks with at most `limit` in flight.
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function createSleeper({ fetchJson = defaultFetchJson, concurrency = 6 } = {}) {
  const get = (path) => fetchJson(`${SLEEPER_API}${path}`);

  async function getUser(username) {
    return get(`/user/${encodeURIComponent(username.trim().toLowerCase())}`);
  }

  async function getNflState() {
    return get('/state/nfl');
  }

  // Every league of a user per season, newest first, back to `oldest`.
  // Only completed leagues can be wrapped; the others come back locked.
  async function getUserSeasons(userId, { oldest = 2017 } = {}) {
    const state = await getNflState();
    const newest = Number(state?.league_season ?? state?.season ?? new Date().getFullYear());
    const years = [];
    for (let y = newest; y >= oldest; y--) years.push(String(y));
    const perYear = await mapLimit(years, concurrency, async (season) => {
      const leagues = (await get(`/user/${userId}/leagues/nfl/${season}`)) ?? [];
      return leagues.map((l) => ({
        leagueId: l.league_id,
        name: l.name,
        season: l.season,
        status: l.status,
        totalRosters: l.total_rosters,
        avatar: l.avatar,
        previousLeagueId: l.previous_league_id ?? null,
        wrappable: l.status === 'complete',
      }));
    });
    return perYear.flat();
  }

  const getLeague = (leagueId) => get(`/league/${leagueId}`);

  // Everything one league season needs: about 45 calls. Pass `league` if
  // you already fetched it.
  async function loadLeague(leagueId, { onProgress, league: known } = {}) {
    const league = known ?? (await getLeague(leagueId));
    if (!league) throw new Error(`League ${leagueId} not found`);
    const lastWeek = Number(league.settings?.last_scored_leg) || 17;
    const weeks = Array.from({ length: lastWeek }, (_, i) => i + 1);

    const jobs = [
      ['users', `/league/${leagueId}/users`],
      ['rosters', `/league/${leagueId}/rosters`],
      ['winnersBracket', `/league/${leagueId}/winners_bracket`],
      ['losersBracket', `/league/${leagueId}/losers_bracket`],
      ['drafts', `/league/${leagueId}/drafts`],
      ...weeks.map((w) => [`matchups.${w}`, `/league/${leagueId}/matchups/${w}`]),
      // Transactions run one week past the last scored week (moves after
      // the final whistle).
      ...[...weeks, lastWeek + 1].map((w) => [`transactions.${w}`, `/league/${leagueId}/transactions/${w}`]),
    ];
    let done = 0;
    const results = await mapLimit(jobs, concurrency, async ([key, path]) => {
      const data = await get(path);
      onProgress?.(++done, jobs.length + 1);
      return [key, data];
    });

    const raw = { league, matchups: {}, transactions: {} };
    for (const [key, data] of results) {
      const [group, week] = key.split('.');
      if (week) raw[group][week] = data ?? [];
      else raw[group] = data ?? [];
    }

    const draft = (raw.drafts ?? []).find((d) => d.draft_id === league.draft_id) ?? raw.drafts?.[0];
    raw.draftPicks = draft ? ((await get(`/draft/${draft.draft_id}/picks`)) ?? []) : [];
    raw.draft = draft ?? null;
    onProgress?.(jobs.length + 1, jobs.length + 1);
    return raw;
  }

  return { getUser, getNflState, getUserSeasons, getLeague, loadLeague };
}
