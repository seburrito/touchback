#!/usr/bin/env node
// Prints one manager's Wrap numbers for a league season, chapter by chapter.
// For the PLAN.md example (seborrito, league 1215332909943107584) it also
// compares the numbers with the example values in PLAN.md, and for every
// league it checks the bracket reading behind the final standings.
//
// Usage: node scripts/print-stats.mjs [--user seborrito] [--league 1215332909943107584]
//                                     [--refresh] [--json]

import { fmt, fmtMoney, fmtPct, fmtPts, fmtRecord, ordinal } from '../src/format.js';
import { computeWrap, findRosterId } from '../src/stats/index.js';
import { loadSeason } from './lib/load-season.mjs';
import { PLAN_CHECKS, PLAN_LEAGUE_ID, PLAN_USERNAME } from './lib/plan-example.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const username = opt('user', PLAN_USERNAME);
const leagueId = opt('league', PLAN_LEAGUE_ID);

const bold = (s) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);
const green = (s) => (process.stdout.isTTY ? `\x1b[32m${s}\x1b[0m` : s);
const red = (s) => (process.stdout.isTTY ? `\x1b[31m${s}\x1b[0m` : s);
const ok = (pass) => (pass ? green('✓') : red('✗'));
const h = (title) => console.log(`\n${bold(title)}`);
const line = (...parts) => console.log(`  ${parts.join(' ')}`);
const stakes = (places, prefix = '') => (places ? ` (${prefix}${places.map(ordinal).join('/')})` : '');
const rankOf = (r) => `${ordinal(r.rank)} of ${r.of}`;
const howLabel = (acq) => {
  if (!acq) return '?';
  if (acq.how === 'draft') return `drafted at ${acq.pick?.label}`;
  if (acq.how === 'waiver') return `waiver claim in week ${acq.week} for ${fmtMoney(acq.bid ?? 0)}`;
  if (acq.how === 'free_agent') return `free-agent pickup in week ${acq.week}`;
  if (acq.how === 'trade') return `traded for in week ${acq.week}`;
  return 'other';
};

async function main() {
  const { season, sleeper } = await loadSeason(leagueId, { refresh: args.includes('--refresh') });
  const user = await sleeper.getUser(username);
  const rid = findRosterId(season, { userId: user?.user_id, username });
  if (!rid) throw new Error(`${username} has no team in league ${leagueId}`);
  const wrap = computeWrap(season, rid);
  if (args.includes('--json')) {
    console.log(JSON.stringify(wrap, (k, v) => (k === 'startLog' ? undefined : v), 2));
    return;
  }
  const c = wrap.chapters;
  let failures = 0;

  console.log(bold(`${wrap.league.name} ${wrap.league.season} · ${wrap.me.teamName} (${wrap.me.username})`));
  if (season.nfl.unscoredKeys.length) {
    console.log(red(`  Note: this league scores stats the NFL file lacks: ${season.nfl.unscoredKeys.join(', ')}`));
  }

  // ---- PLAN.md example values --------------------------------------------------
  if (leagueId === PLAN_LEAGUE_ID && username.toLowerCase() === PLAN_USERNAME) {
    h('Checks against the example values in PLAN.md');
    for (const check of PLAN_CHECKS) {
      const actual = check.actual(c);
      const pass = actual === check.expected;
      if (!pass) failures++;
      line(ok(pass), `${check.label}:`.padEnd(34), String(actual).padEnd(28), pass ? '' : `(PLAN.md: ${check.expected})`);
    }
  }

  // ---- Bracket reading ----------------------------------------------------------
  h('Final standings from the brackets (check against Sleeper)');
  const places = [...season.places.values()].sort((a, b) => a - b);
  const complete = places.length === season.league.numTeams && places.every((p, i) => p === i + 1);
  const champ = c.awards.champion;
  const recordsMatch = season.rosterIds.every((id) => {
    const a = season.games.filter((g) => g.kind === 'regular' && (g.a === id || g.b === id));
    const wins = a.filter((g) => g.winner === id).length;
    return wins === season.teams.get(id).record.wins;
  });
  if (!complete || champ.matchesSleeper === false || !recordsMatch) failures++;
  line(ok(complete), `Every place from 1 to ${season.league.numTeams} assigned exactly once`);
  line(ok(champ.matchesSleeper !== false), `Champion matches Sleeper's league winner (roster ${season.league.championRosterId})`);
  line(ok(recordsMatch), 'Weekly results add up to Sleeper\'s W–L records');
  line(' ', `Losers bracket read as a ${season.league.toiletBowl ? 'toilet bowl (losers advance)' : 'consolation bracket (winners advance)'}`);
  console.log();
  line('Place  Team'.padEnd(36), 'Record  Reg.  Bracket games');
  for (const row of c.awards.finalStandings) {
    const games = [...season.winnersGames, ...season.losersGames]
      .filter((g) => g.t1 === row.rosterId || g.t2 === row.rosterId)
      .sort((a, b) => a.round - b.round)
      .map((g) => {
        const mine = g.t1 === row.rosterId ? g.t1Points : g.t2Points;
        const theirs = g.t1 === row.rosterId ? g.t2Points : g.t1Points;
        const tag = g.side === 'winners' ? 'P' : season.league.toiletBowl ? 'T' : 'C';
        return `${tag}${g.round} ${mine > theirs ? 'W' : 'L'} ${fmtPts(mine)}–${fmtPts(theirs)}${stakes(g.placesAtStake)}`;
      });
    const bye = season.winnersGames.some((g) => g.t1 === row.rosterId || g.t2 === row.rosterId) &&
      !games.some((g) => g.startsWith('P1')) ? ['P1 bye'] : [];
    line(
      `${String(row.place).padStart(2)}.   ${row.teamName}`.padEnd(36),
      fmtRecord(row.record).padEnd(7),
      ordinal(row.regularSeasonRank).padEnd(5),
      [...bye, ...games].join(' · '),
    );
  }

  // ---- Chapters ------------------------------------------------------------------
  h('1 Kickoff');
  line(`Get ready, ${c.kickoff.managerName}. ${c.kickoff.managers} managers, ${c.kickoff.weeks} weeks, ${fmt(c.kickoff.regularSeasonPoints)} regular-season points.`);

  h('2 Draft day');
  if (c.draftDay.available) {
    const d = c.draftDay;
    line(`First pick ${d.pick.label}: ${d.player.name} (${d.player.position}). ${fmtPts(d.startedPts)} points for you in ${d.starts} starts.`);
    line(`Drafted as ${d.player.position}${d.value.posDraftRank}, finished ${d.player.position}${d.value.posFinishRank}.`);
  }

  h('3 Points scored (regular season)');
  const p = c.pointsScored;
  line(`${fmtPts(p.value)} points: ${rankOf(p)}, ${fmtPts(p.vsAverage)} vs. the league average of ${fmtPts(p.leagueAverage)} [copy: ${p.variant}]`);

  h('4 Roster age (nice to have)');
  if (c.rosterAge.value) line(`Starters averaged ${fmt(c.rosterAge.value, 1)} years: ${ordinal(c.rosterAge.rank)} youngest of ${c.rosterAge.of} (league ${fmt(c.rosterAge.leagueAverage, 1)}). Oldest: ${c.rosterAge.oldest.name} (${c.rosterAge.oldest.age}), youngest: ${c.rosterAge.youngest.name} (${c.rosterAge.youngest.age}).`);

  h('5 Points by position (nice to have)');
  line(`${c.pointsByPosition.playersWhoScored} players scored for you.`);
  for (const r of c.pointsByPosition.positions) line(`  ${r.position.padEnd(4)} ${fmtPts(r.pts).padStart(6)} (${fmtPct(r.share)})  best: ${r.best?.name} ${fmtPts(r.best?.pts)}`);

  h('6 Manager job');
  const j = c.managerJob;
  const jobValue = (t) => (t.measure === 'pickupShare' ? fmtPct(t.value) : fmt(t.value, t.value % 1 ? 1 : 0));
  line(`${j.title}: ${jobValue(j)} ${j.label}, ${ordinal(j.rank)} of ${j.of} (league average ${fmt(j.leagueAverage, 1)}). Runners-up: ${j.runnersUp.map((r) => r.title).join(', ') || '–'}`);
  line('All managers:');
  for (const id of season.rosterIds) {
    const t = computeWrap(season, id).chapters.managerJob;
    line(`  ${season.teams.get(id).teamName.padEnd(28)} ${t.title.padEnd(24)} ${jobValue(t)} ${t.label} (${ordinal(t.rank)})`);
  }

  h('7 Big games (the MVP countdown: best single game per player, all 17 weeks)');
  line(`${c.bigGames.playersStarted} players started for you, ${c.bigGames.starts} starts in all.`);
  for (const m of c.bigGames.countdown) {
    const facts = {
      decided: `without him you'd have lost by ${fmtPts(m.wouldHaveLostBy)}`,
      bracket: `came in the ${m.game.kind === 'playoff' ? 'playoff' : m.game.kind === 'toilet' ? 'toilet-bowl' : 'consolation'} game for ${m.game.bracket?.placesAtStake?.map(ordinal).join('/')}, and you won it`,
      leagueRank: `${ordinal(m.leagueRankThisWeek.rank)} best of ${m.leagueRankThisWeek.of} starters in the league that week`,
      acquired: howLabel(m.acquired),
      share: `${fmtPct(m.shareOfTeam)} of your points that week`,
    };
    line(`  #${m.rank} ${m.name} (${m.position}), week ${m.week} vs. ${m.nflOpponent}: ${fmtPts(m.pts)}. ${m.game.result} ${fmtPts(m.game.pts)}–${fmtPts(m.game.oppPts)} vs. ${m.game.opponent.teamName}. Fact: ${facts[m.fact]}`);
  }
  line(`Top 5: ${c.bigGames.top5.map((m) => `${m.rank}. ${m.name} wk ${m.week} ${fmtPts(m.pts)}`).join(' · ')}`);

  h('8 Draft class');
  line(`You drafted ${c.draftClass.picks} players.`);
  for (const r of c.draftClass.rows) {
    line(`  ${r.pick.label.padEnd(6)} ${r.player.name.padEnd(22)} ${String(r.player.position).padEnd(4)} drafted ${r.player.position}${r.posDraftRank}, finished ${r.player.position}${r.posFinishRank}`.padEnd(70), `${fmtPts(r.startedPts).padStart(6)} for you${r.stillOnTeam ? '' : ', gone'}`);
  }
  const st = c.draftClass.steal;
  const bu = c.draftClass.bust;
  if (st) line(`Steal: ${st.player.name} at ${st.pick.label}, drafted ${st.player.position}${st.posDraftRank}, finished ${st.player.position}${st.posFinishRank}.`);
  if (bu) line(`Bust: ${bu.player.name} at ${bu.pick.label}, drafted ${bu.player.position}${bu.posDraftRank}, finished ${bu.player.position}${bu.posFinishRank}.`);

  h('9 Bench points (regular season)');
  const b = c.bench;
  line(`${fmtPts(b.points)} points left on the bench (${ordinal(b.pointsRank.rank)} most): ${fmt(b.efficiency, 1)}% efficiency, ${rankOf(b.efficiencyRank)} [copy: ${b.variant}]`);
  line(`Cost you most from the bench: ${b.culprits.map((x) => `${x.name} ${fmtPts(x.pts)}`).join(' · ')}`);
  if (b.worstCall) {
    const w = b.worstCall;
    line(`Worst call: week ${w.week}, ${w.started.name} (${fmtPts(w.started.pts)}) started over ${w.benched.name} (${fmtPts(w.benched.pts)}): ${fmtPts(w.diff)} points${w.costTheGame ? ', and it cost you the game' : ''}.`);
  }
  line(`Losses your best lineup would have won: ${b.lineupLosses.map((l) => `week ${l.week} (${fmtPts(l.pts)}, best ${fmtPts(l.best)}, opp. ${fmtPts(l.oppPts)})`).join(' · ') || 'none'}`);

  h('10 Injury report');
  const inj = c.injuries;
  if (inj.gamesMissed) {
    line(`Your players missed ${inj.gamesMissed} games, about ${fmtPts(inj.pointsLost)} points at their averages (${ordinal(inj.rank.rank)} most in the league).`);
    line(`Most costly: ${inj.worst.name}, ${inj.worst.gamesMissed} games (weeks ${inj.worst.weeks.join(', ')}), about ${fmtPts(inj.worst.pointsLost)} points at his ${fmtPts(inj.worst.avg)} average.`);
    for (const x of inj.full) line(`  ${x.name.padEnd(22)} ${String(x.gamesMissed).padStart(2)} games, ~${fmtPts(x.pointsLost)} pts`);
  } else line('No missed games: fallback screen.');

  h('11 Waiver wire');
  const ww = c.waiverWire;
  if (ww.pickups) {
    line(`${ww.pickups} pickups (${ordinal(ww.pickupsRank.rank)} most), ${fmtMoney(ww.faabSpent)} of ${fmtMoney(ww.faabBudget)} FAAB spent (winning bids add up to ${fmtMoney(ww.winningBids)}).`);
    if (ww.best) line(`Best pickup: ${ww.best.name} (${ww.best.position}), week ${ww.best.week} for ${fmtMoney(ww.best.bid)}: ${fmtPts(ww.best.startedPts)} points in ${ww.best.starts} starts.`);
    line(`Top 5: ${ww.top5.map((x) => `${x.name} ${fmtPts(x.startedPts)}`).join(' · ')}`);
    line(`Lost bids: ${ww.lostBids.length}. Most painful: ${ww.lostBids.slice(0, 3).map((x) => `${x.name} (you ${fmtMoney(x.bid)}, ${x.wentToName} ${fmtMoney(x.winningBid ?? 0)}, ${fmtPts(x.scoredForThem ?? 0)} pts for them)`).join(' · ')}`);
  } else line('No pickups: fallback screen.');

  h('12 Trades (nice to have)');
  if (c.trades.count) {
    for (const t of c.trades.list) {
      line(`Week ${t.week}: ${t.sides.map((s) => `${s.teamName} got ${s.received.map((r) => r.name).join(', ')} (${fmtPts(s.total)} pts started after)`).join(' / ')} → you ${t.verdict}`);
    }
  } else line('No trades: fallback screen.');

  h('13 Roster evolution');
  const ev = c.rosterEvolution;
  line(`${ev.draftedStillThere} of ${ev.draftedTotal} drafted players still on the team at the final whistle.`);
  line(`Your started points by source: ${Object.entries(ev.shareBySource).filter(([, v]) => v).map(([k, v]) => `${k} ${fmtPct(v)}`).join(', ')}`);
  line(`Net effect of your moves: pickups and trade-ins scored ${fmtPts(ev.netEffect.gained)} for you; players you let go scored ${fmtPts(ev.netEffect.lostToRivals)} for rivals (${fmtPts(ev.netEffect.totalAfterLeaving)} in total) → ${fmtPts(ev.netEffect.net)}.`);
  line(`Final roster: ${ev.finalRoster.map((x) => `${x.name} (${x.how})`).join(', ')}`);

  h('14 Best and worst weeks (nice to have)');
  const wk = c.weeks;
  line(`Best: week ${wk.best.week}, ${fmtPts(wk.best.pts)} (${ordinal(wk.best.rankThisWeek)} that week). Worst: week ${wk.worst.week}, ${fmtPts(wk.worst.pts)} (${ordinal(wk.worst.rankThisWeek)}).`);

  h('15 Luck (regular season)');
  const lk = c.luck;
  line(`${fmtPts(lk.pointsAgainst.value)} points against: ${ordinal(lk.pointsAgainst.rank)} most. All-play record ${lk.allPlay.wins}–${lk.allPlay.losses} instead of ${fmtRecord(lk.record)}.`);
  line(`Expected wins ${fmt(lk.expectedWins, 1)}, actual ${lk.record.wins}: luck ${fmt(lk.luck, 1)}, ${ordinal(lk.luckRank.rank)} luckiest of ${lk.luckRank.of} [copy: ${lk.variant}]`);

  h('16 Rivals (all games)');
  const rv = c.rivals;
  if (rv.nemesis) line(`Nemesis: ${rv.nemesis.opponent.teamName}, ${rv.nemesis.wins}–${rv.nemesis.losses} (${fmtPts(rv.nemesis.pf)}–${fmtPts(rv.nemesis.pa)})`);
  if (rv.favoriteVictim) line(`Favorite victim: ${rv.favoriteVictim.opponent.teamName}, ${rv.favoriteVictim.wins}–${rv.favoriteVictim.losses} (${fmtPts(rv.favoriteVictim.pf)}–${fmtPts(rv.favoriteVictim.pa)})`);
  const g = (x) => x && `week ${x.week} vs. ${x.opponent.teamName}, ${fmtPts(x.pts)}–${fmtPts(x.oppPts)}`;
  line(`Narrowest win: ${g(rv.narrowestWin) ?? '–'}`);
  line(`Narrowest loss: ${g(rv.narrowestLoss) ?? '–'}`);

  h('17 Final standing');
  const fs = c.finalStanding;
  line(`${ordinal(fs.regularSeasonRank)} after the regular season, ${fs.bracket}:`);
  for (const x of fs.path) {
    line(`  Round ${x.round} (week ${x.weeks.join('+')}): ${x.result} ${fmtPts(x.pts)}–${fmtPts(x.oppPts)} vs. ${x.opponent.teamName}${stakes(x.placesAtStake, 'game for ')}${x.side === 'losers' && fs.bracket === 'toilet-bowl' ? (x.advanced ? ' → moved on in the toilet bowl' : ' → escaped') : ''}`);
  }
  line(`Final place: ${ordinal(fs.place)} of ${fs.of} [copy: ${fs.variant}]`);

  h('19 Player card pack');
  line(`${c.playerCards.playersSuitedUp} players suited up. Cards #5 → #1:`);
  for (const card of [...c.playerCards.cards].reverse()) {
    line(`  #${card.rank} ${card.name} (${card.position}, ${card.nflTeam}): ${fmtPts(card.pts)} pts, ${card.starts} starts, ${fmtPts(card.ppg)} per start, ${ordinal(card.positionRank.rank)} of ${card.positionRank.of} ${card.position}s started in the league`);
  }

  h('22 Recap');
  const rc = c.recap;
  line(`Numbers: ${fmtRecord(rc.numbers.record)}, ${fmtPts(rc.numbers.pointsFor)} pts (${ordinal(rc.numbers.pointsRank)}), final place ${ordinal(rc.numbers.finalPlace)}, ${fmt(rc.numbers.efficiency, 1)}% efficiency`);
  line(`Moments: MVP ${rc.moments.topPlayer?.name}, best week ${rc.moments.bestWeek.week} (${fmtPts(rc.moments.bestWeek.pts)}), best pickup ${rc.moments.bestPickup?.name ?? '–'}, narrowest win week ${rc.moments.narrowestWin?.week ?? '–'}`);
  line(`Identity: ${rc.identity.job}`);

  h('23 League awards');
  const aw = c.awards;
  line(`Champion: ${aw.champion.teamName} (${fmtRecord(aw.champion.record)}), beat ${aw.champion.final?.opponent.teamName} ${fmtPts(aw.champion.final?.pts)}–${fmtPts(aw.champion.final?.oppPts)}`);
  line(`Toilet-bowl loser (last place): ${aw.lastPlace.teamName} (${fmtRecord(aw.lastPlace.record)})`);
  line(`Highest week: ${aw.highestWeek.teamName}, ${fmtPts(aw.highestWeek.pts)} in week ${aw.highestWeek.week}`);
  line(`Biggest blowout: ${aw.biggestBlowout.winner.teamName} over ${aw.biggestBlowout.loser.teamName} by ${fmtPts(aw.biggestBlowout.margin)} in week ${aw.biggestBlowout.week}`);
  line(`Bench king: ${aw.benchKing.teamName}, ${fmtPts(aw.benchKing.points)} points left on the bench`);
  line(`Unluckiest: ${aw.unluckiest.teamName}, ${aw.unluckiest.wins} wins but ${fmt(aw.unluckiest.expectedWins, 1)} expected`);
  line(`Most injured: ${aw.mostInjured.teamName}, ${aw.mostInjured.gamesMissed} games missed (~${fmtPts(aw.mostInjured.pointsLost)} pts)`);

  console.log();
  if (failures) {
    console.log(red(`${failures} check(s) failed.`));
    process.exitCode = 1;
  } else {
    console.log(green('All checks passed.'));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
