// Everything about one team's season, before any league ranking: players,
// lineups, games, moves and injuries. league.js runs this for every team,
// so each number can be ranked against the league.

import { slotAccepts } from './season.js';
import { isDefense, maxBy, round1, round2, stdDev, sum } from './util.js';

const SOURCES = ['draft', 'waiver', 'free_agent', 'trade', 'other'];

export function analyzeTeam(season, rid) {
  const { league, nfl, teams, teamWeeks, games, playerWeeks, stints, transactions, draftPicks } = season;
  const team = teams.get(rid);
  const weeks = teamWeeks.get(rid);
  const allWeeks = Array.from({ length: league.lastWeek }, (_, i) => i + 1);
  const regWeeks = allWeeks.filter((w) => w <= league.regularWeeks);
  const pw = playerWeeks.get(rid);
  const name = (pid) => nfl.player(pid).name;
  const teamName = (id) => teams.get(id)?.teamName ?? `Team ${id}`;

  // ---- Games ----------------------------------------------------------------
  const myGames = games
    .filter((g) => g.a === rid || g.b === rid)
    .map((g) => {
      const mine = g.a === rid;
      const pts = mine ? g.aPts : g.bPts;
      const oppPts = mine ? g.bPts : g.aPts;
      return {
        week: g.week,
        kind: g.kind,
        opponent: mine ? g.b : g.a,
        pts,
        oppPts,
        result: pts === oppPts ? 'T' : pts > oppPts ? 'W' : 'L',
        margin: round2(Math.abs(pts - oppPts)),
        bracketGame: g.bracketGame,
      };
    });
  const realGames = myGames.filter((g) => g.kind !== 'exhibition');

  // ---- Weekly scores, all-play ---------------------------------------------
  const weekly = allWeeks
    .filter((w) => weeks[w])
    .map((w) => {
      const pts = weeks[w].points;
      const others = season.rosterIds.filter((id) => id !== rid).map((id) => teamWeeks.get(id)[w]?.points ?? 0);
      const game = myGames.find((g) => g.week === w) ?? null;
      return {
        week: w,
        pts,
        rankThisWeek: 1 + others.filter((o) => o > pts).length,
        beat: others.filter((o) => pts > o).length,
        lostTo: others.filter((o) => pts < o).length,
        tiedWith: others.filter((o) => pts === o).length,
        game,
      };
    });
  const regWeekly = weekly.filter((w) => w.week <= league.regularWeeks);
  const allPlay = {
    wins: sum(regWeekly, (w) => w.beat),
    losses: sum(regWeekly, (w) => w.lostTo),
    ties: sum(regWeekly, (w) => w.tiedWith),
  };
  const allPlayGames = allPlay.wins + allPlay.losses + allPlay.ties;
  const allPlayPct = allPlayGames ? (allPlay.wins + allPlay.ties / 2) / allPlayGames : 0;
  const regGames = team.record.wins + team.record.losses + team.record.ties;
  const expectedWins = round2(allPlayPct * regGames);

  // ---- Players ----------------------------------------------------------------
  // Per player: points while started, starts, bench points, best game.
  const byPlayer = new Map();
  for (const x of pw) {
    if (!byPlayer.has(x.pid)) {
      byPlayer.set(x.pid, { pid: x.pid, startedPts: 0, starts: 0, benchPts: 0, weeksOnRoster: 0, startLog: [] });
    }
    const p = byPlayer.get(x.pid);
    p.weeksOnRoster++;
    if (x.started) {
      p.startedPts += x.pts;
      p.starts++;
      p.startLog.push({ week: x.week, pts: x.pts });
    } else {
      p.benchPts += x.pts;
    }
  }
  const players = [...byPlayer.values()].map((p) => {
    const info = nfl.player(p.pid);
    const best = maxBy(p.startLog, (s) => s.pts);
    const firstStint = stints.get(rid).find((s) => s.pid === p.pid);
    return {
      pid: p.pid,
      name: info.name,
      position: info.position,
      nflTeam: info.team,
      startedPts: round2(p.startedPts),
      starts: p.starts,
      ppg: p.starts ? round2(p.startedPts / p.starts) : 0,
      benchPts: round2(p.benchPts),
      weeksOnRoster: p.weeksOnRoster,
      bestGame: best ? { ...best, game: myGames.find((g) => g.week === best.week) ?? null } : null,
      longestStreak10: longestStreak(p.startLog, 10),
      acquired: firstStint ? describeStint(firstStint) : null,
      startLog: p.startLog,
    };
  });
  const starters = players.filter((p) => p.starts > 0).sort((a, b) => b.startedPts - a.startedPts);
  const startedTotal = round2(sum(pw.filter((x) => x.started), (x) => x.pts));

  // Started points by how the player came to the team.
  const bySource = Object.fromEntries(SOURCES.map((s) => [s, 0]));
  for (const x of pw) if (x.started) bySource[x.how] += x.pts;
  for (const s of SOURCES) bySource[s] = round2(bySource[s]);

  // Started points by position.
  const byPosition = {};
  for (const x of pw) {
    if (!x.started) continue;
    const pos = nfl.player(x.pid).position ?? '?';
    byPosition[pos] = round2((byPosition[pos] ?? 0) + x.pts);
  }

  // ---- Bench (regular season, like Sleeper's max points) ---------------------
  const missedStarts = new Map(); // pid -> points he scored on your bench when he belonged in the best lineup
  let worstCall = null;
  const lineupLosses = [];
  for (const w of regWeeks) {
    const tw = weeks[w];
    if (!tw) continue;
    for (const b of tw.bench) {
      if (tw.optimal.pids.has(b.pid) && b.pts > 0) missedStarts.set(b.pid, (missedStarts.get(b.pid) ?? 0) + b.pts);
      const bPos = nfl.player(b.pid).fantasyPositions;
      for (const s of tw.starters) {
        if (!slotAccepts(s.slot, bPos)) continue;
        const diff = round2(b.pts - s.pts);
        if (diff > 0 && (!worstCall || diff > worstCall.diff)) {
          const game = myGames.find((g) => g.week === w) ?? null;
          worstCall = {
            week: w,
            benched: { pid: b.pid, name: name(b.pid), pts: b.pts },
            started: { pid: s.pid, name: s.pid ? name(s.pid) : 'an empty slot', pts: s.pts, slot: s.slot },
            diff,
            game,
            costTheGame: Boolean(game && game.result === 'L' && game.margin < diff),
          };
        }
      }
    }
    const game = myGames.find((g) => g.week === w);
    if (game && game.result === 'L' && tw.optimal.total > game.oppPts) {
      lineupLosses.push({ week: w, pts: game.pts, best: tw.optimal.total, oppPts: game.oppPts, opponent: game.opponent });
    }
  }
  const benchCulprits = [...missedStarts.entries()]
    .map(([pid, p]) => ({ pid, name: name(pid), position: nfl.player(pid).position, pts: round2(p) }))
    .sort((a, b) => b.pts - a.pts);

  // ---- Moves ----------------------------------------------------------------------
  const myTx = transactions.filter((t) => t.status === 'complete' && t.rosterIds.includes(rid));
  const addDropTx = myTx.filter((t) => t.type === 'waiver' || t.type === 'free_agent');
  const trades = myTx.filter((t) => t.type === 'trade');
  const pickups = addDropTx.flatMap((t) =>
    t.adds
      .filter((a) => a.rosterId === rid)
      .map((a) => {
        const myStints = stints.get(rid).filter((s) => s.pid === a.pid && s.tx?.id === t.id);
        const weeksWith = myStints.flatMap((s) => range(s.from, s.to));
        const started = pw.filter((x) => x.pid === a.pid && x.started && weeksWith.includes(x.week));
        return {
          pid: a.pid,
          name: name(a.pid),
          position: nfl.player(a.pid).position,
          week: t.week,
          type: t.type,
          bid: t.type === 'waiver' ? (t.bid ?? 0) : 0,
          weeksWithYou: weeksWith.length,
          starts: started.length,
          startedPts: round2(sum(started, (x) => x.pts)),
        };
      }),
  );
  const failedBids = transactions
    .filter((t) => t.type === 'waiver' && t.status === 'failed' && t.rosterIds.includes(rid))
    .flatMap((t) =>
      t.adds.map((a) => {
        const winner = transactions.find(
          (w) => w.type === 'waiver' && w.status === 'complete' && w.week === t.week && w.adds.some((x) => x.pid === a.pid),
        );
        const winnerRid = winner?.adds.find((x) => x.pid === a.pid)?.rosterId ?? null;
        return {
          pid: a.pid,
          name: name(a.pid),
          week: t.week,
          bid: t.bid ?? 0,
          wentTo: winnerRid,
          wentToName: winnerRid ? teamName(winnerRid) : null,
          winningBid: winner?.bid ?? null,
          scoredForThem: winnerRid ? startedPtsAfter(season, winnerRid, a.pid, t.week) : null,
        };
      }),
    );
  const winningBids = addDropTx.filter((t) => t.type === 'waiver').map((t) => t.bid ?? 0);

  // Players who left: dropped or traded away, and what they scored after.
  const departures = [];
  const myStints = stints.get(rid);
  for (const s of myStints) {
    if (s.to >= league.lastWeek) continue;
    const back = myStints.find((o) => o.pid === s.pid && o.from > s.to);
    const after = range(s.to + 1, back ? back.from - 1 : league.lastWeek);
    const leftBy = transactions.find(
      (t) => t.status === 'complete' && t.week >= s.to && t.drops.some((d) => d.pid === s.pid && d.rosterId === rid),
    );
    let forRivals = 0;
    for (const other of season.rosterIds) {
      if (other === rid) continue;
      for (const x of playerWeeks.get(other)) if (x.pid === s.pid && x.started && after.includes(x.week)) forRivals += x.pts;
    }
    departures.push({
      pid: s.pid,
      name: name(s.pid),
      lastWeekWithYou: s.to,
      how: leftBy?.type === 'trade' ? 'traded' : 'dropped',
      totalAfter: round2(sum(after, (w) => season.leaguePoints(s.pid, w))),
      forRivals: round2(forRivals),
    });
  }

  // ---- Injuries -----------------------------------------------------------------------
  const injuries = analyzeInjuries(season, rid, allWeeks);

  // ---- Draft ------------------------------------------------------------------------------
  const myPicks = draftPicks.filter((p) => p.rosterId === rid);
  const finalRoster = weeks[league.lastWeek]?.roster ?? team.finalRoster;

  return {
    rosterId: rid,
    team,
    games: myGames,
    realGames,
    weekly,
    allPlay: { ...allPlay, pct: round2(allPlayPct * 100) / 100 },
    expectedWins,
    luck: round2(team.record.wins - expectedWins),
    weeklyStdDev: round2(stdDev(regWeekly.map((w) => w.pts))),
    players,
    starters,
    startedTotal,
    bySource,
    byPosition,
    bench: {
      points: round2(team.maxPoints - team.pointsFor),
      efficiency: team.maxPoints ? team.pointsFor / team.maxPoints : 0,
      culprits: benchCulprits,
      worstCall,
      lineupLosses,
    },
    moves: {
      addDropTransactions: addDropTx.length,
      pickups,
      trades: trades.map((t) => describeTrade(season, t, rid)),
      failedBids,
      maxBid: Math.max(0, ...winningBids),
      faabUsed: team.faabUsed,
      departures,
    },
    injuries,
    draft: { picks: myPicks, finalRoster },
    closeWins: realGames.filter((g) => g.result === 'W' && g.margin < 5).length,
  };
}

function range(from, to) {
  const out = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

function longestStreak(startLog, min) {
  let best = { length: 0, from: null, to: null };
  let cur = null;
  for (const s of startLog) {
    // A streak runs over consecutive starts; a week on the bench or a bye
    // between two starts doesn't break it.
    if (s.pts >= min) {
      cur = cur ? { ...cur, length: cur.length + 1, to: s.week } : { length: 1, from: s.week, to: s.week };
      if (cur.length > best.length) best = cur;
    } else {
      cur = null;
    }
  }
  return best;
}

function describeStint(stint) {
  return {
    how: stint.how,
    week: stint.tx?.week ?? null,
    bid: stint.how === 'waiver' ? (stint.tx?.bid ?? 0) : null,
    pick: stint.pick ? { label: stint.pick.label, round: stint.pick.round, pickNo: stint.pick.pickNo } : null,
  };
}

function startedPtsAfter(season, rid, pid, fromWeek) {
  return round2(
    sum(
      season.playerWeeks.get(rid).filter((x) => x.pid === pid && x.started && x.week >= fromWeek),
      (x) => x.pts,
    ),
  );
}

function describeTrade(season, t, rid) {
  const name = (pid) => season.nfl.player(pid).name;
  const sides = t.rosterIds.map((id) => {
    const received = t.adds.filter((a) => a.rosterId === id).map((a) => a.pid);
    return {
      rosterId: id,
      teamName: season.teams.get(id)?.teamName,
      received: received.map((pid) => ({
        pid,
        name: name(pid),
        startedPtsAfter: startedPtsAfter(season, id, pid, t.week),
      })),
    };
  });
  for (const s of sides) s.total = round2(sum(s.received, (r) => r.startedPtsAfter));
  const mine = sides.find((s) => s.rosterId === rid);
  const theirs = sides.filter((s) => s.rosterId !== rid);
  const theirBest = Math.max(0, ...theirs.map((s) => s.total));
  return { week: t.week, sides, verdict: mine.total > theirBest ? 'won' : mine.total < theirBest ? 'lost' : 'even' };
}

// Games missed while on your roster: his NFL team played, he didn't.
// Only players who were on an NFL roster this season count, so retired
// legends and unsigned players don't show up as injured.
function analyzeInjuries(season, rid, allWeeks) {
  const { nfl, playerWeeks } = season;
  const seasonRows = (pid) => allWeeks.filter((w) => nfl.line(pid, w));
  const byPlayer = new Map();
  for (const x of playerWeeks.get(rid)) {
    if (isDefense(x.pid)) continue;
    const team = nfl.teamOf(x.pid, x.week);
    if (!team || !nfl.teamPlayed(team, x.week) || nfl.played(x.pid, x.week)) continue;
    if (!seasonRows(x.pid).length) continue;
    if (!byPlayer.has(x.pid)) byPlayer.set(x.pid, { pid: x.pid, weeks: [], wasStarter: 0 });
    const p = byPlayer.get(x.pid);
    p.weeks.push(x.week);
    if (x.started) p.wasStarter++;
  }
  const list = [...byPlayer.values()].map((p) => {
    const playedWeeks = allWeeks.filter((w) => nfl.played(p.pid, w));
    const avg = playedWeeks.length ? sum(playedWeeks, (w) => season.leaguePoints(p.pid, w)) / playedWeeks.length : 0;
    return {
      pid: p.pid,
      name: nfl.player(p.pid).name,
      position: nfl.player(p.pid).position,
      gamesMissed: p.weeks.length,
      weeks: p.weeks,
      startedWhileOut: p.wasStarter,
      gamesPlayed: playedWeeks.length,
      avg: round2(avg),
      pointsLost: round1(avg * p.weeks.length),
    };
  });
  list.sort((a, b) => b.pointsLost - a.pointsLost || b.gamesMissed - a.gamesMissed);
  return {
    gamesMissed: sum(list, (p) => p.gamesMissed),
    pointsLost: round1(sum(list, (p) => p.pointsLost)),
    players: list,
  };
}
