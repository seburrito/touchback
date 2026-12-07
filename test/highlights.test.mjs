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
