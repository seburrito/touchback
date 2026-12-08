// Run with: npm test
// How the highlight finder ranks YouTube results (no network here).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { score, sourceOf } from '../scripts/find-highlights.mjs';

const player = { name: 'Drake Maye', season: '2025' };
const video = (over) => ({ title: 'Drake Maye 2025 Season Highlights', channel: 'NFL', published: '2026-01-10T00:00:00Z', seconds: 420, ...over });

test('sources: official, then broadcasters, then fans', () => {
  assert.equal(sourceOf('NFL'), 'official');
  assert.equal(sourceOf('New England Patriots'), 'official');
  assert.equal(sourceOf('CBS Sports'), 'broadcaster');
  assert.equal(sourceOf('Curtain Call Replays'), 'fan');
  assert.ok(score(video(), player) > score(video({ channel: 'CBS Sports' }), player));
  assert.ok(score(video({ channel: 'CBS Sports' }), player) > score(video({ channel: 'Curtain Call Replays' }), player));
});

test('score: the player, the season, short cuts; not full games or talk', () => {
  const base = score(video({ channel: 'Fan' }), player);
  assert.ok(base > score(video({ channel: 'Fan', title: 'Patriots 2025 highlights' }), player));
  assert.ok(base > score(video({ channel: 'Fan', published: '2024-01-10T00:00:00Z', title: 'Drake Maye highlights' }), player));
  assert.ok(base > score(video({ channel: 'Fan', seconds: 2400 }), player));
  assert.ok(score(video({ channel: 'Fan', title: 'Drake Maye 2025 press conference' }), player) < base - 20);
  // plays beat who uploaded it
  const lamb = { name: 'CeeDee Lamb', season: '2025' };
  const fan = score(video({ channel: 'Curtain Call Replays', title: 'CeeDee Lamb Week 4 Highlights vs Texans | Every Target and Catch' }), lamb);
  assert.ok(fan > score(video({ channel: 'FOX Sports', title: 'CeeDee Lamb was not happy #football #nfl' }), lamb));
  assert.ok(fan > score(video({ channel: 'Dallas Cowboys', title: 'CeeDee and GP3 | @AmericanAirlines #DallasCowboys' }), lamb));
  assert.ok(fan > score(video({ channel: 'ForFor', title: 'CeeDee Lamb was fined $30,000 FOR THIS BLOCK!' }), lamb));
  // another season's footage
  assert.ok(base > score(video({ channel: 'Fan', title: 'Drake Maye Early Season Highlights | 2026 Season' }), player) + 30);
  assert.ok(base > score(video({ channel: 'Fan', title: 'Drake Maye Week 12 Highlights', published: '2026-11-25T00:00:00Z' }), player) + 30);
  assert.equal(score(video({ channel: 'Fan', title: 'Drake Maye 2025-2026 Highlights' }), player), base);
  assert.equal(score(video({ channel: 'Fan', title: 'Drake Maye 2025 – 26 Highlights' }), player), base);
  assert.ok(base > score(video({ channel: 'Fan', title: 'Drake Maye 2024-2025 Highlights' }), player) + 30);
  assert.ok(base > score(video({ channel: 'Fan', title: 'Drake Maye Ultimate Highlights', published: '2017-09-22T00:00:00Z' }), player) + 40);
  assert.ok(base > score(video({ channel: 'Fan', title: 'Drake Maye 2025 North Carolina College Highlights' }), player) + 20);
  // "Jr." doesn't count as the last name
  const jr = { name: 'Marvin Harrison Jr.', season: '2025' };
  assert.ok(score(video({ title: 'Harrison 2025 highlights' }), jr) > score(video({ title: 'Jr. 2025 highlights' }), jr));
});

test('score: a Short of a play first', () => {
  const p = { name: 'Drake Maye', season: 2026 };
  const v = (over) => video({ published: '2026-10-12T00:00:00Z', ...over });
  const short = score(v({ channel: 'Fan', title: 'Drake Maye 45-yard touchdown pass', seconds: 34, vertical: true }), p);
  const reel = score(v({ channel: 'NFL', title: 'Drake Maye 2026 Season Highlights', seconds: 420 }), p);
  assert.ok(short > reel);
  assert.ok(short > score(v({ channel: 'Fan', title: 'Drake Maye 45-yard touchdown pass', seconds: 34, vertical: false }), p));
  // a Short that isn't a play still loses to a reel of plays
  assert.ok(reel > score(v({ channel: 'Fan', title: 'Drake Maye reacts to the win', seconds: 30, vertical: true }), p));
  // last season's footage is out
  assert.equal(score(v({ published: '2026-01-10T00:00:00Z', seconds: 34, vertical: true }), p), -100);
});

test('score: not on the wrong end of the play, not a video game', () => {
  const p = (name) => ({ name, season: 2026 });
  const v = (title) => video({ channel: 'Fan', title, published: '2026-10-12T00:00:00Z', seconds: 20, vertical: true });
  assert.ok(score(v('Sam Darnold 40-yard touchdown pass'), p('Sam Darnold')) > score(v('Kain Medrano picks off Sam Darnold for a PICK SIX!'), p('Sam Darnold')) + 30);
  assert.ok(score(v('Saquon Barkley 60-yard touchdown run'), p('Saquon Barkley')) > score(v('Sonny Styles Ran Through Saquon Barkley for His First NFL Sack'), p('Saquon Barkley')) + 30);
  assert.ok(score(v('Seattle Seahawks defense sack Dak Prescott'), p('Seattle Seahawks')) > score(v('Dak Prescott carves up the Seattle Seahawks defense'), p('Seattle Seahawks')) + 30);
  assert.ok(score(v('Joe Burrow touchdown pass'), p('Joe Burrow')) > score(v("Joe Burrow's Brutal Day vs. the Browns: 5 Sacks, Pulled for Flacco"), p('Joe Burrow')) + 30);
  assert.equal(score(v("De'Von Achane's 51-Yard Receiving Touchdown! | Madden 27"), p("De'Von Achane")), -100);
  assert.ok(score(v('Sam Darnold 40-yard touchdown pass'), p('Sam Darnold')) > score(v('All of Sam Darnold’s sacks have open receivers! #shorts'), p('Sam Darnold')) + 30);
  assert.ok(score(v('Seattle Seahawks defense sack Dak Prescott'), p('Seattle Seahawks')) > score(v('Cowboys vs Seattle Seahawks | Monday Night Highlights - Defense is Terrible'), p('Seattle Seahawks')) + 30);
  assert.ok(score(v("De'Von Achane 51-yard touchdown"), p("De'Von Achane")) > score(v("De'Von Achane will miss the rest of the season with a torn ACL"), p("De'Von Achane")) + 30);
  // a title that doesn't name him could be anyone
  assert.equal(score(v('Faster than fast, quick than quick #highlights'), p("De'Von Achane")), -100);
  // his own sack, or a pass to him, is fine
  assert.ok(score(v('Joe Burrow LOBS it to Tee Higgins for a 31 yard TOUCHDOWN'), p('Tee Higgins')) > 50);
});

test('score: video games, in the title or the channel name', () => {
  const p = { name: "De'Von Achane", season: 2026 };
  const v = (title, channel = 'Fan') => video({ channel, title, published: '2026-10-12T00:00:00Z', seconds: 20, vertical: true });
  assert.ok(score(v("De'Von Achane 51-yard touchdown"), p) > 50);
  assert.equal(score(v("De'Von Achane is too fast in madden26"), p), -100);
  assert.equal(score(v("De'Von Achane 99 yard TD 🎮"), p), -100);
  assert.equal(score(v("De'Von Achane 99 yard TD", 'Brody Gaming'), p), -100);
  assert.equal(score(v("De'Von Achane 99 yard TD", 'Madden27 Clips'), p), -100);
  assert.equal(score(v('ACHANE! Schon der DRITTE Touchdown 🚀', 'ProcoGaming'), p), -100);
  assert.equal(score(v("De'Von Achane house call in Ultimate Team"), p), -100);
});

test("score: a defense's clip, not the other side's defense", () => {
  const sea = { name: 'Seattle Seahawks', season: 2026, position: 'DEF' };
  const v = (title) => video({ channel: 'NFL on FOX', title, published: '2026-10-12T00:00:00Z', seconds: 14, vertical: true });
  assert.ok(score(v('What a catch by Julian Love for the Seahawks INT!'), sea) > 50);
  assert.ok(score(v('Seahawks defense forces a fumble'), sea) > 50);
  assert.ok(score(v('9 SACKS! 49ers Defense Takes Over vs Seahawks 🔥'), sea) < 50);
  // the rule is a defense's: a receiver beats the other side's defense
  assert.ok(score(v('Jaxon Smith-Njigba torches the Cowboys defense for a 60 yard touchdown'), { name: 'Jaxon Smith-Njigba', season: 2026 }) > 50);
});

test('score: a defense named only as the opponent; clips too short to show a play', () => {
  const sea = { name: 'Seattle Seahawks', season: 2026, position: 'DEF' };
  const v = (title, seconds = 20) => video({ channel: 'Fan', title, published: '2026-10-12T00:00:00Z', seconds, vertical: true });
  assert.ok(score(v('Seahawks pick six! Seattle defense scores'), sea) > score(v('Halton’s Unbelievable Defensive Touchdown vs Seahawks'), sea) + 30);
  assert.ok(score(v('Seattle Seahawks sack Dak Prescott'), sea) > score(v('Cowboys sack Geno at Seattle Seahawks'), sea) + 30);
  const achane = { name: "De'Von Achane", season: 2026 };
  assert.ok(score(v("De'Von Achane 51-yard touchdown", 20), achane) > score(v("De'Von Achane 51-yard touchdown", 6), achane) + 30);
});

test('score: not a career reel, not a reaction channel', () => {
  const p = { name: 'Keenan Allen', season: 2026 };
  const v = (title, channel = 'Fan') => video({ channel, title, published: '2026-10-12T00:00:00Z', seconds: 40, vertical: true });
  assert.ok(score(v('Keenan Allen “The Puppet Master” Career Highlights'), p) < 50);
  assert.ok(score(v('Keenan Allen 30-yard touchdown catch'), p) > score(v('Keenan Allen 30-yard touchdown catch', 'DonCollion Reacts'), p) + 30);
});
