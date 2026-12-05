// League-wide pass: analyzes every team, so each user's numbers can be
// ranked, assigns every manager a job, and picks the league awards.

import { assignStadiums } from './stadium.js';
import { analyzeTeam } from './team.js';
import { maxBy, mean, minBy, round2, stdDev } from './util.js';

// Manager jobs (chapter 6). Each manager gets the job where they stand out
// most, measured in standard deviations from the league average. A job only
// counts if the manager is in the league's top 3 for it.
export const JOBS = [
  {
    id: 'day-trader',
    title: 'The Day Trader',
    measures: [{ key: 'moves', label: 'adds and drops', value: (a) => a.moves.addDropTransactions }],
  },
  {
    id: 'museum-curator',
    title: 'The Museum Curator',
    measures: [
      {
        key: 'fewestMoves',
        label: 'roster moves',
        value: (a) => -(a.moves.addDropTransactions + a.moves.trades.length),
        display: (v) => -v,
      },
    ],
  },
  {
    id: 'used-car-salesman',
    title: 'The Used-Car Salesman',
    measures: [{ key: 'trades', label: 'trades', value: (a) => a.moves.trades.length, minimum: 1 }],
  },
  {
    id: 'pickpocket',
    title: 'The Pickpocket',
    measures: [
      {
        key: 'pickupShare',
        label: 'share of your points from waiver pickups',
        value: (a) => (a.startedTotal ? (a.bySource.waiver + a.bySource.free_agent) / a.startedTotal : 0),
      },
    ],
  },
  {
    id: 'card-shark',
    title: 'The Card Shark',
    measures: [
      { key: 'maxBid', label: 'biggest FAAB bid', value: (a) => a.moves.maxBid, minimum: 1 },
      { key: 'swings', label: 'week-to-week swings (std. dev.)', value: (a) => a.weeklyStdDev },
    ],
  },
  {
    id: 'night-watchman',
    title: 'The Night Watchman',
    measures: [{ key: 'benchPoints', label: 'points left on the bench', value: (a) => a.bench.points }],
  },
  {
    id: 'talent-scout',
    title: 'The Talent Scout',
    measures: [{ key: 'draftedPoints', label: 'points from drafted players', value: (a) => a.bySource.draft }],
  },
  {
    id: 'getaway-driver',
    title: 'The Getaway Driver',
    measures: [{ key: 'closeWins', label: 'wins by fewer than 5 points', value: (a) => a.closeWins, minimum: 1 }],
  },
];

function assignJobs(analyses) {
  const ids = [...analyses.keys()];
  const candidates = new Map(ids.map((id) => [id, []]));
  for (const job of JOBS) {
    for (const m of job.measures) {
      const values = ids.map((id) => m.value(analyses.get(id)));
      const avg = mean(values);
      const sd = stdDev(values);
      if (!sd) continue;
      ids.forEach((id, i) => {
        const v = values[i];
        const rank = 1 + values.filter((o) => o > v).length;
        const shown = m.display ? m.display(v) : v;
        if (rank > 3 || (m.minimum != null && shown < m.minimum)) return;
        candidates.get(id).push({
          job: job.id,
          title: job.title,
          measure: m.key,
          label: m.label,
          value: round2(shown),
          leagueAverage: round2(m.display ? m.display(avg) : avg),
          rank,
          of: ids.length,
          z: round2((v - avg) / sd),
        });
      });
    }
  }
  const jobs = new Map();
  for (const id of ids) {
    const list = candidates.get(id).sort((a, b) => b.z - a.z);
    jobs.set(id, { ...(list[0] ?? fallbackJob(analyses.get(id), ids.length)), runnersUp: list.slice(1, 3) });
  }
  return jobs;
}

// Nobody is top 3 at anything: they are the steady hand in the middle.
function fallbackJob(a, of) {
  return {
    job: 'museum-curator',
    title: 'The Museum Curator',
    measure: 'fewestMoves',
    label: 'roster moves',
    value: a.moves.addDropTransactions + a.moves.trades.length,
    rank: null,
    of,
    z: 0,
    fallback: true,
  };
}

function pickAwards(season, analyses) {
  const all = [...analyses.values()];
  const byPlace = (p) => [...season.places.entries()].find(([, place]) => place === p)?.[0];
  const championId = byPlace(1);
  const lastId = byPlace(season.league.numTeams);
  const final = season.winnersGames.find((g) => g.placement === 1) ?? null;
  const toiletFinal = season.league.toiletBowl ? season.losersGames.find((g) => g.placement === 1) : null;

  const teamWeeks = all.flatMap((a) => a.weekly.map((w) => ({ rosterId: a.rosterId, week: w.week, pts: w.pts })));
  const blowout = maxBy(season.games.filter((g) => g.kind !== 'exhibition'), (g) => g.margin);
  const benchKing = maxBy(all, (a) => a.bench.points);
  const unluckiest = minBy(all, (a) => a.luck);
  const mostInjured = maxBy(all, (a) => a.injuries.pointsLost);

  return {
    champion: {
      rosterId: championId,
      record: season.teams.get(championId)?.record,
      final: final
        ? {
            opponent: final.winner === final.t1 ? final.t2 : final.t1,
            pts: final.winner === final.t1 ? final.t1Points : final.t2Points,
            oppPts: final.winner === final.t1 ? final.t2Points : final.t1Points,
            weeks: final.weeks,
          }
        : null,
      matchesSleeper: season.league.championRosterId ? season.league.championRosterId === championId : null,
    },
    lastPlace: {
      rosterId: lastId,
      record: season.teams.get(lastId)?.record,
      toiletBowl: season.league.toiletBowl,
      final: toiletFinal
        ? {
            opponent: toiletFinal.winner === toiletFinal.t1 ? toiletFinal.t2 : toiletFinal.t1,
            pts: toiletFinal.winner === toiletFinal.t1 ? toiletFinal.t1Points : toiletFinal.t2Points,
            oppPts: toiletFinal.winner === toiletFinal.t1 ? toiletFinal.t2Points : toiletFinal.t1Points,
          }
        : null,
    },
    highestWeek: maxBy(teamWeeks, (w) => w.pts),
    lowestWeek: minBy(teamWeeks, (w) => w.pts),
    biggestBlowout: blowout && {
      week: blowout.week,
      kind: blowout.kind,
      winner: blowout.winner,
      loser: blowout.winner === blowout.a ? blowout.b : blowout.a,
      winnerPts: Math.max(blowout.aPts, blowout.bPts),
      loserPts: Math.min(blowout.aPts, blowout.bPts),
      margin: blowout.margin,
    },
    benchKing: { rosterId: benchKing.rosterId, points: benchKing.bench.points },
    unluckiest: {
      rosterId: unluckiest.rosterId,
      luck: unluckiest.luck,
      wins: unluckiest.team.record.wins,
      expectedWins: unluckiest.expectedWins,
      pointsAgainst: unluckiest.team.pointsAgainst,
    },
    mostInjured: {
      rosterId: mostInjured.rosterId,
      gamesMissed: mostInjured.injuries.gamesMissed,
      pointsLost: mostInjured.injuries.pointsLost,
      worst: mostInjured.injuries.players[0] ?? null,
    },
  };
}

export function analyzeLeague(season) {
  const analyses = new Map(season.rosterIds.map((id) => [id, analyzeTeam(season, id)]));
  return {
    analyses,
    jobs: assignJobs(analyses),
    awards: pickAwards(season, analyses),
    stadiums: assignStadiums(season, analyses),
  };
}
