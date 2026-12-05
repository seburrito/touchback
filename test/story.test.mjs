// Run with: npm test
// Unit tests for the story engine on a small made-up Wrap, plus a check that
// the real story.json resolves for every manager of the PLAN.md league
// (skipped when Sleeper can't be reached).

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { SCREEN_TYPES } from '../src/app/screens.js';
import { computeWrap } from '../src/stats/index.js';
import { buildStory, evalCondition, FORMATTERS, renderTemplate } from '../src/story/engine.js';
import { loadSeason } from '../scripts/lib/load-season.mjs';
import { PLAN_LEAGUE_ID } from '../scripts/lib/plan-example.mjs';

const storyJson = JSON.parse(await readFile(new URL('../src/story/story.json', import.meta.url), 'utf8'));

// ---- Formatters, conditions, templates ---------------------------------------

test('formatters', () => {
  const f = FORMATTERS;
  assert.equal(f.pts(1585.16), '1,585.2');
  assert.equal(f.int(21737.32), '21,737');
  assert.equal(f.num(3.14159, '2'), '3.14');
  assert.equal(f.pct(0.884), '88%');
  assert.equal(f.pct(0.8842, '1'), '88.4%');
  assert.equal(f.signed(12.4), '+12');
  assert.equal(f.signed(-3.25, '1'), '−3.3');
  assert.equal(f.signed(0), '0');
  assert.equal(f.vs(32.2), '32 above');
  assert.equal(f.vs(-12), '12 below');
  assert.equal(f.vs(0.3), 'right at');
  assert.equal(f.count(1, 'game'), '1 game');
  assert.equal(f.count(25, 'game'), '25 games');
  assert.equal(f.count(2, 'injury/injuries'), '2 injuries');
  assert.equal(f.place([13, 14]), '13th place');
  assert.equal(f.place(1), '1st place');
  assert.equal(f.list(['A']), 'A');
  assert.equal(f.list(['A', 'B', null, 'C']), 'A, B and C');
  assert.equal(f.or(null, 'FA'), 'FA');
  assert.equal(f.or('KC', 'FA'), 'KC');
  assert.equal(f.record({ wins: 5, losses: 9, ties: 0 }), '5–9');
  assert.equal(f.headshot('4046'), 'https://sleepercdn.com/content/nfl/players/4046.jpg');
  assert.equal(f.headshot('KC'), 'https://sleepercdn.com/images/team_logos/nfl/kc.png');
  assert.equal(f.headshot(''), '', 'an empty lineup slot has no picture');
  assert.equal(f.teamAvatar({ teamAvatarUrl: 'https://x/team.jpg', avatar: 'abc' }), 'https://x/team.jpg');
  assert.equal(f.teamAvatar({ teamAvatarUrl: null, avatar: 'abc' }), 'https://sleepercdn.com/avatars/thumbs/abc');
  assert.equal(f.teamAvatar({ avatar: null }), '', 'no picture: the screen shows the initial');
});

test('conditions', () => {
  const scopes = [{ n: 3, name: 'Kyle', on: true, off: false, list: [1, 2] }, { me: { place: 13 } }];
  const is = (src) => evalCondition(src, scopes);
  assert.equal(is(''), true);
  assert.equal(is(undefined), true);
  assert.equal(is(false), false);
  assert.equal(is('on'), true);
  assert.equal(is('!on'), false);
  assert.equal(is('nothing.here'), false);
  assert.equal(is('n == 3 && name == \'Kyle\''), true);
  assert.equal(is('n != 3 || me.place > 12'), true);
  assert.equal(is('n >= 3 && n <= 3 && n < 4 && n > 2'), true);
  assert.equal(is('off && (on || on)'), false);
  assert.equal(is('(off || on) && list.length == 2'), true);
  assert.equal(is('me.place == -1'), false);
  assert.throws(() => is('n = 3'), /Bad condition/);
});

test('templates: inner scopes win, missing values show as a dash', () => {
  const scopes = [{ name: 'Kyle' }, { name: 'outer', pts: 35.12, team: null }];
  const missing = [];
  assert.equal(renderTemplate('{name} scored {pts|pts}', scopes, missing), 'Kyle scored 35.1');
  assert.equal(renderTemplate('{team|or:FA}', scopes, missing), 'FA');
  assert.deepEqual(missing, []);
  assert.equal(renderTemplate('{nope} and {nope2|ordinal}', scopes, missing), '– and –');
  assert.deepEqual(missing, ['nope', 'nope2']);
  assert.throws(() => renderTemplate('{pts|shout}', scopes), /Unknown formatter/);
});

// ---- buildStory on a made-up Wrap --------------------------------------------

const wrap = {
  me: { username: 'tester', teamName: 'Testers' },
  league: { name: 'Test League', season: '2025' },
  chapters: {
    points: { value: 1585.16, rank: 6, tier: 'mid', vsAverage: 32.2 },
    games: {
      list: [
        { name: 'A', pts: 32.4, win: true },
        { name: 'B', pts: 30.1, win: false },
        { name: 'C', pts: 28, win: true },
      ],
    },
    standings: {
      rows: Array.from({ length: 8 }, (_, i) => ({ place: i + 1, team: `Team ${i + 1}`, me: i === 2 })),
    },
    empty: { count: 0 },
    bottom: {
      rows: Array.from({ length: 8 }, (_, i) => ({ place: i + 1, team: `Team ${i + 1}`, me: i === 6 })),
    },
  },
};

const story = {
  chapters: [
    {
      id: 'kickoff',
      n: 1,
      title: 'Kickoff',
      track: { title: 'Song', artist: 'Band' },
      screens: [{ type: 'teaser', headline: 'Get ready, {me.username}', gate: 'Tap to start', share: true }],
    },
    {
      id: 'points',
      n: 2,
      data: 'points',
      track: [
        { if: 'rank <= 3', title: 'Top', artist: 'X' },
        { title: 'Middle', artist: 'Y', spotify: 'abc123' },
      ],
      screens: [
        { type: 'teaser', headline: 'Points' },
        {
          type: 'stat',
          share: true,
          big: '{value|int}',
          variantBy: 'tier',
          variants: { mid: { kicker: 'Not bad' }, top: { kicker: 'Elite' } },
          body: [
            { if: 'rank == 1', text: 'Best in the league.' },
            { if: 'rank <= 7', text: '{rank|ordinal} of 8, {vsAverage|vs} average.' },
            { text: 'Rough.' },
          ],
          lines: [{ if: 'rank > 3', text: 'Line one' }, { if: 'rank > 10', text: 'Hidden' }, 'Always'],
        },
      ],
    },
    {
      id: 'games',
      n: 3,
      data: 'games',
      screens: [
        { type: 'countdown', each: 'list', reverse: true, kicker: '#{$number} of {$count}', headline: '{name}', big: '{pts|pts}', share: '$last' },
        { type: 'carousel', items: [{ title: 'one' }, { if: 'list.length > 5', title: 'skipped' }, { title: 'two', share: false }] },
      ],
    },
    {
      id: 'standings',
      n: 4,
      data: 'standings',
      screens: [
        {
          type: 'list',
          heading: 'Final standings',
          share: true,
          items: 'rows',
          item: { title: '{team}', value: '{place|ordinal}', highlight: 'me' },
          fullList: { title: 'All {rows.length} teams', items: 'rows', item: { title: '{team}' } },
        },
      ],
    },
    {
      id: 'empty',
      n: 5,
      data: 'empty',
      if: 'count > 0',
      screens: [{ type: 'stat', headline: 'You did it {count} times' }],
      fallback: [{ type: 'stat', headline: 'Nothing to see here' }],
    },
    { id: 'skipped', n: 6, data: 'empty', if: 'count > 0', screens: [{ type: 'stat', headline: 'never' }] },
    { id: 'disabled', n: 7, enabled: false, screens: [{ type: 'stat', headline: 'never' }] },
    { id: 'noData', n: 8, data: 'missingChapter', screens: [{ type: 'stat', headline: 'never' }] },
    {
      id: 'bottom',
      n: 10,
      data: 'bottom',
      screens: [
        { type: 'list', limit: 3, pin: true, items: 'rows', item: { title: '{team}', image: '{$item.team|lower}', highlight: 'me' } },
        { type: 'list', limit: 3, items: 'rows', item: { title: '{team}', highlight: 'me' } },
        {
          type: 'carousel',
          items: [
            {
              title: 'Recap',
              collage: { items: 'rows', limit: 2, item: { title: '{team}', image: '{place}.jpg' } },
              lists: [
                { title: 'Top', items: 'rows', limit: 2, item: { title: '{team}' } },
                { if: 'rows.length > 100', title: 'Never', items: 'rows', item: { title: '{team}' } },
              ],
              grid: [{ label: 'Teams', value: '{rows.length}' }, { if: 'rows.length > 100', label: 'Never', value: 'x' }],
            },
          ],
        },
        { type: 'crate', items: 'rows', item: { title: '{team}' } },
        { type: 'bracket', items: 'rows', item: { title: '{team}' } },
      ],
    },
    { id: 'end', n: 9, screens: [{ type: 'pack', headline: 'Open' }, { type: 'end', headline: 'That was {league.season}' }] },
  ],
};

const built = buildStory(story, wrap);
const byId = Object.fromEntries(built.screens.map((s) => [s.id, s]));

test('chapters: enabled ones play, a failed "if" uses the fallback or skips', () => {
  assert.deepEqual(built.chapters.map((c) => c.id), ['kickoff', 'points', 'games', 'standings', 'empty', 'bottom', 'end']);
  assert.deepEqual(built.missing, []);
  const empty = built.chapters.find((c) => c.id === 'empty');
  assert.equal(empty.fallback, true);
  assert.equal(byId['empty.1'].headline, 'Nothing to see here');
  // firstScreen and screenCount line up with the flat screen list.
  for (const [i, c] of built.chapters.entries()) {
    const own = built.screens.filter((s) => s.chapterIndex === i);
    assert.equal(own.length, c.screenCount);
    assert.equal(built.screens[c.firstScreen], own[0]);
  }
});

test('tracks: a single track or the first alternative that matches', () => {
  assert.deepEqual(built.chapters[0].track, { title: 'Song', artist: 'Band' });
  assert.deepEqual(built.chapters[1].track, { title: 'Middle', artist: 'Y', spotify: 'abc123' });
  assert.equal(built.chapters[2].track, null);
});

test('screens: kinds, gates and sharing', () => {
  const k = byId['kickoff.1'];
  assert.equal(k.headline, 'Get ready, tester');
  assert.equal(k.kind, 'teaser');
  assert.equal(k.gate, 'Tap to start');
  assert.equal(k.share, false, 'teasers never share');
  assert.equal(byId['points.1'].kind, 'teaser');
  assert.equal(byId['points.2'].kind, 'payoff');
  assert.equal(byId['points.2'].share, true);
  assert.equal(byId['games.4'].kind, 'interactive');
  assert.equal(byId['end.1'].kind, 'interactive');
  assert.equal(byId['end.2'].kind, 'payoff');
});

test('text: variants, alternatives and multi lines', () => {
  const s = byId['points.2'];
  assert.equal(s.big, '1,585');
  assert.equal(s.kicker, 'Not bad');
  assert.equal(s.body, '6th of 8, 32 above average.');
  assert.deepEqual(s.lines, ['Line one', 'Always']);
  assert.equal(s.variants, undefined, 'reserved keys are not copied');
});

test('each: one screen per entry, reversed, with $number/$count/$last', () => {
  const countdown = built.screens.filter((s) => s.chapterId === 'games' && s.type === 'countdown');
  assert.deepEqual(countdown.map((s) => s.headline), ['C', 'B', 'A']);
  assert.deepEqual(countdown.map((s) => s.kicker), ['#1 of 3', '#2 of 3', '#3 of 3']);
  assert.deepEqual(countdown.map((s) => s.share), [false, false, true]);
});

test('items: literal items with "if", list paths with limit, highlight and full list', () => {
  const carousel = byId['games.4'];
  assert.deepEqual(carousel.items.map((x) => x.title), ['one', 'two']);
  assert.equal(carousel.items[1].share, false);
  const list = byId['standings.1'];
  assert.equal(list.items.length, 5, 'lists show 5 rows by default');
  assert.deepEqual(list.items.map((x) => x.highlight), [false, false, true, false, false]);
  assert.equal(list.fullList.title, 'All 8 teams');
  assert.equal(list.fullList.items.length, 8);
  assert.equal(byId['end.2'].headline, 'That was 2025');
});

test('items: "n" numbers every entry, "pin" keeps you in a cut list, $item is the entry itself', () => {
  const pinned = byId['bottom.1'];
  assert.deepEqual(pinned.items.map((x) => x.n), [1, 2, 3, 7]);
  assert.deepEqual(pinned.items.map((x) => Boolean(x.pinned)), [false, false, false, true]);
  assert.equal(pinned.items[3].highlight, true);
  assert.equal(pinned.items[0].image, 'team 1');
  assert.equal(byId['bottom.2'].items.length, 3, 'without "pin" the cut is the cut');
});

test('literal items: collage, lists and grid cells with "if"', () => {
  const [card] = byId['bottom.3'].items;
  assert.deepEqual(card.collage.map((x) => x.image), ['1.jpg', '2.jpg']);
  assert.deepEqual(card.lists.map((l) => [l.title, l.items.map((x) => x.title)]), [['Top', ['Team 1', 'Team 2']]]);
  assert.deepEqual(card.grid, [{ label: 'Teams', value: '8' }]);
  assert.equal(byId['bottom.4'].kind, 'interactive', 'the crate');
  assert.equal(byId['bottom.5'].kind, 'interactive', 'the bracket');
  assert.equal(byId['bottom.5'].items.length, 8, 'only lists are cut to 5 by default');
});

test('missing values are reported with the screen they belong to', () => {
  const broken = { chapters: [{ id: 'x', screens: [{ type: 'stat', headline: '{me.nope}', items: 'nowhere' }] }] };
  const { missing } = buildStory(broken, wrap);
  assert.deepEqual(missing.sort(), ['x.1: {me.nope}', 'x.1: {nowhere}']);
});

// ---- The real story ----------------------------------------------------------

test('story.json only uses screen types the player can render', () => {
  const types = new Set();
  for (const ch of storyJson.chapters) [...(ch.screens ?? []), ...(ch.fallback ?? [])].forEach((s) => types.add(s.type));
  for (const t of types) assert.ok(SCREEN_TYPES.includes(t), `no renderer for "${t}"`);
});

let loaded = null;
try {
  loaded = await loadSeason(PLAN_LEAGUE_ID);
} catch (err) {
  loaded = { error: err };
}

test('every manager\'s story resolves with no missing values, all chapters on', { skip: loaded.error && `Sleeper not reachable: ${loaded.error.message}` }, () => {
  const all = structuredClone(storyJson);
  for (const ch of all.chapters) ch.enabled = true;
  for (const rid of loaded.season.rosterIds) {
    const w = computeWrap(loaded.season, rid);
    for (const def of [storyJson, all]) {
      const { chapters, screens, missing } = buildStory(def, w);
      assert.deepEqual(missing, [], `${w.me.username}: missing values`);
      assert.ok(chapters.length >= 10, `${w.me.username}: only ${chapters.length} chapters`);
      assert.equal(screens[0].gate != null, true, 'the story starts on the kickoff gate');
      assert.equal(screens.at(-1).type, 'end', 'the story ends on the end screen');
      assert.ok(screens.every((s) => s.kind !== 'teaser' || s.share === false), 'teasers never share');
    }
  }
});
