// The example values in PLAN.md ("Data" and "Chapters"): Braune Bestrafer
// (seborrito) in Arschteigrennen 2025. The stats step must reproduce them.
// Each check reads a value from the Wrap and says what PLAN.md expects.

import { fmt, fmtPts, fmtRecord, ordinal } from '../../src/format.js';

export const PLAN_LEAGUE_ID = '1215332909943107584';
export const PLAN_USERNAME = 'seborrito';

export const PLAN_CHECKS = [
  { label: 'Final place', expected: '13th of 14', actual: (c) => `${ordinal(c.finalStanding.place)} of ${c.finalStanding.of}` },
  { label: 'Final place came from', expected: 'toilet-bowl', actual: (c) => c.finalStanding.bracket },
  { label: 'Record', expected: '5–9', actual: (c) => fmtRecord(c.luck.record) },
  { label: 'Rank after the regular season', expected: '10th', actual: (c) => ordinal(c.finalStanding.regularSeasonRank) },
  { label: 'Points for', expected: '1,585.2', actual: (c) => fmtPts(c.pointsScored.value) },
  { label: 'Points for, rank', expected: '6th of 14', actual: (c) => `${ordinal(c.pointsScored.rank)} of ${c.pointsScored.of}` },
  { label: 'League average points', expected: '1,552.7', actual: (c) => fmtPts(c.pointsScored.leagueAverage) },
  { label: 'Above the league average', expected: '32', actual: (c) => fmt(c.pointsScored.vsAverage) },
  { label: 'Points against', expected: '1,614.7', actual: (c) => fmtPts(c.luck.pointsAgainst.value) },
  { label: 'Points against, rank (most)', expected: '2nd', actual: (c) => ordinal(c.luck.pointsAgainst.rank) },
  { label: 'Max possible points', expected: '1,793.0', actual: (c) => fmtPts(c.bench.points + c.pointsScored.value) },
  { label: 'Lineup efficiency', expected: '88.4%', actual: (c) => `${fmt(c.bench.efficiency, 1)}%` },
  { label: 'Lineup efficiency, rank', expected: '11th of 14', actual: (c) => `${ordinal(c.bench.efficiencyRank.rank)} of ${c.bench.efficiencyRank.of}` },
  { label: 'Points left on the bench', expected: '207.9', actual: (c) => fmtPts(c.bench.points) },
  { label: 'FAAB spent', expected: '$85 of $100', actual: (c) => `$${c.waiverWire.faabSpent} of $${c.waiverWire.faabBudget}` },
  { label: 'First pick', expected: 'Justin Jefferson at 1.06', actual: (c) => `${c.draftDay.player.name} at ${c.draftDay.pick.label}` },
  { label: 'Players drafted', expected: '16', actual: (c) => String(c.draftClass.picks) },
  { label: 'Champion', expected: 'GelbeRuam (11–3)', actual: (c) => `${c.awards.champion.teamName} (${fmtRecord(c.awards.champion.record)})` },
  { label: 'Beat in the final', expected: 'Klabusterbaereneater', actual: (c) => c.awards.champion.final?.opponent?.teamName },
  { label: 'Kickoff: managers', expected: '14', actual: (c) => String(c.kickoff.managers) },
  { label: 'Kickoff: weeks', expected: '17', actual: (c) => String(c.kickoff.weeks) },
  { label: 'Kickoff: regular-season points', expected: '21,737', actual: (c) => fmt(c.kickoff.regularSeasonPoints) },
];
