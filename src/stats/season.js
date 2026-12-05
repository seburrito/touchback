// Turns the raw Sleeper responses for one league season into a tidy model:
// teams, weekly lineups, head-to-head games, playoff and toilet-bowl
// brackets with final places, transactions, the draft and who got which
// player how. Every chapter's numbers are computed from this model.

import { createNfl } from '../data/nfl.js';
import { ordinal } from '../format.js';

const NON_STARTER_SLOTS = new Set(['BN', 'IR', 'TAXI']);

const SLOT_ELIGIBILITY = {
  QB: ['QB'],
  RB: ['RB'],
  WR: ['WR'],
  TE: ['TE'],
  K: ['K'],
  DEF: ['DEF'],
  FLEX: ['RB', 'WR', 'TE'],
  WRRB_FLEX: ['RB', 'WR'],
  REC_FLEX: ['WR', 'TE'],
  SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
  DL: ['DL'],
  LB: ['LB'],
  DB: ['DB'],
  IDP_FLEX: ['DL', 'LB', 'DB'],
};

export const slotAccepts = (slot, positions) =>
  (SLOT_ELIGIBILITY[slot] ?? [slot]).some((p) => positions.includes(p));

export const round2 = (n) => Math.round(n * 100) / 100;
const sum = (arr, f = (x) => x) => arr.reduce((acc, x) => acc + f(x), 0);
const pts = (settings, key) => (settings?.[key] ?? 0) + (settings?.[`${key}_decimal`] ?? 0) / 100;

// Best possible lineup from the players on a roster that week. Slots are
// filled from the most restrictive to the most flexible, which is optimal
// for Sleeper's nested slot types.
export function optimalLineup(candidates, slots) {
  const order = slots
    .map((slot, index) => ({ slot, index, size: (SLOT_ELIGIBILITY[slot] ?? [slot]).length }))
    .sort((a, b) => a.size - b.size || a.index - b.index);
  const used = new Set();
  const lineup = new Array(slots.length).fill(null);
  for (const { slot, index } of order) {
    let best = null;
    for (const c of candidates) {
      if (used.has(c.pid) || !slotAccepts(slot, c.positions)) continue;
      if (!best || c.pts > best.pts) best = c;
    }
    if (best) {
      used.add(best.pid);
      lineup[index] = { slot, pid: best.pid, pts: best.pts };
    }
  }
  return { total: round2(sum(lineup, (x) => x?.pts ?? 0)), lineup, pids: used };
}

function normalizeTransactions(raw) {
  const list = [];
  for (const [weekKey, txs] of Object.entries(raw.transactions ?? {})) {
    for (const t of txs ?? []) {
      list.push({
        id: t.transaction_id,
        type: t.type, // waiver | free_agent | trade | commissioner
        status: t.status, // complete | failed
        week: Number(t.leg ?? weekKey),
        at: t.status_updated ?? t.created,
        rosterIds: t.roster_ids ?? [],
        adds: Object.entries(t.adds ?? {}).map(([pid, rosterId]) => ({ pid, rosterId })),
        drops: Object.entries(t.drops ?? {}).map(([pid, rosterId]) => ({ pid, rosterId })),
        bid: t.settings?.waiver_bid ?? null,
        draftPicks: t.draft_picks ?? [],
        faabMoves: t.waiver_budget ?? [],
        notes: t.metadata?.notes ?? null,
      });
    }
  }
  return list.sort((a, b) => a.week - b.week || a.at - b.at);
}

// Weeks that make up each playoff round.
function roundWeeks(settings, round, rounds) {
  const start = Number(settings.playoff_week_start) || 15;
  const type = Number(settings.playoff_round_type) || 0;
  if (type === 2) return [start + (round - 1) * 2, start + (round - 1) * 2 + 1];
  if (type === 1 && round === rounds) return [start + round - 1, start + round];
  return [start + round - 1];
}

// A readable name for a bracket game: "Semifinal", "Championship",
// "Game for 3rd place", "Toilet bowl final" and so on.
function roundName(g, numTeams, toiletBowl) {
  const best = g.placesAtStake?.[0];
  if (g.side === 'winners') {
    if (best === 1) return 'Championship';
    if (best) return `Game for ${ordinal(best)} place`;
    const left = g.rounds - g.round;
    return left === 1 ? 'Semifinal' : left === 2 ? 'Quarterfinal' : `Playoffs, round ${g.round}`;
  }
  if (toiletBowl && best === numTeams - 1) return 'Toilet bowl final';
  if (best) return `Game for ${ordinal(best)} place`;
  return `${toiletBowl ? 'Toilet bowl' : 'Consolation bracket'}, round ${g.round}`;
}

export function buildSeason(raw, nflData) {
  const { league } = raw;
  const settings = league.settings ?? {};
  const scoring = league.scoring_settings ?? {};
  const nfl = createNfl(nflData, scoring);

  const lastWeek = Number(settings.last_scored_leg) || 17;
  const playoffWeekStart = Number(settings.playoff_week_start) || 15;
  const regularWeeks = Math.min(playoffWeekStart - 1, lastWeek);
  const slots = (league.roster_positions ?? []).filter((s) => !NON_STARTER_SLOTS.has(s));
  const numTeams = league.total_rosters ?? raw.rosters.length;

  // ---- Teams -------------------------------------------------------------
  const usersById = new Map((raw.users ?? []).map((u) => [u.user_id, u]));
  const teams = new Map();
  for (const r of raw.rosters) {
    const u = usersById.get(r.owner_id) ?? {};
    const s = r.settings ?? {};
    teams.set(r.roster_id, {
      rosterId: r.roster_id,
      userId: r.owner_id ?? null,
      username: u.display_name ?? `Team ${r.roster_id}`,
      teamName: u.metadata?.team_name || u.display_name || `Team ${r.roster_id}`,
      avatar: u.avatar ?? null,
      teamAvatarUrl: u.metadata?.avatar ?? null,
      record: { wins: s.wins ?? 0, losses: s.losses ?? 0, ties: s.ties ?? 0 },
      pointsFor: round2(pts(s, 'fpts')),
      pointsAgainst: round2(pts(s, 'fpts_against')),
      maxPoints: round2(pts(s, 'ppts')),
      faabUsed: s.waiver_budget_used ?? 0,
      recordString: r.metadata?.record ?? '',
      finalRoster: r.players ?? [],
    });
  }
  const rosterIds = [...teams.keys()].sort((a, b) => a - b);

  // ---- Weekly lineups ----------------------------------------------------
  // teamWeeks.get(rosterId)[week] = { points, matchupId, starters, bench, roster, optimal }
  const leaguePointsByWeek = {}; // week -> pid -> points (exact, from matchups)
  const teamWeeks = new Map(rosterIds.map((id) => [id, {}]));
  for (let week = 1; week <= lastWeek; week++) {
    leaguePointsByWeek[week] = {};
    for (const m of raw.matchups[week] ?? []) {
      const pp = m.players_points ?? {};
      Object.assign(leaguePointsByWeek[week], pp);
      const startersRaw = m.starters ?? [];
      const starters = slots.map((slot, i) => {
        const pid = startersRaw[i];
        if (!pid || pid === '0') return { slot, pid: null, pts: 0 };
        return { slot, pid, pts: pp[pid] ?? m.starters_points?.[i] ?? 0 };
      });
      const starterSet = new Set(starters.map((s) => s.pid).filter(Boolean));
      const roster = m.players ?? [];
      const bench = roster.filter((pid) => !starterSet.has(pid)).map((pid) => ({ pid, pts: pp[pid] ?? 0 }));
      const candidates = roster.map((pid) => ({
        pid,
        pts: pp[pid] ?? 0,
        positions: nfl.player(pid).fantasyPositions,
      }));
      teamWeeks.get(m.roster_id)[week] = {
        week,
        points: round2(m.custom_points ?? m.points ?? 0),
        matchupId: m.matchup_id ?? null,
        starters,
        bench,
        roster,
        optimal: optimalLineup(candidates, slots),
      };
    }
  }

  // A player's points in this league's scoring: exact from the matchups
  // when someone rostered him that week, else scored from the NFL stats.
  const leaguePoints = (pid, week) => leaguePointsByWeek[week]?.[pid] ?? nfl.points(pid, week);

  // ---- Brackets and final places ------------------------------------------
  const bracketRounds = (b) => Math.max(0, ...(b ?? []).map((g) => g.r));
  const winnersRounds = bracketRounds(raw.winnersBracket);
  const losersRounds = bracketRounds(raw.losersBracket);
  const pointsInWeeks = (rid, weeks) => round2(sum(weeks, (w) => teamWeeks.get(rid)?.[w]?.points ?? 0));

  const toBracketGames = (bracket, side, rounds) =>
    (bracket ?? []).map((g) => {
      const weeks = roundWeeks(settings, g.r, rounds);
      return {
        side, // winners | losers
        round: g.r,
        rounds,
        match: g.m,
        placement: g.p ?? null,
        weeks,
        t1: g.t1 ?? null,
        t2: g.t2 ?? null,
        t1From: g.t1_from ?? null,
        t2From: g.t2_from ?? null,
        winner: g.w ?? null,
        loser: g.l ?? null,
        t1Points: g.t1 ? pointsInWeeks(g.t1, weeks) : null,
        t2Points: g.t2 ? pointsInWeeks(g.t2, weeks) : null,
      };
    });
  const winnersGames = toBracketGames(raw.winnersBracket, 'winners', winnersRounds);
  const losersGames = toBracketGames(raw.losersBracket, 'losers', losersRounds);

  // In a toilet bowl the loser of each game moves on, so Sleeper's "w"
  // (the team that advanced) is the lower scorer. Read it from the scores.
  const decided = losersGames.filter((g) => g.winner && g.loser && g.t1Points !== g.t2Points);
  const advancedWithLowerScore = decided.filter((g) => {
    const wPts = g.winner === g.t1 ? g.t1Points : g.t2Points;
    const lPts = g.winner === g.t1 ? g.t2Points : g.t1Points;
    return wPts < lPts;
  }).length;
  const toiletBowl =
    settings.loser_bracket_type != null
      ? Number(settings.loser_bracket_type) === 1
      : decided.length > 0 && advancedWithLowerScore > decided.length / 2;

  // Regular-season standings: wins (ties count half), then points for.
  const standings = rosterIds
    .map((id) => teams.get(id))
    .sort((a, b) => {
      const wa = a.record.wins + a.record.ties / 2;
      const wb = b.record.wins + b.record.ties / 2;
      return wb - wa || b.pointsFor - a.pointsFor;
    })
    .map((t, i) => ({ rosterId: t.rosterId, rank: i + 1 }));
  const regularRank = new Map(standings.map((s) => [s.rosterId, s.rank]));

  const playoffTeams = Number(settings.playoff_teams) || 0;
  const places = new Map();
  for (const g of winnersGames) {
    if (g.placement && g.winner && g.loser) {
      places.set(g.winner, g.placement);
      places.set(g.loser, g.placement + 1);
    }
  }
  for (const g of losersGames) {
    if (!g.placement || !g.winner || !g.loser) continue;
    if (toiletBowl) {
      // The toilet-bowl "winner" (who kept losing) finishes last.
      places.set(g.winner, numTeams - g.placement + 1);
      places.set(g.loser, numTeams - g.placement);
    } else {
      places.set(g.winner, playoffTeams + g.placement);
      places.set(g.loser, playoffTeams + g.placement + 1);
    }
  }
  // The two places each placement game decides, best first.
  for (const g of [...winnersGames, ...losersGames]) {
    if (!g.placement) continue;
    if (g.side === 'winners') g.placesAtStake = [g.placement, g.placement + 1];
    else if (toiletBowl) g.placesAtStake = [numTeams - g.placement, numTeams - g.placement + 1];
    else g.placesAtStake = [playoffTeams + g.placement, playoffTeams + g.placement + 1];
  }
  for (const g of [...winnersGames, ...losersGames]) g.roundName = roundName(g, numTeams, toiletBowl);
  // Teams without a placement game keep their regular-season order in the
  // places left over.
  const taken = new Set(places.values());
  const free = [];
  for (let p = 1; p <= numTeams; p++) if (!taken.has(p)) free.push(p);
  for (const s of standings) {
    if (!places.has(s.rosterId)) places.set(s.rosterId, free.shift());
  }

  // ---- Head-to-head games ----------------------------------------------------
  const bracketGames = [...winnersGames, ...losersGames];
  const findBracketGame = (a, b, week) =>
    bracketGames.find(
      (g) => g.weeks.includes(week) && ((g.t1 === a && g.t2 === b) || (g.t1 === b && g.t2 === a)),
    );
  const games = [];
  for (let week = 1; week <= lastWeek; week++) {
    const byMatchup = new Map();
    for (const rid of rosterIds) {
      const tw = teamWeeks.get(rid)[week];
      if (!tw || tw.matchupId == null) continue;
      if (!byMatchup.has(tw.matchupId)) byMatchup.set(tw.matchupId, []);
      byMatchup.get(tw.matchupId).push(rid);
    }
    for (const pair of byMatchup.values()) {
      if (pair.length !== 2) continue;
      const [a, b] = pair;
      const aPts = teamWeeks.get(a)[week].points;
      const bPts = teamWeeks.get(b)[week].points;
      let kind = 'regular';
      let bracketGame = null;
      if (week >= playoffWeekStart) {
        bracketGame = findBracketGame(a, b, week) ?? null;
        kind = bracketGame ? (bracketGame.side === 'winners' ? 'playoff' : toiletBowl ? 'toilet' : 'consolation') : 'exhibition';
      }
      games.push({
        week,
        kind,
        a,
        b,
        aPts,
        bPts,
        winner: aPts === bPts ? null : aPts > bPts ? a : b,
        margin: round2(Math.abs(aPts - bPts)),
        bracketGame,
      });
    }
  }

  // ---- Transactions, draft, acquisitions ------------------------------------
  const transactions = normalizeTransactions(raw);

  const draftPicks = (raw.draftPicks ?? [])
    .map((p) => {
      const perRound = raw.draft?.settings?.teams ?? numTeams;
      const inRound = ((p.pick_no - 1) % perRound) + 1;
      return {
        pickNo: p.pick_no,
        round: p.round,
        inRound,
        label: `${p.round}.${String(inRound).padStart(2, '0')}`,
        slot: p.draft_slot,
        rosterId: p.roster_id,
        pid: p.player_id,
        keeper: Boolean(p.is_keeper),
      };
    })
    .sort((a, b) => a.pickNo - b.pickNo);
  const draftedBy = new Map(draftPicks.map((p) => [p.pid, p]));

  // Stints: unbroken runs of weeks a player spent on one roster, each with
  // how he got there.
  const stints = new Map(rosterIds.map((id) => [id, []]));
  for (const rid of rosterIds) {
    const open = new Map(); // pid -> stint
    for (let week = 1; week <= lastWeek; week++) {
      const tw = teamWeeks.get(rid)[week];
      const here = new Set(tw?.roster ?? []);
      for (const [pid, stint] of open) {
        if (!here.has(pid)) {
          open.delete(pid);
        }
      }
      for (const pid of here) {
        const existing = open.get(pid);
        if (existing && existing.to === week - 1) {
          existing.to = week;
          continue;
        }
        const add = [...transactions]
          .reverse()
          .find(
            (t) =>
              t.status === 'complete' && t.week <= week && t.adds.some((a) => a.pid === pid && a.rosterId === rid),
          );
        const pick = draftedBy.get(pid);
        let how = 'other';
        if (add) how = add.type === 'commissioner' ? 'other' : add.type;
        else if (pick && pick.rosterId === rid) how = 'draft';
        const stint = {
          pid,
          rosterId: rid,
          from: week,
          to: week,
          how, // draft | waiver | free_agent | trade | other
          tx: add ?? null,
          pick: how === 'draft' ? pick : null,
        };
        stints.get(rid).push(stint);
        open.set(pid, stint);
      }
    }
  }
  const stintFor = (rid, pid, week) => stints.get(rid).find((s) => s.pid === pid && s.from <= week && s.to >= week);

  // Every player-week on every roster, with started/bench and how he came.
  const playerWeeks = new Map(rosterIds.map((id) => [id, []]));
  for (const rid of rosterIds) {
    for (let week = 1; week <= lastWeek; week++) {
      const tw = teamWeeks.get(rid)[week];
      if (!tw) continue;
      const started = new Map(tw.starters.filter((s) => s.pid).map((s) => [s.pid, s.slot]));
      for (const pid of tw.roster) {
        playerWeeks.get(rid).push({
          rosterId: rid,
          pid,
          week,
          pts: leaguePointsByWeek[week][pid] ?? 0,
          started: started.has(pid),
          slot: started.get(pid) ?? 'BN',
          inOptimal: tw.optimal.pids.has(pid),
          how: stintFor(rid, pid, week)?.how ?? 'other',
        });
      }
    }
  }

  return {
    league: {
      id: league.league_id,
      name: league.name,
      season: league.season,
      avatar: league.avatar ?? null,
      previousLeagueId: league.previous_league_id ?? null,
      numTeams,
      lastWeek,
      regularWeeks,
      playoffWeekStart,
      playoffTeams,
      slots,
      scoring,
      waiverBudget: Number(settings.waiver_budget) || 0,
      toiletBowl,
      championRosterId: Number(league.metadata?.latest_league_winner_roster_id) || null,
    },
    nfl,
    teams,
    rosterIds,
    teamWeeks,
    games,
    winnersGames,
    losersGames,
    standings,
    regularRank,
    places,
    transactions,
    draftPicks,
    stints,
    playerWeeks,
    leaguePoints,
  };
}
