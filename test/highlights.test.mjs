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
  // "Jr." doesn't count as the last name
  const jr = { name: 'Marvin Harrison Jr.', season: '2025' };
  assert.ok(score(video({ title: 'Harrison 2025 highlights' }), jr) > score(video({ title: 'Jr. 2025 highlights' }), jr));
});
