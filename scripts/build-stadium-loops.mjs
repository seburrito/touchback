#!/usr/bin/env node
// Builds the looping stadium videos for chapter 18 (PLAN.md, "Video and
// music") from free Pexels clips: downloads the sources into .cache/stock/,
// cuts each into a seamless loop with ffmpeg, adds the color grade, and
// writes media/stadium/{setting}.mp4 and .jpg (the still shown before the
// video plays, and to readers who ask for reduced motion). Rain and snow are
// drawn on top in the browser (src/app/weather.js): baked into the video,
// their noise would triple the file size. Sources and credits:
// media/stadium/CREDITS.md.
//
// Needs ffmpeg. Usage: node scripts/build-stadium-loops.mjs [frozen,rain,...]

import { spawn } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './lib/fetch-json.mjs';

const CACHE = join(ROOT, '.cache/stock');
const OUT = join(ROOT, 'media/stadium');
const H = 720; // output height; the width follows the source's shape

const pexels = (id, file) => `https://videos.pexels.com/video-files/${id}/${file}`;
export const SOURCES = {
  dusk: { id: 2657257, file: '2657257-hd_1920_1080_24fps.mp4', title: 'Soccer Game In A Stadium', page: 'https://www.pexels.com/video/soccer-game-in-a-stadium-2657257/' },
  lights: { id: 11918917, file: '11918917-hd_1920_1080_60fps.mp4', title: 'Football Match on Stadium', page: 'https://www.pexels.com/video/football-match-on-stadium-11918917/' },
  empty: { id: 3786495, file: '3786495-hd_1920_1080_25fps.mp4', title: 'Empty Sports Stadium', page: 'https://www.pexels.com/video/empty-sports-stadium-3786495/' },
  party: { id: 9003386, file: '9003386-hd_1920_1080_25fps.mp4', title: 'People Dancing at a Party', page: 'https://www.pexels.com/video/people-dancing-at-a-party-9003386/' },
  toast: { id: 3196064, file: '3196064-hd_1920_1080_25fps.mp4', title: 'Group Of People Tossing Their Glasses Of Wine In Unison', page: 'https://www.pexels.com/video/group-of-people-tossing-their-glasses-of-wine-in-unison-3196064/' },
};

// Loops that play forward and then backward suit a camera moving over a
// still scene; the rest fade their last second into their first.
const pingPong = (src, from, to, fps, crop = '') =>
  `[${src}:v]trim=${from}:${to},setpts=PTS-STARTPTS,fps=${fps},${crop}scale=-2:${H},setsar=1,split[f][r];[r]reverse[rv];[f][rv]concat=n=2:v=1`;
const crossFade = (src, from, to, fps, fade = 1) =>
  `[${src}:v]trim=${from}:${to},setpts=PTS-STARTPTS,fps=${fps},scale=-2:${H},setsar=1,split[body][head];` +
  `[body]trim=${fade},setpts=PTS-STARTPTS[b];[head]trim=0:${fade},setpts=PTS-STARTPTS[h];` +
  `[b][h]xfade=transition=fade:duration=${fade}:offset=${to - from - 2 * fade}`;

export const LOOPS = {
  frozen: {
    title: 'Frozen Lambeau in December',
    sources: ['dusk'],
    graph: () => `${pingPong(0, 0, 7, 24)},eq=saturation=0.62:brightness=0.02:gamma=1.05,colorbalance=rs=-0.08:bs=0.12:rm=-0.05:bm=0.08`,
  },
  monday: {
    title: 'Monday night under the lights',
    sources: ['lights'],
    graph: () => `${crossFade(0, 0, 13, 30)},eq=contrast=1.08:saturation=1.1:gamma=0.95,vignette=PI/5`,
  },
  rain: {
    title: 'An empty stadium in the rain',
    sources: ['empty'],
    // Cropped below the sponsor boards on the top tier.
    graph: () =>
      `${pingPong(0, 0, 8.1, 25, 'crop=1920:940:0:140,')},eq=saturation=0.22:brightness=-0.1:contrast=0.92:gamma=0.85,` +
      `colorbalance=bs=0.07:bm=0.05,vignette=PI/4`,
  },
  goat: {
    title: 'A party at the Goat House',
    sources: ['party'],
    graph: () => `${crossFade(0, 2, 12, 25)},eq=contrast=1.06:saturation=1.15,colorbalance=rm=0.04:bm=0.03`,
  },
  owner: {
    title: "The owner's box",
    sources: ['toast'],
    graph: () => `${crossFade(0, 0, 9, 25)},eq=saturation=1.05:gamma=0.97,colorbalance=rh=0.05:gh=0.03:bh=-0.04`,
  },
};

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

async function download(name) {
  const { id, file } = SOURCES[name];
  const path = join(CACHE, file);
  if (await stat(path).catch(() => null)) return path;
  console.log(`  downloading ${file}`);
  const res = await fetch(pexels(id, file));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

async function build(id) {
  const loop = LOOPS[id];
  const inputs = [];
  for (const s of loop.sources) inputs.push('-i', await download(s));
  const mp4 = join(OUT, `${id}.mp4`);
  console.log(`${id}: ${loop.title}`);
  await run('ffmpeg', [
    '-v', 'error', '-y', ...inputs,
    '-filter_complex', `${loop.graph()},format=yuv420p[out]`,
    '-map', '[out]', '-an',
    '-c:v', 'libx264', '-profile:v', 'high', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart',
    mp4,
  ]);
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', mp4, '-frames:v', '1', '-q:v', '4', join(OUT, `${id}.jpg`)]);
  const size = (await stat(mp4)).size;
  console.log(`  ${(size / 1e6).toFixed(1)} MB`);
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(OUT, { recursive: true });
  const only = process.argv[2]?.split(',') ?? Object.keys(LOOPS);
  for (const id of only) {
    if (!LOOPS[id]) throw new Error(`No loop "${id}". Loops: ${Object.keys(LOOPS).join(', ')}`);
    await build(id);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
