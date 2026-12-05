// Run with: npm test
// The PLAN.md test loads the real league from Sleeper (cached in .cache/
// after the first run) and is skipped when Sleeper can't be reached.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmt, fmtPts, ordinal } from '../src/format.js';
import { optimalLineup } from '../src/stats/season.js';
import { computeWrap, findRosterId } from '../src/stats/index.js';
import { loadSeason } from '../scripts/lib/load-season.mjs';
import { PLAN_CHECKS, PLAN_LEAGUE_ID, PLAN_USERNAME } from '../scripts/lib/plan-example.mjs';

test('ordinals and number formats', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal), [
    '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th',
  ]);
  assert.equal(fmtPts(1585.16), '1,585.2');
  assert.equal(fmt(21737.32), '21,737');
});

test('optimal lineup fills strict slots first, then the flex', () => {
  const c = (pid, positions, pts) => ({ pid, positions, pts });
  const { total, lineup } = optimalLineup(
    [c('rb1', ['RB'], 20), c('rb2', ['RB'], 15), c('rb3', ['RB'], 14), c('wr1', ['WR'], 9), c('te1', ['TE'], 3)],
    ['RB', 'FLEX', 'WR', 'TE'],
  );
  assert.equal(total, 20 + 15 + 9 + 3);
  assert.deepEqual(lineup.map((x) => x.pid), ['rb1', 'rb2', 'wr1', 'te1']);
});

test('optimal lineup leaves a slot empty when nobody fits', () => {
  const { total, lineup } = optimalLineup([{ pid: 'qb', positions: ['QB'], pts: 18 }], ['QB', 'K']);
  assert.equal(total, 18);
  assert.equal(lineup[1], null);
});

let loaded = null;
try {
  loaded = await loadSeason(PLAN_LEAGUE_ID);
} catch (err) {
  loaded = { error: err };
}

test('reproduces the PLAN.md example for Braune Bestrafer', { skip: loaded.error && `Sleeper not reachable: ${loaded.error.message}` }, async () => {
  const { season, sleeper } = loaded;
  const user = await sleeper.getUser(PLAN_USERNAME);
  const rid = findRosterId(season, { userId: user.user_id });
  const { chapters } = computeWrap(season, rid);
  for (const check of PLAN_CHECKS) {
    assert.equal(check.actual(chapters), check.expected, check.label);
  }
});

test('brackets give every team one final place and agree with Sleeper', { skip: Boolean(loaded.error) }, () => {
  const { season } = loaded;
  const places = [...season.places.values()].sort((a, b) => a - b);
  assert.deepEqual(places, Array.from({ length: season.league.numTeams }, (_, i) => i + 1));
  const champion = [...season.places].find(([, p]) => p === 1)[0];
  assert.equal(champion, season.league.championRosterId);
  assert.equal(season.league.toiletBowl, true);
});

test('lineups and max points match Sleeper for every team', { skip: Boolean(loaded.error) }, () => {
  const { season } = loaded;
  for (const rid of season.rosterIds) {
    const team = season.teams.get(rid);
    let pf = 0;
    let max = 0;
    for (let w = 1; w <= season.league.regularWeeks; w++) {
      pf += season.teamWeeks.get(rid)[w].points;
      max += season.teamWeeks.get(rid)[w].optimal.total;
    }
    assert.equal(Math.round(pf * 100) / 100, team.pointsFor, `points for, roster ${rid}`);
    assert.equal(Math.round(max * 100) / 100, team.maxPoints, `max points, roster ${rid}`);
  }
});

test('NFL stats file scores players exactly like Sleeper did', { skip: Boolean(loaded.error) }, () => {
  const { season, raw } = loaded;
  let compared = 0;
  for (let w = 1; w <= season.league.lastWeek; w++) {
    for (const m of raw.matchups[w]) {
      for (const [pid, pts] of Object.entries(m.players_points ?? {})) {
        if (!season.nfl.line(pid, w)?.stats) continue;
        assert.ok(Math.abs(season.nfl.points(pid, w) - pts) < 0.011, `${pid} week ${w}: ${season.nfl.points(pid, w)} vs ${pts}`);
        compared++;
      }
    }
  }
  assert.ok(compared > 1000);
});

test('stadiums: the champion gets the box, everyone gets a setting with a reason', { skip: Boolean(loaded.error) }, () => {
  const { season } = loaded;
  const champion = [...season.places].find(([, p]) => p === 1)[0];
  for (const rid of season.rosterIds) {
    const s = computeWrap(season, rid).chapters.stadium;
    if (rid === champion) assert.equal(s.id, 'owner');
    else assert.notEqual(s.id, 'owner');
    if (s.id === 'frozen') assert.ok(s.closeWins >= 2);
    if (s.id === 'rain') assert.ok(s.streak.games >= 3 && s.streak.to - s.streak.from + 1 >= s.streak.games);
    if (s.id === 'monday' && !s.fallback) assert.ok(s.surge.value >= 2);
    if (s.id === 'goat') assert.ok(s.rank <= 3);
  }
  // seborrito lost six straight, weeks 11 to 16.
  const me = computeWrap(season, findRosterId(season, { username: PLAN_USERNAME })).chapters.stadium;
  assert.equal(me.id, 'rain');
  assert.deepEqual(me.streak, { games: 6, from: 11, to: 16 });
});
