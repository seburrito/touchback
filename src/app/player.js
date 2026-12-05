// The story player: the shared screen frame (PLAN.md, "Screen frame") and
// everything that moves you through the screens. Tap the right or left
// half, swipe, or use the arrow keys. Screens never move on by themselves.
// A screen with steps of its own (a bracket revealing round by round, a
// pack waiting to be opened) gets each input first through view.step.

import { sleeperAvatarUrl } from '../data/sleeper.js';
import { equalizer, fill, h, icon, img } from './dom.js';
import { playScreen, reducedMotion, wipe } from './motion.js';
import { renderScreen } from './screens.js';
import { canvasToBlob, drawShareImage, shareOrDownload } from './share.js';

// A press this long without moving is someone holding the screen to look,
// not a tap.
const LONG_PRESS_MS = 500;
const SWIPE_PX = 40;

export function createPlayer(phone, { story, wrap, sound, highlights = {}, startAt = 0, onExit, onScreen }) {
  const { chapters, screens } = story;
  let index = -1;
  let view = null; // the rendered current screen
  let sheetOpen = false;
  let destroyed = false;
  let endWipe = null; // the running chapter wipe, if any

  // ---- Frame -------------------------------------------------------------------
  const fills = chapters.map(() => h('i.seg__fill'));
  const progress = h('div.progress', { 'aria-hidden': 'true' }, chapters.map((c, i) => h('div.seg', { title: c.title }, fills[i])));

  const leagueLogo = h('span.logo', { title: wrap.league.name }, img(sleeperAvatarUrl(wrap.league.avatar, true)) ?? wrap.league.name.slice(0, 1));
  // The chapter's track. Tapping it opens Spotify's own player (the dock).
  const npText = h('span.nowplaying__text');
  const nowPlaying = h(
    'button.nowplaying',
    { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => sound.toggleDock() },
    equalizer(),
    icon('play'),
    npText,
  );
  const center = h('div.topbar__center', {}, leagueLogo, nowPlaying);

  const muteBtn = h('button.round.mute', { type: 'button', onclick: () => sound.toggleMute() });
  const renderSound = () => {
    muteBtn.replaceChildren(icon(sound.muted ? 'muted' : 'sound'));
    muteBtn.setAttribute('aria-label', sound.muted ? 'Unmute' : 'Mute');
    muteBtn.setAttribute('aria-pressed', String(sound.muted));
    const { status, track } = sound;
    const music = Boolean(track?.spotify) && status !== 'unavailable';
    nowPlaying.classList.toggle('nowplaying--planned', !music);
    nowPlaying.classList.toggle('nowplaying--playing', status === 'playing');
    nowPlaying.classList.toggle('nowplaying--tap', status === 'blocked');
    nowPlaying.disabled = !music;
    nowPlaying.setAttribute('aria-expanded', String(sound.dockOpen));
    if (track) {
      npText.replaceChildren(h('b', {}, track.title), ` · ${track.artist}`);
      const what = `${track.title} · ${track.artist}`;
      nowPlaying.title = !music ? `Planned track: ${what}` : status === 'blocked' ? `Tap to play ${what}` : `Now playing: ${what}. Open the Spotify player`;
    }
  };
  const offSound = sound.onChange(renderSound);
  if (!sound.available) muteBtn.style.visibility = 'hidden'; // keeps the top bar's layout

  const topbar = h(
    'header.topbar',
    {},
    h('button.round', { type: 'button', 'aria-label': 'Leave the story', onclick: () => onExit?.() }, icon('back')),
    center,
    muteBtn,
  );

  const host = h('main.screen-host', { 'aria-live': 'polite' });

  const nextBtn = h('button.next', { type: 'button', 'aria-label': 'Next', onclick: () => advance(1, 'button') }, h('span.next__label', {}, 'Next'), h('span.round', {}, icon('down')));
  const shareBtn = h('button.pill.share', { type: 'button', onclick: () => openShare() }, 'Share this story');
  const listBtn = h('button.round.fulllist', { type: 'button', 'aria-label': 'Full list', onclick: () => openFullList() }, h('span', {}, 'Full', h('br'), 'list'));
  const bottombar = h('footer.bottombar', {}, nextBtn, shareBtn, listBtn);

  const sheetBody = h('div.sheet__body', { dataset: { gesture: 'pan-y' } });
  const sheetTitle = h('h2.sheet__title');
  const sheet = h(
    'div.sheet',
    { role: 'dialog', 'aria-modal': 'true', hidden: true },
    h('div.sheet__head', {}, sheetTitle, h('button.round', { type: 'button', 'aria-label': 'Close', onclick: () => closeSheet() }, icon('close'))),
    sheetBody,
  );
  const toastEl = h('div.toast', { role: 'status' });

  // Behind the screens: the look's grain, glows and motifs, and a beam of
  // light that sweeps across now and then.
  const atmos = h('div.atmos', { 'aria-hidden': 'true' }, h('i.atmos__beam'));

  fill(phone, atmos, progress, topbar, host, bottombar, sheet, toastEl);
  phone.classList.add('phone--story');

  // ---- Showing screens -------------------------------------------------------------
  const site = `${location.host}${location.pathname}`.replace(/\/index\.html$/, '/');
  const ctx = {
    wrap,
    site,
    highlights,
    next: () => next(),
    prev: () => prev(),
    restart: () => show(0),
    exit: () => onExit?.(),
    invite: () => invite(),
    fx: (name, opts) => sound.fx(name, opts),
  };

  function show(i, dir = 1) {
    if (destroyed) return;
    i = Math.max(0, Math.min(screens.length - 1, i));
    closeSheet();
    view?.onHide?.();
    endWipe?.();
    endWipe = null;
    const screen = screens[i];
    const chapter = chapters[screen.chapterIndex];
    // A new chapter (or the story's start) wipes the old screen away; the
    // new one is live underneath straight away.
    const first = index < 0;
    const newChapter = first || screens[index].chapterIndex !== screen.chapterIndex;
    const wiping = newChapter && !reducedMotion();
    if (wiping) {
      const { accent, kind } = phone.dataset;
      endWipe = wipe(bottombar, view?.el, { accent, kind, back: dir < 0 });
    }
    index = i;
    view = renderScreen(screen, ctx);
    view.el.classList.add(dir < 0 ? 'enter-back' : 'enter');
    if (wiping) view.el.classList.add('enter--wipe');
    host.replaceChildren(view.el);
    view.onShow?.();

    phone.dataset.chapter = chapter.id;
    phone.dataset.accent = chapter.accent ?? 'chalk'; // the look maps the role to a color
    phone.dataset.kind = screen.kind;
    phone.dataset.type = screen.type;
    // The chapter's track starts with the chapter. Top bar: league logo on
    // teasers, the track elsewhere.
    sound.setTrack(chapter.track);
    const showTrack = screen.kind !== 'teaser' && Boolean(chapter.track);
    leagueLogo.hidden = showTrack;
    nowPlaying.hidden = !showTrack;
    if (wiping && !first) sound.fx('whoosh');
    if (screen.sfx && dir > 0) sound.fx(screen.sfx, { delay: wiping ? 450 : 150 });
    shareBtn.hidden = !screen.share;
    listBtn.hidden = !screen.fullList;
    nextBtn.hidden = i === screens.length - 1;
    paintProgress();
    playScreen(view.el, dir);
    preload(i + 1);
    preload(i + 2);
    onScreen?.(screen, i);
  }

  // Warm the browser cache with the next screens' headshots.
  const preloaded = new Set();
  function preload(i) {
    const s = screens[i];
    if (!s) return;
    const urls = [s.image, ...(s.items ?? []).map((it) => it.image)].filter(Boolean);
    for (const url of urls) {
      if (preloaded.has(url)) continue;
      preloaded.add(url);
      const im = new Image();
      im.referrerPolicy = 'no-referrer';
      im.src = url;
    }
  }

  function next() {
    if (index < screens.length - 1) show(index + 1, 1);
  }

  // Every input goes through here: the screen may use it for a step of its
  // own before the story moves on.
  function advance(dir, source) {
    if (view?.step?.(dir, source)) return;
    if (dir > 0) next();
    else prev();
  }

  function prev() {
    if (index > 0) show(index - 1, -1);
    else show(0);
  }

  // Past chapters are full, the current one fills screen by screen.
  function paintProgress() {
    const screen = screens[index];
    const ci = screen.chapterIndex;
    const ch = chapters[ci];
    fills.forEach((f, i) => {
      const v = i < ci ? 1 : i > ci ? 0 : (screen.indexInChapter + 1) / ch.screenCount;
      f.style.transform = `scaleX(${v})`;
    });
  }

  // ---- Gestures ----------------------------------------------------------------------------
  let down = null;

  // A screen part with its own gesture keeps the pointer, except the
  // stadium's look-around (data-gesture="look"): it takes sideways drags
  // and passes on taps and vertical swipes.
  const ignore = (target) => target.closest('button, a, input, select, textarea, .sheet, [data-gesture]:not([data-gesture="look"])');

  function onPointerDown(e) {
    // A tap beside the open Spotify player puts it away, nothing more.
    if (sound.dockOpen && !e.target.closest('.np, .nowplaying')) {
      sound.closeDock();
      return;
    }
    // Any first tap unlocks sound, a button's too; mute handles its own.
    if (!e.target.closest('.mute, .np')) sound.unlock();
    if (e.button > 0 || ignore(e.target)) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, look: Boolean(e.target.closest('[data-gesture="look"]')) };
  }

  function onPointerUp(e) {
    if (!down || e.pointerId !== down.id) return;
    const { x, y, t, look } = down;
    down = null;
    const dx = e.clientX - x;
    const dy = e.clientY - y;
    if (look && Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) return; // looking around, not a tap
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return advance(dx < 0 ? 1 : -1, 'swipe');
    if (Math.abs(dy) > SWIPE_PX) return advance(dy < 0 ? 1 : -1, 'swipe');
    if (performance.now() - t > LONG_PRESS_MS) return;
    const rect = phone.getBoundingClientRect();
    advance(e.clientX - rect.left < rect.width / 2 ? -1 : 1, 'tap');
  }

  function onPointerCancel() {
    down = null;
  }

  function onKey(e) {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape' && sheetOpen) return closeSheet();
    if (e.key === 'Escape' && sound.dockOpen) return sound.closeDock();
    if (sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    sound.unlock();
    if (e.key === ' ' && e.target.closest?.('button')) return; // Space presses the button
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) {
      e.preventDefault();
      advance(1, 'key');
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) {
      e.preventDefault();
      advance(-1, 'key');
    } else if (e.key === 'm') sound.toggleMute();
  }

  const onContextMenu = (e) => e.preventDefault();

  phone.addEventListener('pointerdown', onPointerDown);
  phone.addEventListener('pointerup', onPointerUp);
  phone.addEventListener('pointercancel', onPointerCancel);
  phone.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKey);

  // ---- Sheets: full list and share ------------------------------------------------------
  function openSheet(title, body) {
    sheetTitle.textContent = title;
    sheetBody.replaceChildren(...body);
    sheet.hidden = false;
    sheetOpen = true;
    phone.classList.add('has-sheet');
    sheet.querySelector('button')?.focus({ preventScroll: true });
  }

  function closeSheet() {
    if (!sheetOpen) return;
    sheet.hidden = true;
    sheetOpen = false;
    phone.classList.remove('has-sheet');
    sheetBody.querySelectorAll('img[data-blob]').forEach((im) => URL.revokeObjectURL(im.src));
  }

  function openFullList() {
    const fl = screens[index]?.fullList;
    if (!fl) return;
    const rows = fl.items.map((it, i) =>
      h(
        'li.row',
        { class: it.highlight ? 'row--you' : '' },
        h('span.row__n', {}, i + 1),
        h('span.row__text', {}, h('span.row__title', {}, it.title), it.meta ? h('span.row__meta', {}, it.meta) : null),
        it.value ? h('span.row__value', {}, it.value) : null,
      ),
    );
    openSheet(fl.title, [h('ol.rows.rows--full', {}, rows)]);
  }

  async function openShare() {
    const data = view?.shareData?.();
    if (!data) return toast('Nothing to share on this one.');
    // The picture takes the chapter's colors from the phone's CSS tokens.
    const css = getComputedStyle(phone);
    const token = (name) => css.getPropertyValue(name).trim();
    const canvas = await drawShareImage(data, {
      leagueName: wrap.league.name,
      season: wrap.league.season,
      username: wrap.me.username,
      site,
      colors: { bg: token('--bg'), ink: token('--ink'), accent: token('--accent'), glow: token('--glow'), onGlow: token('--on-glow') },
    });
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const filename = `touchback-${wrap.league.season}-${screens[index].id}.png`;
    const preview = h('img.share-preview', { src: url, alt: 'Share image preview', dataset: { blob: '1' } });
    const go = h(
      'button.pill',
      {
        type: 'button',
        onclick: async () => {
          const result = await shareOrDownload(blob, filename, `${wrap.league.name} ${wrap.league.season}`);
          if (result === 'downloaded') toast('Image saved.');
        },
      },
      navigator.canShare ? 'Share image' : 'Download image',
    );
    openSheet('Share this story', [preview, h('div.actions', {}, go)]);
  }

  // The end screen's "Send it to your league": a link to this league's
  // start screen, so each manager picks their own name.
  async function invite() {
    const url = new URL(location.href);
    url.search = new URLSearchParams({ league: wrap.league.id }).toString();
    const text = `Our ${wrap.league.season} season of ${wrap.league.name}, told as a story. Find your own:`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Touchback · ${wrap.league.name}`, text, url: url.href });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url.href}`);
      toast('Link copied. Paste it in your league chat.');
    } catch (err) {
      if (err?.name !== 'AbortError') toast(url.href);
    }
  }

  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2400);
  }

  // ---- Start ------------------------------------------------------------------------------
  show(startAt);

  return {
    get index() {
      return index;
    },
    get screen() {
      return screens[index];
    },
    go: (i) => show(i),
    next,
    prev,
    destroy() {
      destroyed = true;
      offSound();
      sound.closeDock();
      sound.setTrack(null);
      phone.removeEventListener('pointerdown', onPointerDown);
      phone.removeEventListener('pointerup', onPointerUp);
      phone.removeEventListener('pointercancel', onPointerCancel);
      phone.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKey);
      phone.classList.remove('phone--story', 'has-sheet');
      delete phone.dataset.chapter;
      delete phone.dataset.accent;
      delete phone.dataset.kind;
      delete phone.dataset.type;
    },
  };
}
