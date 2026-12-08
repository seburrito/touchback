#!/usr/bin/env node
// Finds a highlight clip on YouTube for every player who gets one in a
// league's stories (PLAN.md, "Video and music") and saves the picks to
// data/highlights.json for review.
//
// Who gets a clip is whatever story.json says: every screen with a "clip"
// field, for every manager in the league. The clips always come from the
// current NFL season (from September on; --season overrides it), whichever
// season the league wraps: a 2025 test league gets 2026 footage. Players
// whose clip is already from that season are kept unless you pass --refresh
// (or name them with --only), so a run stopped by the daily quota picks up
// where it left off. Players in the most stories go first.
//
// The search is "{player} highlights" through the YouTube Data API, for
// videos uploaded during the season: YouTube Shorts (under 4 minutes) first,
// then any length if no Short plays. It ranks vertical clips under a minute
// highest, then plays (catches, touchdowns, runs) over everything else, then
// official NFL and team channels over broadcasters over fan uploads.
//
// The NFL blocks most of its footage from playing on other websites, its
// own and the teams' uploads included, and fan uploads it has claimed,
// although the API calls them all embeddable. Only about a third of the
// results play. So each search asks for 50 results (it costs the same as
// 10), and every pick is checked on YouTube's embed page first: only videos
// that really play there are kept. Fan uploads are marked "source": "fan";
// --official-only skips them.
//
// To swap picks after review, pass their IDs with --swap: each current video
// goes on the player's "rejected" list, which later runs skip too, and the
// search runs again. No two players get the same video.
//
// Needs a YouTube Data API v3 key in YOUTUBE_API_KEY, in the environment or
// in .env (which git ignores). It goes in the X-Goog-Api-Key header, not the
// URL, so a key saved as a network secret for www.googleapis.com in a cloud
// environment works too: there, set YOUTUBE_API_KEY to any placeholder and
// the proxy puts in the real key. A search costs 100 of the 10,000 free
// daily units, so about 90 players a day.
//
// Usage: node scripts/find-highlights.mjs [--league 1215332909943107584]
//          [--season 2026] [--refresh] [--only 6794,11564] [--swap 6794,11564]
//          [--official-only] [--dry-run]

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
// The NFL season with footage: this year's from September, last year's before.
const now = new Date();
const clipSeason = Number(opt('season', now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1));
const ids = (name) => new Set((opt(name, '') ?? '').split(',').filter(Boolean));
const only = ids('only');
const swap = ids('swap');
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
const PLAYS = /\b(highlights?|catch(es)?|grabs?|touchdowns?|tds?|best plays|top plays|every (target|catch|run|touch|play)|runs? over|sacks?|interceptions?|int|picks? six|forced fumble|forces? a fumble|fumble recovery|takeaways?|scor(e|es|ed|ing)|jukes?|stiff.?arm|hurdles?|one.handed|\d+.yards?)\b/;
const OFF_FIELD = /\b(full game|condensed|press conference|presser|interview|fantasy|reacts?|reaction|post.?game|locker room|podcast|fined?|contract|rumou?rs?|off ?season|practice|training camp|mic'?d up|high school|college|heisman|ncaa|combine|pro day)\b/;
// Channels that talk about the games rather than show them.
const TALK = /\b(fantasy|podcast|show|radio|talk|bets?|betting|odds|reacts?|reactions?|reacting)\b/;
// Footage from every season but this one.
const CAREER = /\b(career|all.time|throwback|through the years|rookie (year|season)|retro)\b/;
// Not real footage at all: video games, in the title or the channel's name.
const GAME = /\b(madden ?\d*|simulations?|sim|video ?game|gameplay|ea sports|2k\d*|ultimate team|mut|franchise mode|ps5|xbox|cfb ?\d*)\b|🎮/;
const GAMING = /gaming|gamer|madden|\bgames\b|🎮/; // also inside one-word names ("ProcoGaming")
// A bad day for him: on the wrong end of a play ("picks off Sam Darnold",
// "ran through Saquon Barkley", "carves up the Seattle Seahawks defense"),
// or a clip about how it went wrong.
const AGAINST = "\\b(picks? off|intercepts?|ran through|runs? (over|through)|sacks?|sacked|stuffs?|stops?|carves? up|torch(es|ed)?|burns?|strips?|beats?)\\s+(the\\s+)?";
const BAD_DAY = /\b(brutal|nightmare|terrible|worst|meltdown|struggles?|mistakes?|pulled for|benched|carted off|injur(y|ed|ies)|torn|acl|surgery|out for the season|rest of the season)\b/;
// A defense making a play.
const DEFENSIVE = /\b(defen[cs]e|defensive|d|sacks?|sacked|interceptions?|int|picks?|pick six|picked off|intercepts?|forced fumble|forces? a fumble|fumble recovery|takeaways?|turnovers?|strip|safety|goal.line stand|stops?|blocked)\b/;
// Losing the ball: a bad day for a player, a good one for a defense.
const GAVE_IT_UP = /\b(turnovers?|fumbles?|fumbled|muffs?|muffed)\b/;
const pattern = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Below this, the animated card does better: a clip of him on a bad day, a
// talk show, or one with no play in its title.
const MIN_SCORE = 50;

// Higher is better: a vertical clip under a minute (a Short), plays, about
// the player, from the season, and official over broadcasters over fans.
export function score(v, { name, season, position }) {
  // A video uploaded before the season began can't show it.
  const published = new Date(v.published);
  if (published < new Date(`${season}-09-01`)) return -100;
  const title = v.title.toLowerCase();
  if (GAME.test(title) || GAMING.test(String(v.channel).toLowerCase())) return -100;
  const last = name.toLowerCase().split(' ').filter((w) => !/^(jr|sr|ii|iii|iv)\.?$/.test(w)).pop();
  // Only a title that names him (or, for a defense, the team) says it's him.
  if (!title.includes(name.toLowerCase()) && !(last && title.includes(last))) return -100;
  let s = 0;
  s += { official: 15, broadcaster: 10, fan: 0 }[sourceOf(v.channel)];
  s += PLAYS.test(title) ? 15 : -25;
  if (title.includes(name.toLowerCase())) s += 20;
  else if (last && title.includes(last)) s += 10;
  // "2025", "2025-26" and "2025-2026" name the season; "2024-25" and other
  // years alone name another one, as does a video from the next fall.
  const range = /\b(20\d\d)\s*[-–]\s*(?:20)?\d\d\b/.exec(title);
  const years = range ? [Number(range[1])] : (title.match(/\b20\d\d\b/g) ?? []).map(Number);
  const named = years.includes(+season);
  if (named) s += 10;
  else if (years.length) s -= 30;
  if (CAREER.test(title)) s -= 40; // a reel of every season but this one
  if (published <= new Date(`${+season + 1}-03-01`)) s += 10;
  else if (published >= new Date(`${+season + 1}-08-01`) && !named) s -= 30;
  if (v.vertical) s += 20; // fills the phone-shaped screen
  if (v.seconds < 8) s -= 20; // over before it's begun, then loops
  else if (v.seconds <= 60) s += 15;
  else if (v.seconds > 60 && v.seconds <= 180) s += 5;
  else if (v.seconds > 600) s -= 20; // a long compilation, a full game or a show
  if (OFF_FIELD.test(title)) s -= 25;
  if (TALK.test(String(v.channel).toLowerCase())) s -= 40; // hosts on camera, the play in a corner
  const him = `(${pattern(name.toLowerCase())}|${pattern(last)})`;
  const against = new RegExp(`${AGAINST}${him}\\b`).test(title);
  const hisErrors = new RegExp(`${him}['’]?s? (sacks|interceptions|picks|fumbles)`).test(title);
  if (against || hisErrors || BAD_DAY.test(title) || (position !== 'DEF' && GAVE_IT_UP.test(title))) s -= 40;
  // A defense's clip about the other side's defense ("49ers Defense Takes
  // Over vs Seahawks").
  if (position === 'DEF') {
    const mine = new Set(name.toLowerCase().split(' '));
    const otherDefense = [...title.matchAll(/([\w']+) (defense|d)\b/g)].some((m) => !mine.has(m[1]));
    // "… Defensive Touchdown vs Seahawks": named only as the opponent.
    const first = new RegExp(`(\\S+)\\s+(the\\s+)?(${pattern(name.toLowerCase())}|${pattern(last)})\\b`).exec(title);
    const opponent = first && /^(vs\.?|v|against|over|at|@|beats?|stuns?|tops?|upsets?)$/.test(first[1]);
    if (otherDefense || opponent) s -= 40;
    // and its own plays, not the offense's day
    if (!DEFENSIVE.test(title)) s -= 30;
  }
  return s;
}

// A player's highlights; a defense's, and failing those its takeaways and
// sacks. Shorts first, then any length.
async function findClip(player, season, key, skip) {
  const queries = player.position === 'DEF' ? [`${player.name} defense highlights`, `${player.name} interception`, `${player.name} sack`] : [`${player.name} highlights`];
  for (const [q, duration] of [...queries.map((q) => [q, 'short']), [queries[0], 'any']]) {
    const clip = await search(player, season, q, duration, key, skip);
    if (clip) return clip;
  }
  return { name: player.name, season, videoId: null, note: 'Nothing from the season found that plays on other websites.', query: queries.join(' / '), found: today(), reviewed: false };
}

// The best video for one query that really plays when embedded, or null.
// duration: 'short' (under 4 minutes, which takes in Shorts) or 'any'.
async function search(player, season, q, duration, key, skip) {
  const uploaded = { publishedAfter: `${season}-09-01T00:00:00Z`, publishedBefore: `${season + 1}-03-01T00:00:00Z` };
  const found = await youtube('search', { part: 'snippet', type: 'video', maxResults: 50, q, videoEmbeddable: 'true', safeSearch: 'strict', videoDuration: duration, ...uploaded }, key);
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
    .filter((v) => !skip.has(v.videoId) && (!officialOnly || sourceOf(v.channel) !== 'fan'))
    .map((v) => ({ v, s: score(v, { name: player.name, season, position: player.position }) }))
    .filter(({ s }) => s >= MIN_SCORE)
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
    season,
    videoId: v.videoId,
    title: v.title,
    channel: v.channel,
    source: sourceOf(v.channel),
    seconds: v.seconds,
    vertical: v.vertical,
    start: v.seconds > 90 ? 8 : 0, // skip the logo sting of longer cuts
    query: duration === 'short' ? `${q} (under 4 minutes)` : q,
    found: today(),
    reviewed: false,
  };
}

const today = () => new Date().toISOString().slice(0, 10);

// Every player a story in this league shows a clip for, the ones in the
// most stories first.
async function clipPlayers(season) {
  const storyDef = JSON.parse(await readFile(join(ROOT, 'src/story/story.json'), 'utf8'));
  const stories = new Map();
  for (const rid of season.rosterIds) {
    const story = buildStory(storyDef, computeWrap(season, rid));
    for (const pid of new Set(story.screens.map((s) => s.clip).filter(Boolean))) stories.set(pid, (stories.get(pid) ?? 0) + 1);
  }
  const players = new Map();
  for (const [pid] of [...stories].sort((a, b) => b[1] - a[1])) {
    const p = season.nfl.player(pid);
    if (p) players.set(pid, p);
  }
  return players;
}

async function main() {
  const { season } = await loadSeason(leagueId);
  const file = join(ROOT, 'data/highlights.json');
  const data = await readFile(file, 'utf8')
    .then(JSON.parse)
    .catch(() => ({ players: {} }));
  const players = await clipPlayers(season);
  const current = (pid) => Number(data.players[pid]?.season) === clipSeason;
  const named = only.size || swap.size;
  const todo = [...players].filter(([pid]) => (named ? only.has(pid) || swap.has(pid) : refresh || !current(pid)));
  console.log(`${season.league.name} ${season.league.season}: ${players.size} players get a clip, ${todo.length} to search for ${clipSeason} footage.`);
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
      const old = data.players[pid];
      const rejected = [...new Set([...(old?.rejected ?? []), ...(swap.has(pid) && old?.videoId ? [old.videoId] : [])])];
      // Never another player's video, nor one turned down for this one.
      const taken = Object.entries(data.players).filter(([id, c]) => id !== pid && c.videoId).map(([, c]) => c.videoId);
      const clip = await findClip(p, clipSeason, key, new Set([...rejected, ...taken]));
      if (rejected.length) clip.rejected = rejected;
      data.players[pid] = clip;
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
  const left = [...players.keys()].filter((pid) => !current(pid)).length;
  console.log(`Searched ${done}. ${left ? `${left} still to search: run again tomorrow, after the quota resets.` : 'Every player is done.'} Review the picks in data/highlights.json before shipping.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
