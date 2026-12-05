// The story player: the shared screen frame (PLAN.md, "Screen frame") and
// everything that moves you through the screens. Tap the right or left
// half, swipe, use the arrow keys, or let a screen run out; hold to pause.

import { sleeperAvatarUrl } from '../data/sleeper.js';
import { equalizer, h, icon, img } from './dom.js';
import { renderScreen } from './screens.js';
import { canvasToBlob, drawShareImage, shareOrDownload } from './share.js';

const HOLD_MS = 220;
const SWIPE_PX = 40;

export function createPlayer(phone, { story, wrap, sound, startAt = 0, onExit, onScreen }) {
  const { chapters, screens } = story;
  let index = -1;
  let view = null; // the rendered current screen
  let elapsed = 0;
  let last = null;
  let raf = 0;
  let holding = false;
  let sheetOpen = false;
  let destroyed = false;

  // ---- Frame -------------------------------------------------------------------
  const fills = chapters.map(() => h('i.seg__fill'));
  const progress = h('div.progress', { 'aria-hidden': 'true' }, chapters.map((c, i) => h('div.seg', { title: c.title }, fills[i])));

  const leagueLogo = h('span.logo', { title: wrap.league.name }, img(sleeperAvatarUrl(wrap.league.avatar, true)) ?? wrap.league.name.slice(0, 1));
  const nowPlaying = h('span.nowplaying', {}, equalizer(), h('span.nowplaying__text'));
  const center = h('div.topbar__center', {}, leagueLogo, nowPlaying);

  const muteBtn = h('button.round', { type: 'button', onclick: () => sound.toggleMute() });
  const renderMute = () => {
    muteBtn.replaceChildren(icon(sound.muted ? 'muted' : 'sound'));
    muteBtn.setAttribute('aria-label', sound.muted ? 'Unmute' : 'Mute');
    muteBtn.setAttribute('aria-pressed', String(sound.muted));
  };
  const offSound = sound.onChange(renderMute);
  renderMute();

  const topbar = h(
    'header.topbar',
    {},
    h('button.round', { type: 'button', 'aria-label': 'Leave the story', onclick: () => onExit?.() }, icon('back')),
    center,
    muteBtn,
  );

  const host = h('main.screen-host', { 'aria-live': 'polite' });

  const nextBtn = h('button.next', { type: 'button', 'aria-label': 'Next', onclick: () => next() }, h('span.next__label', {}, 'Next'), h('span.round', {}, icon('down')));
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

  phone.replaceChildren(progress, topbar, host, bottombar, sheet, toastEl);
  phone.classList.add('phone--story');

  // ---- Showing screens -------------------------------------------------------------
  const ctx = {
    wrap,
    next: () => next(),
    prev: () => prev(),
    restart: () => show(0),
    exit: () => onExit?.(),
  };

  function show(i, dir = 1) {
    if (destroyed) return;
    i = Math.max(0, Math.min(screens.length - 1, i));
    closeSheet(true);
    view?.onHide?.();
    index = i;
    elapsed = 0;
    const screen = screens[i];
    const chapter = chapters[screen.chapterIndex];
    view = renderScreen(screen, ctx);
    view.el.classList.add(dir < 0 ? 'enter-back' : 'enter');
    host.replaceChildren(view.el);
    view.onShow?.();

    phone.dataset.chapter = chapter.id;
    phone.dataset.kind = screen.kind;
    phone.dataset.type = screen.type;
    // Top bar: league logo on teasers, the chapter's track elsewhere.
    const track = screen.kind !== 'teaser' && chapter.track;
    leagueLogo.hidden = Boolean(track);
    nowPlaying.hidden = !track;
    if (track) {
      nowPlaying.querySelector('.nowplaying__text').replaceChildren(h('b', {}, track.title), ` · ${track.artist}`);
      nowPlaying.title = `${track.title} · ${track.artist}`;
    }
    shareBtn.hidden = !screen.share;
    listBtn.hidden = !screen.fullList;
    nextBtn.hidden = i === screens.length - 1;
    paintProgress();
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

  function prev() {
    if (index > 0) show(index - 1, -1);
    else show(0);
  }

  function paintProgress() {
    const screen = screens[index];
    const ci = screen.chapterIndex;
    const ch = chapters[ci];
    const d = screen.duration;
    const frac = d ? Math.min(1, elapsed / d) : 0;
    fills.forEach((f, i) => {
      const v = i < ci ? 1 : i > ci ? 0 : (screen.indexInChapter + frac) / ch.screenCount;
      f.style.transform = `scaleX(${v})`;
    });
  }

  // ---- Timer ----------------------------------------------------------------------------
  const paused = () => holding || sheetOpen || document.hidden;

  function tick(ts) {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    const dt = last == null ? 0 : Math.min(100, ts - last);
    last = ts;
    const screen = screens[index];
    if (!screen || paused() || !screen.duration) return;
    elapsed += dt;
    if (elapsed >= screen.duration) {
      if (index < screens.length - 1) show(index + 1, 1);
      else elapsed = screen.duration;
    }
    paintProgress();
  }

  // ---- Gestures ----------------------------------------------------------------------------
  let down = null;
  let holdTimer = 0;

  const ignore = (target) => target.closest('button, a, input, select, textarea, .sheet, [data-gesture]');

  function onPointerDown(e) {
    if (e.button > 0 || ignore(e.target)) return;
    sound.unlock();
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holding = true;
      phone.classList.add('is-holding');
    }, HOLD_MS);
  }

  function onPointerUp(e) {
    clearTimeout(holdTimer);
    if (!down || e.pointerId !== down.id) return;
    const { x, y } = down;
    down = null;
    if (holding) {
      holding = false;
      phone.classList.remove('is-holding');
      return;
    }
    const dx = e.clientX - x;
    const dy = e.clientY - y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : prev();
    if (Math.abs(dy) > SWIPE_PX) return dy < 0 ? next() : prev();
    const rect = phone.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 2) prev();
    else next();
  }

  function onPointerCancel() {
    clearTimeout(holdTimer);
    down = null;
    holding = false;
    phone.classList.remove('is-holding');
  }

  function onKey(e) {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape' && sheetOpen) return closeSheet();
    if (sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    sound.unlock();
    if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) {
      e.preventDefault();
      if (!view?.keys?.next?.()) next();
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) {
      e.preventDefault();
      if (!view?.keys?.prev?.()) prev();
    } else if (e.key === ' ' && !e.target.closest?.('button')) {
      e.preventDefault();
      holding = !holding;
      phone.classList.toggle('is-holding', holding);
    } else if (e.key === 'm') sound.toggleMute();
  }

  const onContextMenu = (e) => e.preventDefault();
  const onVisibility = () => (last = null);

  phone.addEventListener('pointerdown', onPointerDown);
  phone.addEventListener('pointerup', onPointerUp);
  phone.addEventListener('pointercancel', onPointerCancel);
  phone.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);

  // ---- Sheets: full list and share ------------------------------------------------------
  function openSheet(title, body) {
    sheetTitle.textContent = title;
    sheetBody.replaceChildren(...body);
    sheet.hidden = false;
    sheetOpen = true;
    phone.classList.add('has-sheet');
    sheet.querySelector('button')?.focus({ preventScroll: true });
  }

  function closeSheet(silent = false) {
    if (!sheetOpen) return;
    sheet.hidden = true;
    sheetOpen = false;
    phone.classList.remove('has-sheet');
    sheetBody.querySelectorAll('img[data-blob]').forEach((im) => URL.revokeObjectURL(im.src));
    if (!silent) last = null;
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
    const site = `${location.host}${location.pathname}`.replace(/\/index\.html$/, '/');
    const canvas = drawShareImage(data, {
      leagueName: wrap.league.name,
      season: wrap.league.season,
      username: wrap.me.username,
      site,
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

  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2400);
  }

  // ---- Start ------------------------------------------------------------------------------
  show(startAt);
  raf = requestAnimationFrame(tick);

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
      cancelAnimationFrame(raf);
      clearTimeout(holdTimer);
      offSound();
      phone.removeEventListener('pointerdown', onPointerDown);
      phone.removeEventListener('pointerup', onPointerUp);
      phone.removeEventListener('pointercancel', onPointerCancel);
      phone.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
      phone.classList.remove('phone--story', 'is-holding', 'has-sheet');
      delete phone.dataset.chapter;
      delete phone.dataset.kind;
      delete phone.dataset.type;
    },
  };
}
