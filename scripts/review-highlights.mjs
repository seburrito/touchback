#!/usr/bin/env node
// Builds a page for reviewing the highlight clips in data/highlights.json:
// one tile per clip of the newest season, with its YouTube thumbnail built
// in, the screens and managers that play it, a link to watch it, Keep and
// Swap buttons, and a swap list to copy. It's a single file with no outside
// requests but fonts, so it can be published as an artifact or opened
// locally. Players still waiting for a clip from that season are listed.
//
// Usage: node scripts/review-highlights.mjs [--league 1215332909943107584] [--out .cache/review/index.html]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildStory } from '../src/story/engine.js';
import { computeWrap } from '../src/stats/index.js';
import { ROOT } from './lib/fetch-json.mjs';
import { loadSeason } from './lib/load-season.mjs';
import { PLAN_LEAGUE_ID } from './lib/plan-example.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const out = join(ROOT, opt('out', '.cache/review/index.html'));
const { season } = await loadSeason(opt('league', PLAN_LEAGUE_ID));
const def = JSON.parse(await readFile(`${ROOT}/src/story/story.json`, 'utf8'));
const data = JSON.parse(await readFile(`${ROOT}/data/highlights.json`, 'utf8'));
const clipSeason = Math.max(...Object.values(data.players).map((c) => Number(c.season) || 0));

// pid → [{ where, manager }]
const uses = new Map();
for (const rid of season.rosterIds) {
  const story = buildStory(def, computeWrap(season, rid));
  const manager = season.teams.get(rid).username;
  for (const s of story.screens) {
    if (!s.clip) continue;
    const chapter = story.chapters[s.chapterIndex]?.title ?? s.chapterId;
    const where = s.type === 'reel' ? `${chapter}: your #1 reel` : s.kicker ? `${chapter}: ${s.kicker}` : chapter;
    if (!uses.has(s.clip)) uses.set(s.clip, []);
    uses.get(s.clip).push({ where, manager });
  }
}

// Picks worth a second look, and why.
function noteFor(c) {
  if (c.look) return c.look; // a note from whoever looked at it
  const last = c.name.toLowerCase().split(' ').filter((w) => !/^(jr|sr|ii|iii|iv)\.?$/.test(w)).pop();
  if (c.title && !c.title.toLowerCase().includes(last)) return "The title doesn't name him: check he's in it.";
  if (!c.vertical) return 'Not a Short: a longer, horizontal clip.';
  if (c.seconds != null && c.seconds < 10) return `Only ${c.seconds} seconds; it loops.`;
  return null;
}

async function thumb(id) {
  const res = await fetch(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`);
  if (!res.ok) return null;
  return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}

const clips = [];
const pending = [];
for (const [pid, c] of Object.entries(data.players)) {
  if (Number(c.season) !== clipSeason) {
    pending.push(c.name);
    continue;
  }
  const p = season.nfl.player(pid);
  const note = noteFor(c);
  const byWhere = new Map();
  for (const u of uses.get(pid) ?? []) {
    if (!byWhere.has(u.where)) byWhere.set(u.where, []);
    byWhere.get(u.where).push(u.manager);
  }
  clips.push({
    pid,
    name: c.name,
    meta: [p?.position, p?.nflTeam].filter(Boolean).join(' · '),
    videoId: c.videoId,
    title: c.title ?? null,
    channel: c.channel ?? null,
    source: c.source ?? null,
    seconds: c.seconds ?? null,
    vertical: Boolean(c.vertical),
    start: c.start ?? 0,
    note: c.videoId ? note : null,
    uses: [...byWhere].map(([where, managers]) => ({ where, managers })),
    thumb: c.videoId ? await thumb(c.videoId) : null,
  });
}
clips.sort((a, b) => a.name.localeCompare(b.name));
pending.sort((a, b) => a.localeCompare(b));

const json = JSON.stringify({ season: clipSeason, clips, pending }).replace(/</g, '\\u003c');
const template = await readFile(join(ROOT, 'scripts/lib/review-highlights.html'), 'utf8');
const html = template
  .replace('__LEAGUE__', () => `${season.league.name} ${season.league.season}`.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`))
  .replace('__DATA__', () => json);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
const withClip = clips.filter((c) => c.videoId).length;
console.log(`${clipSeason}: ${clips.length} players, ${pending.length} pending, ${withClip} clips, ${clips.filter((c) => c.thumb).length} thumbnails, ${clips.filter((c) => c.note).length} notes, ${(html.length / 1e6).toFixed(2)} MB`);
