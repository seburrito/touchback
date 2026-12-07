#!/usr/bin/env node
// Finds a highlight clip on YouTube for every player who gets one in a
// league's stories (PLAN.md, "Video and music") and saves the picks to
// data/highlights-{season}.json for review.
//
// Who gets a clip is whatever story.json says: every screen with a "clip"
// field, for every manager in the league. Each player is searched once:
// players already in the file are kept unless you pass --refresh (or name
// them with --only). The search is "{player} {season} highlights" through
// the YouTube Data API. It prefers videos of plays (highlights, catches,
// touchdowns) from the season, short ones, and then official NFL and team
// channels over broadcasters over fan uploads.
//
// The NFL blocks most of its footage from playing on other websites, its
// own and the teams' uploads included, and fan uploads it has claimed,
// although the API calls them all embeddable. Only about a third of the
// results play. So each search asks for 50 results (it costs the same as
// 10), every pick is checked on YouTube's embed page first, and only videos
// that really play there are kept; if none does, a broader search without
// the season follows. Fan uploads are marked "source": "fan";
// --official-only skips them.
//
// Needs a YouTube Data API v3 key in YOUTUBE_API_KEY, in the environment or
// in .env (which git ignores). It goes in the X-Goog-Api-Key header, not the
// URL, so a key saved as a network secret for www.googleapis.com in a cloud
// environment works too: there, set YOUTUBE_API_KEY to any placeholder and
// the proxy puts in the real key. A search costs 100 of the 10,000 free
// daily units, so about 90 players a day.
//
// Usage: node scripts/find-highlights.mjs [--league 1215332909943107584]
//          [--refresh] [--only 6794,11564] [--official-only] [--dry-run]

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
const leagueId = opt('league', PLAN_LEAGUE_ID);
const only = new Set((opt('only', '') ?? '').split(',').filter(Boolean));
const refresh = args.includes('--refresh');
const dryRun = args.includes('--dry-run');
const officialOnly = args.includes('--official-only');

const API = 'https://www.googleapis.com/youtube/v3';

// Official channels: the league's and the 32 teams'.
const TEAMS = [
  'Arizona Cardinals', 'Atlanta Falcons', 'Baltimore Ravens', 'Buffalo Bills', 'Carolina Panthers', 'Chicago Bears',
  'Cincinnati Bengals', 'Cleveland Browns', 'Dallas Cowboys', 'Denver Broncos', 'Detroit Lions', 'Green Bay Packers',
  'Houston Texans', 'Indianapolis Colts', 'Jacksonville Jaguars', 'Kansas City Chiefs', 'Las Vegas Raiders',
  'Los Angeles Chargers', 'Los Angeles Rams', 'Miami Dolphins', 'Minnesota Vikings', 'New England Patriots',
  'New Orleans Saints', 'New York Giants', 'New York Jets', 'Philadelphia Eagles', 'Pittsburgh Steelers',
  'San Francisco 49ers', 'Seattle Seahawks', 'Tampa Bay Buccaneers', 'Tennessee Titans', 'Washington Commanders',
];
const OFFICIAL = new Set(['nfl', 'nfl films', 'nfl network', ...TEAMS.map((t) => t.toLowerCase())]);
const BROADCASTERS = new Set(['cbs sports', 'nfl on cbs', 'fox sports', 'nfl on fox', 'espn', 'nbc sports', 'prime video sport', 'nfl on prime video']);
// 'official', 'broadcaster' or 'fan'
export const sourceOf = (channel) => {
  const c = String(channel).toLowerCase().trim();
  return OFFICIAL.has(c) ? 'official' : BROADCASTERS.has(c) ? 'broadcaster' : 'fan';
};

// Does the video really play when embedded on another site? YouTube's
// embed page says so in its player status: OK, or UNPLAYABLE ("blocked it
// from display on this website"), LOGIN_REQUIRED, ERROR.
export async function playsEmbedded(videoId) {
  const res = await fetch(`https://www.youtube.com/embed/${videoId}`, { headers: { referer: 'https://touchback.example/' } });
  const html = await res.text();
  return /\\?"status\\?":\\?"OK/.test(html);
}

async function apiKey() {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY;
  try {
    const env = await readFile(join(ROOT, '.env'), 'utf8');
    return env.match(/^\s*YOUTUBE_API_KEY\s*=\s*["']?([^"'\s]+)/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function youtube(path, params, key) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { 'x-goog-api-key': key } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`YouTube ${path}: ${res.status} ${body?.error?.message ?? ''}`.trim());
  return body;
}

// "PT4M13S" → 253
const seconds = (iso) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? '');
  return m ? ((+m[1] || 0) * 24 + (+m[2] || 0)) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
};

// Plays on the field, and what isn't.
const PLAYS = /\b(highlights?|catch(es)?|grabs?|touchdowns?|tds?|best plays|top plays|every (target|catch|run|touch|play)|runs? over|sacks?|interceptions?|picks? six)\b/;
const OFF_FIELD = /\b(full game|condensed|press conference|interview|fantasy|reaction|podcast|fined?|contract|rumou?rs?|off ?season|practice|training camp|mic'?d up|high school|college|heisman|ncaa|combine|pro day)\b/;

// Higher is better: plays, about the player, from the season, short, and
// official over broadcasters over fans.
export function score(v, { name, season }) {
  // A video uploaded before the season began can't show it.
  const published = new Date(v.published);
  if (published < new Date(`${season}-09-01`)) return -100;
  const title = v.title.toLowerCase();
  const last = name.toLowerCase().split(' ').filter((w) => !/^(jr|sr|ii|iii|iv)\.?$/.test(w)).pop();
  let s = 0;
  s += { official: 15, broadcaster: 10, fan: 0 }[sourceOf(v.channel)];
  s += PLAYS.test(title) ? 15 : -15;
  if (title.includes(name.toLowerCase())) s += 20;
  else if (last && title.includes(last)) s += 10;
  // "2025", "2025-26" and "2025-2026" name the season; "2024-25" and other
  // years alone name another one, as does a video from the next fall.
  const range = /\b(20\d\d)\s*[-–]\s*(?:20)?\d\d\b/.exec(title);
  const years = range ? [Number(range[1])] : (title.match(/\b20\d\d\b/g) ?? []).map(Number);
  const named = years.includes(+season);
  if (named) s += 10;
  else if (years.length) s -= 30;
  if (published <= new Date(`${+season + 1}-03-01`)) s += 10;
  else if (published >= new Date(`${+season + 1}-08-01`) && !named) s -= 30;
  if (v.seconds >= 30 && v.seconds <= 600) s += 10; // long enough to sit behind a screen, short enough to stay on topic
  if (v.seconds > 1200) s -= 20; // a full game or a show
  if (OFF_FIELD.test(title)) s -= 25;
  return s;
}

async function findClip(player, season, key) {
  const name = player.position === 'DEF' ? `${player.name} defense` : player.name;
  for (const q of [`${name} ${season} highlights`, `${name} highlights`]) {
    const clip = await search(player, season, q, key);
    if (clip) return clip;
  }
  return { name: player.name, videoId: null, note: 'Nothing found that plays on other websites.', query: `${name} ${season} highlights`, found: today(), reviewed: false };
}

// The best video for one query that really plays when embedded, or null.
async function search(player, season, q, key) {
  const found = await youtube('search', { part: 'snippet', type: 'video', maxResults: 50, q, videoEmbeddable: 'true', safeSearch: 'strict' }, key);
  const ids = (found.items ?? []).map((it) => it.id.videoId).filter(Boolean);
  if (!ids.length) return null;
  const details = await youtube('videos', { part: 'snippet,contentDetails,status,player', id: ids.join(','), maxHeight: 1280 }, key);
  const videos = (details.items ?? [])
    .filter((v) => v.status?.embeddable && v.status?.privacyStatus === 'public' && !v.contentDetails?.regionRestriction?.blocked?.length)
    .map((v) => ({
      videoId: v.id,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      published: v.snippet.publishedAt,
      seconds: seconds(v.contentDetails.duration),
      vertical: Number(v.player?.embedHeight) > Number(v.player?.embedWidth),
    }));
  const ranked = videos
    .filter((v) => !officialOnly || sourceOf(v.channel) !== 'fan')
    .map((v) => ({ v, s: score(v, { name: player.name, season }) }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s);
  let v = null;
  for (const r of ranked) {
    if (await playsEmbedded(r.v.videoId)) {
      v = r.v;
      break;
    }
  }
  if (!v) return null;
  return {
    name: player.name,
    videoId: v.videoId,
    title: v.title,
    channel: v.channel,
    source: sourceOf(v.channel),
    seconds: v.seconds,
    vertical: v.vertical,
    start: v.seconds > 90 ? 8 : 0, // skip the logo sting of longer cuts
    query: q,
    found: today(),
    reviewed: false,
  };
}

const today = () => new Date().toISOString().slice(0, 10);

// Every player a story in this league shows a clip for.
async function clipPlayers(season) {
  const storyDef = JSON.parse(await readFile(join(ROOT, 'src/story/story.json'), 'utf8'));
  const players = new Map();
  for (const rid of season.rosterIds) {
    const story = buildStory(storyDef, computeWrap(season, rid));
    for (const s of story.screens) {
      if (!s.clip || players.has(s.clip)) continue;
      const p = season.nfl.player(s.clip);
      if (p) players.set(s.clip, p);
    }
  }
  return players;
}

async function main() {
  const { season } = await loadSeason(leagueId);
  const year = season.league.season;
  const file = join(ROOT, `data/highlights-${year}.json`);
  const data = await readFile(file, 'utf8')
    .then(JSON.parse)
    .catch(() => ({ season: year, players: {} }));
  const players = await clipPlayers(season);
  const todo = [...players].filter(([pid]) => (only.size ? only.has(pid) : refresh || !data.players[pid]));
  console.log(`${season.league.name} ${year}: ${players.size} players get a clip, ${todo.length} to search.`);
  if (dryRun || !todo.length) {
    for (const [pid, p] of todo) console.log(`  ${pid} ${p.name}`);
    return;
  }
  const key = await apiKey();
  if (!key) throw new Error('Set YOUTUBE_API_KEY (in the environment or in .env) to search YouTube.');
  const save = () => writeFile(file, `${JSON.stringify(data, null, 2)}\n`); // after every player, so a stop loses nothing
  let done = 0;
  for (const [pid, p] of todo) {
    try {
      const clip = await findClip(p, year, key);
      if (clip) data.players[pid] = clip;
      await save();
      console.log(`  ${pid} ${p.name}: ${clip?.videoId ? `${clip.title} (${clip.channel}, ${clip.source}, ${clip.seconds}s)` : 'nothing that plays'}`);
      done++;
    } catch (err) {
      console.error(`  ${pid} ${p.name}: ${err.message}`);
      if (/quota/i.test(err.message)) break; // try again tomorrow
    }
  }
  // Player IDs look like numbers, so JSON lists them in numeric order whatever we do.
  await save();
  console.log(`Searched ${done}. Saved ${Object.keys(data.players).length} clips to data/highlights-${year}.json. Review them before shipping.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
