// One manager's Wrap: every chapter's numbers, ranks and copy variant,
// plus the shared league finale. Chapter numbers follow PLAN.md.

import { analyzeLeague } from './league.js';
import { isDefense, maxBy, minBy, ranked, round1, round2, sum } from './util.js';

const cache = new WeakMap();
function leagueOf(season) {
  if (!cache.has(season)) cache.set(season, { ...analyzeLeague(season), draft: draftValues(season), ages: rosterAges(season) });
  return cache.get(season);
}

// Kickers and team defenses get streamed and drafted last, so they make
// weak steals, busts and best pickups. Those use skill players only.
const SKILL = new Set(['QB', 'RB', 'WR', 'TE']);
const isSkill = (position) => SKILL.has(position);

const mapOf = (season, f) => new Map(season.rosterIds.map((id) => [id, f(id)]));

export function computeWrap(season, rid) {
  const L = leagueOf(season);
  const a = L.analyses.get(rid);
  if (!a) throw new Error(`No roster ${rid} in this league`);
  const { league, teams, nfl } = season;
  const team = teams.get(rid);
  // How a team shows up anywhere in the story: names, pictures, final place.
  const teamRef = (id) => {
    if (id == null) return null;
    const t = teams.get(id);
    return {
      rosterId: id,
      teamName: t.teamName,
      username: t.username,
      avatar: t.avatar,
      teamAvatarUrl: t.teamAvatarUrl,
      place: season.places.get(id) ?? null,
      record: t.record,
    };
  };
  const A = (id) => L.analyses.get(id);

  // ---- 1 Kickoff ----------------------------------------------------------------------
  const kickoff = {
    managerName: team.username,
    teamName: team.teamName,
    managers: league.numTeams,
    weeks: league.lastWeek,
    regularSeasonPoints: round2(sum(season.rosterIds, (id) => teams.get(id).pointsFor)),
    allPoints: round2(sum(season.rosterIds, (id) => sum(A(id).weekly, (w) => w.pts))),
  };

  // ---- 2 Draft day ----------------------------------------------------------------------
  const firstPick = a.draft.picks[0] ?? null;
  const draftDay = firstPick
    ? {
        available: true,
        pick: firstPick,
        player: playerRef(season, firstPick.pid),
        ...playerForYou(a, firstPick.pid),
        value: L.draft.get(firstPick.pickNo),
      }
    : { available: false, variant: 'none' };

  // ---- 3 Points scored --------------------------------------------------------------------
  const pf = ranked(mapOf(season, (id) => teams.get(id).pointsFor), rid);
  const pointsScored = { ...pf, variant: pf.tier, weeks: league.regularWeeks };

  // ---- 4 Roster age (nice to have) ----------------------------------------------------------
  const ages = mapOf(season, (id) => L.ages.get(id)?.average ?? null);
  const age = L.ages.get(rid);
  const rosterAge = age?.average
    ? { ...ranked(ages, rid, { desc: false }), variant: 'youngest-first', oldest: age.oldest, youngest: age.youngest }
    : { available: false, variant: 'none' };

  // ---- 5 Points by position (nice to have) ----------------------------------------------------
  const positionRows = Object.entries(a.byPosition)
    .map(([position, pts]) => {
      const best = maxBy(
        a.starters.filter((p) => p.position === position),
        (p) => p.startedPts,
      );
      return { position, pts, share: round2(pts / a.startedTotal), best: best && { pid: best.pid, name: best.name, pts: best.startedPts } };
    })
    .sort((x, y) => y.pts - x.pts);
  const pointsByPosition = { playersWhoScored: a.starters.length, positions: positionRows };

  // ---- 6 Manager job ------------------------------------------------------------------------------
  const managerJob = L.jobs.get(rid);

  // ---- 7 Big games (biggest single games) -------------------------------------------------------
  // Your biggest single-game performances, one per player. The season-long
  // top 5 are the player card pack (chapter 19); this is their top songs to
  // the card pack's top artists.
  const top = a.starters.slice(0, 5).map((p, i) => ({ rank: i + 1, ...starterCard(season, a, p) }));
  const gameWeeks = new Set(a.realGames.map((g) => g.week));
  const bestPerPlayer = new Map();
  for (const x of season.playerWeeks.get(rid)) {
    if (!x.started || !gameWeeks.has(x.week)) continue;
    if (!bestPerPlayer.has(x.pid) || x.pts > bestPerPlayer.get(x.pid).pts) bestPerPlayer.set(x.pid, x);
  }
  const performances = [...bestPerPlayer.values()]
    .sort((x, y) => y.pts - x.pts)
    .map((x, i) => performanceCard(season, L, a, x, i + 1, teamRef));
  const bigGames = {
    playersStarted: a.starters.length,
    starts: season.playerWeeks.get(rid).filter((x) => x.started && x.pid).length,
    countdown: pickPerformanceFacts(performances.slice(0, 3)).reverse(),
    top5: performances.slice(0, 5),
    full: performances,
  };

  // ---- 8 Draft class ---------------------------------------------------------------------------
  const finalSet = new Set(a.draft.finalRoster);
  const classRows = a.draft.picks.map((p) => {
    const v = L.draft.get(p.pickNo);
    return {
      pick: p,
      player: playerRef(season, p.pid),
      ...playerForYou(a, p.pid),
      seasonPts: v.seasonPts,
      posDraftRank: v.posDraftRank,
      posFinishRank: v.posFinishRank,
      ratio: v.ratio,
      stillOnTeam: finalSet.has(p.pid),
    };
  });
  const halfRounds = Math.ceil(Math.max(0, ...a.draft.picks.map((p) => p.round)) / 2);
  // Steal: the pick that finished furthest above where he was drafted at his
  // position. Bust: the early pick (first half of the draft) that finished
  // furthest below it.
  const steal = maxBy(
    classRows.filter((r) => r.ratio > 1 && isSkill(r.player.position)),
    (r) => r.ratio,
  );
  const bust = minBy(
    classRows.filter((r) => r.ratio != null && r.ratio < 1 && r.pick.round <= halfRounds && isSkill(r.player.position)),
    (r) => r.ratio,
  );
  const draftClass = { picks: classRows.length, rows: classRows, steal: steal ?? null, bust: bust ?? null };

  // ---- 9 Bench points --------------------------------------------------------------------------
  const benchPts = ranked(mapOf(season, (id) => A(id).bench.points), rid);
  const eff = ranked(mapOf(season, (id) => round2(A(id).bench.efficiency * 100)), rid);
  const bench = {
    points: a.bench.points,
    pointsRank: benchPts,
    efficiency: eff.value,
    efficiencyRank: eff,
    variant: eff.tier,
    weeks: league.regularWeeks,
    culprits: a.bench.culprits.slice(0, 5),
    culpritsFull: a.bench.culprits,
    worstCall: a.bench.worstCall,
    lineupLosses: a.bench.lineupLosses,
  };

  // ---- 10 Injury report -------------------------------------------------------------------------
  const inj = a.injuries;
  const injuryRank = ranked(mapOf(season, (id) => A(id).injuries.pointsLost), rid);
  const injuries = inj.gamesMissed
    ? {
        gamesMissed: inj.gamesMissed,
        pointsLost: inj.pointsLost,
        rank: injuryRank,
        variant: injuryRank.tier,
        worst: inj.players[0],
        full: inj.players,
        startedWhileOut: sum(inj.players, (p) => p.startedWhileOut),
      }
    : { available: false, variant: 'none', gamesMissed: 0 };

  // ---- 11 Waiver wire --------------------------------------------------------------------------
  const pickups = [...a.moves.pickups].sort((x, y) => y.startedPts - x.startedPts || y.weeksWithYou - x.weeksWithYou);
  const pickupsRank = ranked(mapOf(season, (id) => A(id).moves.pickups.length), rid);
  const skillPickups = pickups.filter((p) => isSkill(p.position));
  const bestPickup = [...skillPickups, ...pickups].find((p) => p.startedPts > 0) ?? null;
  const waiverWire = pickups.length
    ? {
        pickups: pickups.length,
        pickupsRank,
        faabSpent: a.moves.faabUsed,
        faabBudget: league.waiverBudget,
        winningBids: round2(sum(pickups, (p) => p.bid)),
        best: bestPickup && { ...bestPickup, perDollar: bestPickup.bid ? round1(bestPickup.startedPts / bestPickup.bid) : null },
        top5: (skillPickups.length >= 5 ? skillPickups : pickups).slice(0, 5),
        full: pickups,
        // Bids another manager won. Claims that failed for other reasons
        // (roster limits, your own earlier claim) only count in failedClaims.
        lostBids: a.moves.failedBids.filter((b) => b.wentTo != null).sort((x, y) => (y.scoredForThem ?? 0) - (x.scoredForThem ?? 0)),
        failedClaims: a.moves.failedBids.length,
        variant: pickupsRank.tier,
      }
    : { available: false, variant: 'none', pickups: 0, faabSpent: a.moves.faabUsed, faabBudget: league.waiverBudget };

  // ---- 12 Trades (nice to have) --------------------------------------------------------------------
  const trades = a.moves.trades.length
    ? {
        count: a.moves.trades.length,
        list: a.moves.trades.map((t) => ({
          ...t,
          mine: t.sides.find((s) => s.rosterId === rid),
          others: t.sides.filter((s) => s.rosterId !== rid),
        })),
      }
    : { available: false, variant: 'none', count: 0 };

  // ---- 13 Roster evolution ----------------------------------------------------------------------------
  const drafted = new Set(a.draft.picks.map((p) => p.pid));
  const gained = round2(a.bySource.waiver + a.bySource.free_agent + a.bySource.trade + a.bySource.other);
  const lostToRivals = round2(sum(a.moves.departures, (d) => d.forRivals));
  const rosterEvolution = {
    draftRoster: a.draft.picks.map((p) => ({
      pid: p.pid,
      name: nfl.player(p.pid).name,
      pick: p.label,
      stillOnTeam: finalSet.has(p.pid),
      left: a.moves.departures.find((d) => d.pid === p.pid) ?? null,
    })),
    finalRoster: a.draft.finalRoster.map((pid) => ({
      pid,
      name: nfl.player(pid).name,
      how: [...season.stints.get(rid)].reverse().find((s) => s.pid === pid)?.how ?? 'other',
    })),
    draftedStillThere: a.draft.finalRoster.filter((pid) => drafted.has(pid)).length,
    draftedTotal: a.draft.picks.length,
    pointsBySource: a.bySource,
    shareBySource: Object.fromEntries(
      Object.entries(a.bySource).map(([k, v]) => [k, a.startedTotal ? round2(v / a.startedTotal) : 0]),
    ),
    startedTotal: a.startedTotal,
    moves: { pickups: a.moves.pickups.length, trades: a.moves.trades.length, departures: a.moves.departures.length },
    netEffect: {
      gained, // points your pickups and trade-ins scored in your lineup
      lostToRivals, // points the players you let go scored in rivals' lineups
      net: round2(gained - lostToRivals),
      totalAfterLeaving: round2(sum(a.moves.departures, (d) => d.totalAfter)),
      biggestRegret: maxBy(a.moves.departures, (d) => d.forRivals) ?? null,
    },
  };

  // ---- 14 Best and worst weeks (nice to have) -------------------------------------------------------
  const sortedWeeks = [...a.weekly].sort((x, y) => y.pts - x.pts);
  const weeks = {
    best: sortedWeeks[0],
    worst: sortedWeeks.at(-1),
    top3: sortedWeeks.slice(0, 3),
    all: a.weekly,
  };

  // ---- 15 Luck -------------------------------------------------------------------------------------
  const against = ranked(mapOf(season, (id) => teams.get(id).pointsAgainst), rid);
  const luckRank = ranked(mapOf(season, (id) => A(id).luck), rid);
  const luck = {
    record: team.record,
    pointsAgainst: against,
    allPlay: a.allPlay,
    expectedWins: a.expectedWins,
    luck: a.luck,
    luckRank,
    variant: a.luck <= -1 ? 'unlucky' : a.luck >= 1 ? 'lucky' : 'fair',
  };

  // ---- 16 Rivals ----------------------------------------------------------------------------------------
  const rivals = computeRivals(a, teamRef);

  // ---- 17 Final standing ---------------------------------------------------------------------------------
  const place = season.places.get(rid);
  const path = [...season.winnersGames, ...season.losersGames]
    .filter((g) => g.t1 === rid || g.t2 === rid)
    .sort((x, y) => x.round - y.round)
    .map((g) => {
      const mine = g.t1 === rid;
      const pts = mine ? g.t1Points : g.t2Points;
      const oppPts = mine ? g.t2Points : g.t1Points;
      const opp = mine ? g.t2 : g.t1;
      return {
        side: g.side,
        round: g.round,
        rounds: g.rounds,
        weeks: g.weeks,
        placement: g.placement,
        placesAtStake: g.placesAtStake ?? null,
        roundName: g.roundName,
        opponent: teamRef(opp),
        pts,
        oppPts,
        result: pts === oppPts ? 'T' : pts > oppPts ? 'W' : 'L',
        advanced: g.winner === rid,
      };
    });
  const inPlayoffs = season.winnersGames.some((g) => g.t1 === rid || g.t2 === rid);
  const finalStanding = {
    place,
    of: league.numTeams,
    regularSeasonRank: season.regularRank.get(rid),
    bracket: inPlayoffs ? 'playoffs' : path.length ? (league.toiletBowl ? 'toilet-bowl' : 'consolation') : 'none',
    path,
    byePlayoffRounds: inPlayoffs ? Math.max(0, Math.min(...path.map((g) => g.round)) - 1) : 0,
    variant: place === 1 ? 'champion' : inPlayoffs ? 'playoffs' : place === league.numTeams ? 'last' : 'toilet-bowl',
  };

  // ---- 18 Your stadium ---------------------------------------------------------------------------
  const stadium = { ...L.stadiums.get(rid), variant: L.stadiums.get(rid).id };

  // ---- 19 Player card pack -----------------------------------------------------------------------------
  const playerCards = {
    playersSuitedUp: a.starters.length,
    cards: top.map((c) => ({
      ...c,
      positionRank: positionRankInLeague(L, c.pts, c.position),
    })),
    // Everyone who started for you, by points in your lineup.
    full: a.starters.map((p) => ({ pid: p.pid, name: p.name, position: p.position, pts: p.startedPts, starts: p.starts })),
  };

  // ---- 22 Recap -------------------------------------------------------------------------------------------
  const recap = {
    numbers: {
      record: team.record,
      pointsFor: team.pointsFor,
      pointsRank: pf.rank,
      finalPlace: place,
      efficiency: eff.value,
      topPlayers: top.map((t) => t.name),
    },
    moments: {
      topPlayer: top[0] ?? null,
      biggestGame: performances[0] ?? null,
      bestWeek: weeks.best,
      bestPickup,
      narrowestWin: rivals.narrowestWin,
    },
    identity: {
      job: managerJob.title,
      mvp: top[0]?.name ?? null,
      place,
      nemesis: rivals.nemesis?.opponent ?? null,
      allPlay: a.allPlay,
    },
    topPlayers: top.slice(0, 5),
    topGames: performances.slice(0, 5),
  };

  // ---- 23 League awards ---------------------------------------------------------------------------------
  const aw = L.awards;
  const awards = {
    champion: { ...teamRef(aw.champion.rosterId), ...aw.champion, final: aw.champion.final && { ...aw.champion.final, opponent: teamRef(aw.champion.final.opponent) } },
    lastPlace: { ...teamRef(aw.lastPlace.rosterId), ...aw.lastPlace, final: aw.lastPlace.final && { ...aw.lastPlace.final, opponent: teamRef(aw.lastPlace.final.opponent) } },
    highestWeek: { ...teamRef(aw.highestWeek.rosterId), ...aw.highestWeek },
    lowestWeek: { ...teamRef(aw.lowestWeek.rosterId), ...aw.lowestWeek },
    biggestBlowout: aw.biggestBlowout && {
      ...aw.biggestBlowout,
      winner: teamRef(aw.biggestBlowout.winner),
      loser: teamRef(aw.biggestBlowout.loser),
    },
    benchKing: { ...teamRef(aw.benchKing.rosterId), ...aw.benchKing },
    unluckiest: { ...teamRef(aw.unluckiest.rosterId), ...aw.unluckiest },
    mostInjured: { ...teamRef(aw.mostInjured.rosterId), ...aw.mostInjured },
    finalStandings: [...season.places.entries()]
      .sort((x, y) => x[1] - y[1])
      .map(([id, p]) => ({ place: p, ...teamRef(id), record: teams.get(id).record, regularSeasonRank: season.regularRank.get(id) })),
  };

  return {
    league: {
      id: league.id,
      name: league.name,
      season: league.season,
      avatar: league.avatar,
      numTeams: league.numTeams,
    },
    me: { ...teamRef(rid), userId: team.userId },
    chapters: {
      kickoff,
      draftDay,
      pointsScored,
      rosterAge,
      pointsByPosition,
      managerJob,
      bigGames,
      draftClass,
      bench,
      injuries,
      waiverWire,
      trades,
      rosterEvolution,
      weeks,
      luck,
      rivals,
      finalStanding,
      stadium,
      playerCards,
      recap,
      awards,
    },
  };
}

function playerRef(season, pid) {
  const p = season.nfl.player(pid);
  return { pid, name: p.name, position: p.position, nflTeam: p.team };
}

// What one player did for this team: points while started, starts, bench.
function playerForYou(a, pid) {
  const p = a.players.find((x) => x.pid === pid);
  return {
    startedPts: p?.startedPts ?? 0,
    starts: p?.starts ?? 0,
    benchPts: p?.benchPts ?? 0,
    weeksWithYou: p?.weeksOnRoster ?? 0,
  };
}

function starterCard(season, a, p) {
  const share = a.startedTotal ? round2(p.startedPts / a.startedTotal) : 0;
  const best = p.bestGame;
  return {
    pid: p.pid,
    name: p.name,
    position: p.position,
    nflTeam: p.nflTeam,
    pts: p.startedPts,
    starts: p.starts,
    ppg: p.ppg,
    share,
    acquired: p.acquired,
    bestGame: best && {
      week: best.week,
      pts: best.pts,
      opponent: best.game ? season.teams.get(best.game.opponent)?.teamName : null,
      result: best.game?.result ?? null,
    },
    streak: p.longestStreak10,
  };
}

// One single-game performance: the player's week, what it did to your
// game and where it ranked among every starter in the league that week.
function performanceCard(season, L, a, x, rank, teamRef) {
  const player = a.players.find((p) => p.pid === x.pid);
  const game = a.realGames.find((g) => g.week === x.week);
  const info = season.nfl.player(x.pid);
  const nflTeam = season.nfl.teamOf(x.pid, x.week);
  const decided = game.result === 'W' && game.margin < x.pts;
  return {
    rank,
    pid: x.pid,
    name: info.name,
    position: info.position,
    nflTeam,
    nflOpponent: season.nfl.opponentOf(nflTeam, x.week),
    week: x.week,
    pts: x.pts,
    game: {
      kind: game.kind,
      opponent: teamRef(game.opponent),
      pts: game.pts,
      oppPts: game.oppPts,
      result: game.result,
      margin: game.margin,
      bracket: game.bracketGame
        ? {
            side: game.bracketGame.side,
            round: game.bracketGame.round,
            rounds: game.bracketGame.rounds,
            placesAtStake: game.bracketGame.placesAtStake ?? null,
            roundName: game.bracketGame.roundName,
          }
        : null,
    },
    shareOfTeam: game.pts ? round2(x.pts / game.pts) : 0,
    decided, // you won, and without him you would have lost
    wouldHaveLostBy: decided ? round2(x.pts - game.margin) : null,
    leagueRankThisWeek: weeklyStarterRank(season, L, x.week, x.pts),
    acquired: player?.acquired ?? null,
  };
}

// Rank of a score among every player started by any team that week.
function weeklyStarterRank(season, L, week, pts) {
  let better = 0;
  let of = 0;
  for (const rid of season.rosterIds) {
    for (const s of season.teamWeeks.get(rid)[week]?.starters ?? []) {
      if (!s.pid) continue;
      of++;
      if (s.pts > pts) better++;
    }
  }
  return { rank: better + 1, of };
}

// One fact per countdown performance, a different kind for each where
// possible. The #1 picks first: it should be the one that carried you.
function pickPerformanceFacts(top3) {
  const used = new Set();
  const options = (c) => {
    const list = [];
    if (c.decided) list.push('decided');
    if (c.game.bracket?.placesAtStake && c.game.result === 'W') list.push('bracket');
    if (c.leagueRankThisWeek.rank <= 3) list.push('leagueRank');
    if (c.acquired && c.acquired.how !== 'draft') list.push('acquired');
    list.push('share');
    if (c.acquired?.how === 'draft') list.push('acquired');
    return list;
  };
  return top3.map((c) => {
    const fact = options(c).find((f) => !used.has(f)) ?? options(c)[0];
    used.add(fact);
    return { ...c, fact };
  });
}

function computeRivals(a, teamRef) {
  const byOpp = new Map();
  for (const g of a.realGames) {
    if (!byOpp.has(g.opponent)) byOpp.set(g.opponent, { opponent: g.opponent, games: [], wins: 0, losses: 0, ties: 0, pf: 0, pa: 0 });
    const r = byOpp.get(g.opponent);
    r.games.push(g);
    if (g.result === 'W') r.wins++;
    else if (g.result === 'L') r.losses++;
    else r.ties++;
    r.pf += g.pts;
    r.pa += g.oppPts;
  }
  const rows = [...byOpp.values()].map((r) => ({
    ...r,
    opponent: teamRef(r.opponent),
    pf: round2(r.pf),
    pa: round2(r.pa),
    diff: round2(r.pf - r.pa),
  }));
  const nemesis = maxBy(
    rows.filter((r) => r.losses > 0),
    (r) => (r.losses - r.wins) * 1e6 + r.losses * 1e4 - r.diff,
  );
  const victim = maxBy(
    rows.filter((r) => r.wins > 0 && r.opponent.rosterId !== nemesis?.opponent.rosterId),
    (r) => (r.wins - r.losses) * 1e6 + r.wins * 1e4 + r.diff,
  );
  const withOpp = (g) => g && { ...g, opponent: teamRef(g.opponent), bracketGame: undefined };
  const wins = a.realGames.filter((g) => g.result === 'W');
  const losses = a.realGames.filter((g) => g.result === 'L');
  return {
    nemesis: nemesis ?? null,
    favoriteVictim: victim ?? null,
    narrowestWin: withOpp(minBy(wins, (g) => g.margin)),
    narrowestLoss: withOpp(minBy(losses, (g) => g.margin)),
    biggestWin: withOpp(maxBy(wins, (g) => g.margin)),
    biggestLoss: withOpp(maxBy(losses, (g) => g.margin)),
    headToHead: rows.sort((x, y) => x.opponent.rosterId - y.opponent.rosterId),
  };
}

// Draft value for every pick in the league: where the player went among
// drafted players at his position ("drafted as WR3") vs. where he finished
// among all NFL players at his position by points over the fantasy season,
// in this league's scoring ("finished WR25").
function draftValues(season) {
  const weeks = Array.from({ length: season.league.lastWeek }, (_, i) => i + 1);
  const seasonPts = (pid) => round2(sum(weeks, (w) => season.leaguePoints(pid, w)));
  const finishRank = positionFinishRanks(season, weeks, seasonPts);
  const rows = season.draftPicks.map((p) => {
    const position = season.nfl.player(p.pid).position ?? '?';
    return {
      pickNo: p.pickNo,
      pid: p.pid,
      position,
      seasonPts: seasonPts(p.pid),
      posFinishRank: finishRank.get(p.pid) ?? null,
    };
  });
  const byPos = new Map();
  for (const r of rows) {
    if (!byPos.has(r.position)) byPos.set(r.position, []);
    byPos.get(r.position).push(r);
  }
  for (const list of byPos.values()) {
    list.sort((x, y) => x.pickNo - y.pickNo).forEach((r, i) => (r.posDraftRank = i + 1));
  }
  for (const r of rows) {
    // > 1: finished better than drafted (steal), < 1: worse (bust).
    r.ratio = r.posFinishRank ? round2(r.posDraftRank / r.posFinishRank) : null;
  }
  return new Map(rows.map((r) => [r.pickNo, r]));
}

function positionFinishRanks(season, weeks, seasonPts) {
  const ids = season.nfl.playerIdsIn(weeks);
  for (const p of season.draftPicks) ids.add(p.pid);
  const byPos = new Map();
  for (const pid of ids) {
    const pos = season.nfl.player(pid).position;
    if (!pos) continue;
    if (!byPos.has(pos)) byPos.set(pos, []);
    byPos.get(pos).push({ pid, pts: seasonPts(pid) });
  }
  const ranks = new Map();
  for (const list of byPos.values()) {
    list.sort((a, b) => b.pts - a.pts);
    list.forEach((x, i) => ranks.set(x.pid, i + 1));
  }
  return ranks;
}

// Average age of each team's starters, weighted by starts, at kickoff
// (September 1 of the season). Team defenses don't have an age.
function rosterAges(season) {
  const kickoff = new Date(`${season.league.season}-09-01T00:00:00Z`);
  const ageAt = (birth) => (kickoff - new Date(`${birth}T00:00:00Z`)) / (365.2425 * 24 * 3600 * 1000);
  const out = new Map();
  for (const rid of season.rosterIds) {
    const ages = [];
    const seen = new Map();
    for (const x of season.playerWeeks.get(rid)) {
      if (!x.started || isDefense(x.pid)) continue;
      const b = season.nfl.player(x.pid).birthDate;
      if (!b) continue;
      const age = ageAt(b);
      ages.push(age);
      seen.set(x.pid, age);
    }
    const players = [...seen.entries()].map(([pid, age]) => ({ pid, name: season.nfl.player(pid).name, age: round1(age) }));
    out.set(rid, {
      average: ages.length ? round1(sum(ages) / ages.length) : null,
      oldest: maxBy(players, (p) => p.age),
      youngest: minBy(players, (p) => p.age),
    });
  }
  return out;
}

// Where a player's points for you rank among every player at his position
// who started for any team in the league (per team he played for).
function positionRankInLeague(L, pts, position) {
  const totals = [];
  for (const a of L.analyses.values()) for (const p of a.starters) if (p.position === position) totals.push(p.startedPts);
  return { rank: 1 + totals.filter((t) => t > pts).length, of: totals.length };
}
