// Entry point: start screen → loading screen → story.
// ?user=seborrito&league=1215332909943107584 skips straight to the story;
// &chapter=bench jumps to a chapter.

import { fill, h } from './dom.js';
import { loadStory, WrapError } from './load.js';
import { createPlayer } from './player.js';
import { createSound } from './sound.js';
import { showStart } from './start.js';

const phone = document.querySelector('.phone');
const sound = createSound();
phone.append(sound.dock);
let player = null;
let run = 0;

function navigate(params, { replace = false } = {}) {
  const url = new URL(location.href);
  url.search = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  route();
}

function route() {
  player?.destroy();
  player = null;
  run++;
  const p = new URLSearchParams(location.search);
  const user = p.get('user');
  const league = p.get('league');
  if (user && league) return showStory(user, league, p.get('chapter'));
  document.title = 'Touchback';
  let remembered = '';
  try {
    remembered = localStorage.getItem('touchback.user') ?? '';
  } catch {
    // no storage
  }
  showStart(phone, {
    username: user ?? remembered,
    leagueId: league,
    onPick: ({ username, leagueId }) => navigate({ user: username, league: leagueId }),
  });
}

async function showStory(username, leagueId, chapterId) {
  const mine = run;
  const bar = h('i.loading__fill');
  const step = h('p.muted', {}, 'Fetching your season from Sleeper…');
  fill(phone,
    h('section.loading', {}, h('h1.headline', {}, 'Building your season'), h('div.loading__bar', { role: 'progressbar', 'aria-label': 'Loading' }, bar), step),
  );
  const started = performance.now();
  try {
    const { wrap, story, highlights } = await loadStory({
      username,
      leagueId,
      onProgress: (done, total) => {
        bar.style.transform = `scaleX(${(0.9 * done) / total})`;
        if (done === total) step.textContent = 'Crunching the numbers…';
      },
    });
    bar.style.transform = 'scaleX(1)';
    // Let the loading screen register before the story starts.
    const wait = 700 - (performance.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (mine !== run) return;
    document.title = `Touchback · ${wrap.me.username} · ${wrap.league.name} ${wrap.league.season}`;
    const startAt = chapterId ? (story.chapters.find((c) => c.id === chapterId)?.firstScreen ?? 0) : 0;
    player = createPlayer(phone, {
      story,
      wrap,
      sound,
      highlights,
      startAt,
      onExit: () => navigate({ user: username }),
    });
    window.touchback = { player, wrap, story, sound };
  } catch (err) {
    if (mine !== run) return;
    console.error(err);
    const message = err instanceof WrapError ? err.message : "Something went wrong loading this season. Check your connection and try again.";
    fill(phone,
      h(
        'section.loading',
        {},
        h('h1.headline', {}, 'Timeout.'),
        h('p.subline', {}, message),
        h(
          'div.actions',
          {},
          err instanceof WrapError ? null : h('button.pill', { type: 'button', onclick: () => route() }, 'Try again'),
          h('button.pill.pill--ghost', { type: 'button', onclick: () => navigate({ user: username }) }, 'Pick another league'),
        ),
      ),
    );
  }
}

window.addEventListener('popstate', route);
route();
