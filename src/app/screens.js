// Chapter screens: one renderer per screen type. Each borrows its structure
// and interaction from a Spotify Wrapped screen (named on each renderer;
// see img/spotify-wrapped-example). Colors, type and entrances live in
// app.css; the chapter wipe and the counters in motion.js.
//
// Contract: render(screen, ctx) → { el, shareData?, step? }.
// step(dir, source) runs before the story moves on (source: 'tap', 'swipe',
// 'key' or 'button') and returns true when the screen used the input, e.g.
// to reveal the next bracket round or move a carousel with the arrow keys.

import { playClip } from './clips.js';
import { h, icon, img } from './dom.js';
import { reducedMotion } from './motion.js';
import { startWeather } from './weather.js';

const has = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const text = (tag, v) => (has(v) ? h(tag, {}, v) : null);

// Advance widths in em of the display face (Barlow Condensed Black Italic,
// caps) where they differ from the usual 0.47. Measured in Chromium.
const GLYPH = {
  1: 0.29, ',': 0.23, '.': 0.24, ' ': 0.19, I: 0.23, "'": 0.2, ':': 0.31, '!': 0.29,
  '-': 0.33, '–': 0.37, '(': 0.36, ')': 0.36, '%': 0.73, '#': 0.61, '≈': 0.55, M: 0.55, W: 0.7,
};
const ems = (s) => [...s.toUpperCase()].reduce((w, ch) => w + (GLYPH[ch] ?? 0.47), 0) + 0.06;

// The widest word in em. Display type never breaks inside a word, so the
// CSS shrinks it until that word fits: min(size, room / var(--word)).
// "Lenzleckererluemmel" is one word.
const word = (v) => ({ '--word': Math.max(1, ...plain(String(v)).split(/\s+/).map(ems)).toFixed(2) });

// Hyphenated words stay on one line ("Smith-Njigba", not "Smith- / Njigba").
// They always fit: the type shrinks to the widest word.
const keep = (t) => t.split(/(\S+-\S+)/g).map((p, i) => (i % 2 ? h('span.nobr', {}, p) : p));

// Copy marks key numbers as **bold**. Rendered as text nodes, never HTML.
function rich(tag, v) {
  if (!has(v)) return null;
  const parts = String(v).split(/\*\*(.+?)\*\*/g);
  return h(tag, { style: word(v) }, parts.map((p, i) => (i % 2 ? h('strong', {}, keep(p)) : keep(p))));
}

export const plain = (v) => (v == null ? v : String(v).replace(/\*\*(.+?)\*\*/g, '$1'));

// The biggest size (in cqw) at which a big number fits the 86cqw screen:
// one line ("21,737", "98–84"), or two for words that would get too small.
// The CSS caps it at the screen type's own maximum.
export function bigSize(v) {
  const room = 84;
  const text = String(v ?? '').trim();
  const words = text.split(/\s+/);
  const one = room / ems(text);
  const two = words.length > 1 ? Math.min(room / Math.max(...words.map(ems)), (room * 1.8) / ems(text)) : 0;
  return Math.max(12, Math.min(42, Math.max(one, one < 24 ? two : 0)));
}

const big = (v) =>
  has(v) ? h('div.big', { style: { '--fit': `${bigSize(v).toFixed(1)}cqw` } }, v) : null;

const lines = (list, cls = 'lines') => {
  const kept = (list ?? []).filter(has);
  return kept.length ? h(`ul.${cls}`, {}, kept.map((l) => rich('li', l))) : null;
};

const initial = (name) => (String(name ?? '').match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();

// A round picture over the name's initial, so a missing or broken picture
// still reads as someone.
function face(src, name, cls = '') {
  const pic = img(src);
  pic?.addEventListener('error', () => pic.remove(), { once: true });
  return h(`span.face${cls ? `.${cls}` : ''}`, { 'aria-hidden': 'true' }, h('span.face__initial', {}, initial(name)), pic);
}

// Small labelled facts in two columns, as on Spotify's Audio Twin screen.
function grid(cells) {
  const kept = (cells ?? []).filter((c) => c && has(c.value));
  if (!kept.length) return null;
  return h(
    'dl.grid',
    {},
    kept.map((c) => h('div.grid__cell', {}, h('dt', {}, c.label ?? ''), rich('dd', c.value))),
  );
}

// One bar split into parts: [{ label, fraction: "0.62", value: "62%" }].
// (Not "text": an array of { text } entries is a list of alternatives;
// not "share": that one decides whether a screen can be shared.)
function bar(parts) {
  const kept = (Array.isArray(parts) ? parts : []).filter((p) => p && Number(p.fraction) > 0);
  if (!kept.length) return null;
  return h(
    'div.bar',
    {},
    h('div.bar__track', { 'aria-hidden': 'true' }, kept.map((p, i) => h(`i.bar__part.bar__part--${i}`, { style: { flexGrow: String(Number(p.fraction)) } }))),
    h(
      'ul.bar__legend',
      {},
      kept.map((p, i) => h('li', {}, h(`i.bar__key.bar__part--${i}`), h('span', {}, p.label), h('b', {}, p.value))),
    ),
  );
}

// Overlapping round pictures above a top list, #1 the biggest (rule 4).
function collage(items) {
  const kept = (items ?? []).filter((it) => it && 'image' in it).slice(0, 5);
  if (!kept.length) return null;
  return h(
    'div.collage',
    { 'aria-hidden': 'true', dataset: { count: String(kept.length) } },
    kept.map((it, i) => face(it.image, it.title, `collage__${i + 1}`)),
  );
}

// Numbered rows: number, title, meta, value. Your own row is highlighted;
// a pinned row (you, below the cut) comes after a gap.
function rows(items, { pictures = false, cls = '' } = {}) {
  return h(
    `ol.rows${cls}`,
    {},
    (items ?? []).map((it, i) =>
      h(
        'li.row',
        { class: [it.highlight && 'row--you', it.pinned && 'row--pinned'].filter(Boolean).join(' ') },
        h('span.row__n', {}, String(it.n ?? i + 1)),
        pictures ? face(it.image, it.title, 'row__face') : null,
        h('span.row__text', {}, h('span.row__title', {}, it.title ?? ''), text('span.row__meta', it.meta)),
        text('span.row__value', it.value),
      ),
    ),
  );
}

// The text a payoff screen puts on its share image.
const gridLines = (cells) => (cells ?? []).filter((c) => c && has(c.value)).map((c) => `${c.label}: ${c.value}`);
const shareOf = (s, extra = {}) => ({
  kicker: plain(s.kicker),
  headline: plain(s.headline ?? s.heading),
  big: plain(s.big),
  label: plain(s.label),
  meta: plain(s.meta),
  body: plain([s.body, s.subline].filter(has).join(' ')),
  lines: [...gridLines(s.grid), ...(Array.isArray(s.bar) ? s.bar : []).filter((p) => p && Number(p.fraction) > 0).map((p) => `${p.label}: ${p.value}`), ...(s.stats ?? []), ...(s.lines ?? [])]
    .filter(has)
    .map(plain),
  ...extra,
});

// ---- Teasers and single facts ---------------------------------------------------

// Opening, Minutes teaser, …: one headline and a cheeky subline. Kickoff's
// second teaser leads with a big number (Opening's "288,778,710 people").
function teaser(s) {
  return {
    el: h(
      'section.screen.screen--teaser',
      { class: [has(s.big) ? 'screen--teaser-big' : '', has(s.frame) ? `screen--frame-${s.frame}` : ''].join(' ') },
      h('div.stack', {}, big(s.big), rich('h1.headline', s.headline), rich('p.subline', s.subline)),
      has(s.peek) ? h('div.pack.pack--peek', { 'aria-hidden': 'true' }, h('span.pack__title', {}, s.peek)) : null,
      s.hint ? h('p.hint.hint--pulse', {}, s.hint) : null,
    ),
  };
}

// Minutes, Sound Status: a kicker, one big number or word, its context.
function stat(s) {
  return {
    el: h(
      'section.screen.screen--stat',
      {},
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        rich('h1.headline', s.headline),
        big(s.big),
        text('p.label', s.label),
        rich('p.body', s.body),
        grid(s.grid),
        bar(s.bar),
        lines(s.stats, 'stats'),
        lines(s.lines),
        text('p.note', s.note),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

// A stat about one player, with his round headshot.
function player(s) {
  return {
    el: h(
      'section.screen.screen--player',
      {},
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        face(s.image, s.headline, 'face--xl'),
        rich('h1.headline', s.headline),
        text('p.meta', s.meta),
        big(s.big),
        text('p.label', s.label),
        rich('p.body', s.body),
        grid(s.grid),
        lines(s.lines),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

// The player's highlight clip, if he has one, in frame: it plays over his
// picture once it really runs. Returns what stops it.
const clipIn = (frame, s, ctx) => (has(s.clip) ? playClip(frame, ctx?.highlights?.[s.clip]) : () => {});

// Intro Track, Top podcast: a big square picture, then who and why. With a
// clip, the picture plays.
function feature(s, ctx) {
  const art = h('figure.art', { 'aria-hidden': 'true' }, h('span.art__initial', {}, initial(s.headline)), img(s.image, 'art__img'));
  return {
    onHide: clipIn(art, s, ctx),
    el: h(
      'section.screen.screen--feature',
      {},
      art,
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        rich('h1.headline', s.headline),
        text('p.meta', s.meta),
        big(s.big),
        text('p.label', s.label),
        rich('p.body', s.body),
        lines(s.lines),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

// Top songs countdown: the player fills the top of the screen, his
// highlight clip playing there; rank and story below.
function countdown(s, ctx) {
  const bleed = h('div.bleed', { 'aria-hidden': 'true' }, img(s.image, 'bleed__img'));
  return {
    onHide: clipIn(bleed, s, ctx),
    el: h(
      'section.screen.screen--countdown',
      {},
      bleed,
      h(
        'div.stack',
        {},
        text('p.kicker', s.intro),
        text('p.rank', s.kicker),
        rich('h1.headline', s.headline),
        text('p.meta', s.meta),
        big(s.big),
        text('p.label', s.label),
        rich('p.body', s.body),
      ),
    ),
    shareData: () => shareOf(s, { kicker: plain([s.intro, s.kicker].filter(has).join(' · ')) }),
  };
}

// ---- Lists ------------------------------------------------------------------------------

// Top songs list, Top albums, Top playlists: "Your top X", a collage of
// pictures, then 1–5 (rule 4). The Full list button opens the rest.
function list(s) {
  const items = s.items ?? [];
  return {
    el: h(
      'section.screen.screen--list',
      {},
      h('div.stack', {}, rich('h1.heading', s.heading), rich('p.subline', s.subline), collage(s.collage ?? items), rows(items)),
    ),
    shareData: () => shareOf(s, { items: items.map((it) => ({ n: it.n, title: it.title, meta: it.meta, value: it.value, highlight: it.highlight, pinned: it.pinned })) }),
  };
}

// ---- Interactive screens --------------------------------------------------------------

// Albums: a crate of cards to dig through. Swipe the stack or tap it for
// the next card; the arrow keys browse too.
function crate(s) {
  const items = s.items ?? [];
  let at = 0;
  const cards = items.map((it) =>
    h(
      'article.crate__card',
      {},
      text('p.kicker', it.kicker),
      face(it.image, it.title, 'face--l'),
      h('h2.crate__title', {}, keep(it.title ?? '')),
      text('p.meta', it.meta),
      lines(it.lines),
    ),
  );
  const count = h('p.crate__count', { 'aria-live': 'polite' });
  const stackEl = h('div.crate', { dataset: { gesture: 'drag' }, role: 'group', 'aria-label': plain(s.hint) ?? 'Cards' }, cards);
  const paint = () => {
    cards.forEach((c, i) => {
      const depth = (i - at + items.length) % items.length;
      c.dataset.depth = String(Math.min(depth, 3));
      c.setAttribute('aria-hidden', String(depth !== 0));
    });
    count.textContent = items.length ? `${at + 1} of ${items.length}` : '';
  };
  const go = (d) => {
    if (!items.length) return;
    at = (at + d + items.length) % items.length;
    paint();
  };
  let x0 = null;
  stackEl.addEventListener('pointerdown', (e) => (x0 = e.clientX));
  stackEl.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    go(Math.abs(dx) > 30 && dx > 0 ? -1 : 1);
  });
  stackEl.addEventListener('pointercancel', () => (x0 = null));
  paint();
  return {
    el: h(
      'section.screen.screen--crate',
      {},
      text('p.crate__hint', s.hint),
      stackEl,
      count,
      h('div.stack', {}, rich('h1.headline', s.headline), rich('p.subline', s.subline)),
    ),
    step: (dir, source) => {
      if (source !== 'key' || (dir > 0 ? at >= items.length - 1 : at <= 0)) return false;
      go(dir);
      return true;
    },
  };
}

// Top artists pack: swipe up on the pack (or tap it) to tear it open; the
// cards follow.
function pack(s, ctx) {
  let opened = false;
  const el = h(
    'button.pack',
    { type: 'button', dataset: { gesture: 'drag' }, 'aria-label': `${plain(s.headline)}. Open the pack` },
    h('span.pack__strip', { 'aria-hidden': 'true' }),
    text('span.pack__side', s.side),
    h('span.pack__title', {}, s.headline ?? ''),
    text('span.pack__meta', s.meta),
  );
  const open = () => {
    if (opened) return;
    opened = true;
    el.classList.add('pack--open');
    ctx.fx?.('rustle');
    setTimeout(() => ctx.next(), reducedMotion() ? 0 : 700);
  };
  el.addEventListener('pointerup', open);
  el.addEventListener('click', (e) => e.detail === 0 && open()); // keyboard
  return {
    el: h('section.screen.screen--pack', {}, el, text('p.hint.hint--pulse', s.hint)),
    step: (dir) => {
      if (dir < 0) return false;
      open();
      return true;
    },
  };
}

// Top artists video message: your #1's highlight reel, full screen, with
// only his name on it. Without a clip, his card floats there instead.
function reel(s, ctx) {
  const frame = h('div.reel', { 'aria-hidden': 'true' }, h('div.reel__card', {}, face(s.image, s.headline, 'reel__face')));
  return {
    onHide: clipIn(frame, s, ctx),
    el: h(
      'section.screen.screen--reel',
      {},
      frame,
      h('div.reel__lower', {}, text('p.kicker', s.kicker), rich('h1.headline', s.headline), text('p.meta', s.meta)),
    ),
  };
}

// Listening Place: your stadium fills the screen as a looping video, wider
// than the phone. Drag sideways, or tilt the phone, to look around; rain or
// snow falls in front of it. Taps and vertical swipes still move the story.
function stadium(s) {
  const still = reducedMotion() || !has(s.video);
  const media = still
    ? img(s.poster, 'stadium__media')
    : h('video.stadium__media', { muted: true, playsinline: true, loop: true, autoplay: true, preload: 'auto', poster: s.poster, disablepictureinpicture: true }, h('source', { src: s.video, type: 'video/mp4' }));
  if (media && !still) media.muted = true; // the attribute alone doesn't count for autoplay everywhere
  const scene = h('div.stadium__scene', {}, media);
  const weather = has(s.weather) && !still ? h('canvas.stadium__weather') : null;
  const view = h('div.stadium', { dataset: { gesture: 'look' }, 'aria-hidden': 'true' }, scene, weather);
  const tilt = h('button.stadium__tilt', { type: 'button', hidden: true }, 'Tilt to look around');
  const hint = has(s.hint) ? h('p.stadium__hint', {}, icon('drag'), h('span', {}, s.hint), tilt) : null;
  const el = h(
    'section.screen.screen--stadium',
    {},
    view,
    h('div.stadium__top', {}, text('p.kicker', s.kicker), rich('h1.headline', s.headline)),
    h('div.stadium__bottom', {}, hint, rich('p.body', s.body)),
  );

  // pan: 0 is the left edge of the scene, 1 the right edge.
  let pan = still ? 0.5 : 0.3;
  let target = 0.5;
  let velocity = 0;
  let drag = null;
  let tiltFrom = null;
  let tiltBase = 0.5;
  let frame = 0;
  let stopWeather = () => {};
  const room = () => Math.max(0, scene.offsetWidth - view.offsetWidth);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const paint = () => {
    scene.style.transform = `translateX(${-pan * room()}px)`;
  };
  const moved = () => el.classList.add('stadium--moved');

  function tick() {
    if (!drag) {
      target = clamp(target + velocity);
      velocity *= 0.92;
      if (Math.abs(velocity) < 0.0002) velocity = 0;
    }
    pan += (target - pan) * (drag ? 0.5 : 0.08);
    paint();
    frame = requestAnimationFrame(tick);
  }

  view.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, from: target, last: e.clientX, t: performance.now() };
    velocity = 0;
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag || !room()) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) moved();
    target = clamp(drag.from - dx / room());
    const now = performance.now();
    velocity = (-(e.clientX - drag.last) / room()) * Math.min(1, 16 / Math.max(1, now - drag.t));
    drag.last = e.clientX;
    drag.t = now;
  });
  const release = () => {
    drag = null;
    tiltBase = target;
    tiltFrom = null;
  };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);

  // Tilting left and right turns your head. iPhones ask first, from a tap.
  const onTilt = (e) => {
    if (e.gamma == null || drag) return;
    tiltFrom ??= e.gamma;
    const next = clamp(tiltBase + (e.gamma - tiltFrom) / 50);
    if (Math.abs(next - target) > 0.01) moved();
    target = next;
    velocity = 0;
  };
  const listenTilt = () => window.addEventListener('deviceorientation', onTilt);
  const askTilt = globalThis.DeviceOrientationEvent?.requestPermission;
  const touch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (typeof askTilt === 'function' && touch && !still) {
    tilt.hidden = false;
    tilt.addEventListener('click', () => {
      askTilt
        .call(globalThis.DeviceOrientationEvent)
        .then((state) => {
          if (state !== 'granted') return;
          listenTilt();
          tilt.hidden = true;
        })
        .catch(() => (tilt.hidden = true));
    });
  }

  // The scene's shape comes from the video (or the still) once it loads.
  const fit = () => {
    const [w, hgt] = media?.videoWidth ? [media.videoWidth, media.videoHeight] : [media?.naturalWidth, media?.naturalHeight];
    if (w && hgt) scene.style.setProperty('--a', (w / hgt).toFixed(3));
    paint();
  };
  media?.addEventListener(still ? 'load' : 'loadedmetadata', fit);

  return {
    el,
    shareData: () => shareOf(s),
    onShow: () => {
      fit();
      if (!still) {
        media?.play?.().catch(() => {}); // low-power mode: the poster stays
        if (typeof askTilt !== 'function') listenTilt();
        stopWeather = startWeather(weather, s.weather, { shift: () => pan * room() });
      }
      frame = requestAnimationFrame(tick);
    },
    onHide: () => {
      cancelAnimationFrame(frame);
      stopWeather();
      window.removeEventListener('deviceorientation', onTilt);
      media?.pause?.();
    },
  };
}


// Top artists: one trading card per player, #5 → #1, with the cards still
// in the pack waiting behind it. Tap to flip; #1 is the rare one.
function card(s, ctx) {
  const front = h(
    'div.card__face.card__front',
    {},
    face(s.image, s.headline, 'card__photo'),
    h('h2.card__name', {}, keep(s.headline ?? '')),
    text('p.card__meta', s.meta),
    grid(s.grid),
    h('div.card__spine', { 'aria-hidden': 'true' }, text('span', s.spineTitle), text('span', s.spineLabel), text('b', s.spineNo)),
  );
  const back = h('div.card__face.card__back', {}, text('p.card__meta', s.kicker), h('h2.card__name', {}, keep(s.headline ?? '')), lines(s.back?.lines));
  const el = h(
    'div.card',
    { class: has(s.rare) ? 'card--rare' : '', dataset: { gesture: 'tap' }, role: 'button', tabindex: '0', 'aria-pressed': 'false', 'aria-label': `Flip the card for ${plain(s.headline)}` },
    front,
    back,
  );
  const flip = () => {
    el.setAttribute('aria-pressed', String(el.classList.toggle('card--flipped')));
    ctx.fx?.('flick');
  };
  el.addEventListener('click', flip);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') flip();
  });
  // The cards still waiting in the pack: four behind #5, none behind #1.
  const behind = Math.max(0, Math.min(4, (Number(s.rank) || 1) - 1));
  return {
    el: h(
      'section.screen.screen--card',
      { class: has(s.rare) ? 'screen--rare' : '' },
      h('div.card-intro', {}, text('p.rank', s.kicker), rich('h1.heading', s.heading), rich('p.subline', s.subline)),
      h('div.pile', {}, Array.from({ length: behind }, (_, i) => h(`i.pile__layer.pile__layer--${i + 1}`)), el),
      text('p.hint', s.hint),
    ),
    shareData: () => shareOf(s, { headline: s.headline, lines: [...gridLines(s.grid), ...(s.back?.lines ?? [])].filter(has).map(plain) }),
  };
}

// Recap cards, league awards: cards side by side; swipe through them. The
// Share button shares the card in view.
function slide(it, ctx) {
  return h(
    'article.slide',
    { class: has(it.you) ? 'slide--you' : '' },
    text('p.kicker', it.kicker),
    it.collage ? collage(it.collage) : null,
    'face' in it ? face(it.face, it.title, 'face--l') : null,
    has(it.image) ? face(it.image, it.title, 'face--l') : null,
    has(it.title) ? h('h2.slide__title', { style: word(it.title) }, it.title) : null,
    text('p.meta', it.meta),
    rich('p.body', it.body),
    grid(it.grid),
    it.lists?.length
      ? h(
          'div.columns',
          {},
          it.lists.map((l) =>
            h('div.column', {}, h('h3.column__title', {}, l.title), h('ol.mini', {}, l.items.map((x) => h('li', {}, h('span.mini__n', {}, String(x.n)), ' ', x.title))))),
        )
      : null,
    lines(it.stats, 'stats'),
    lines(it.lines),
    has(it.you) ? h('p.slide__you', {}, it.you) : null,
    has(it.brand) ? h('footer.slide__brand', {}, h('b', {}, 'TOUCHBACK'), h('span', {}, ctx.site)) : null,
  );
}

function carousel(s, ctx) {
  const items = s.items ?? [];
  const dots = items.map(() => h('i'));
  const track = h('div.carousel', { dataset: { gesture: 'pan-x' } }, items.map((it) => slide(it, ctx)));
  let current = 0;
  const slides = () => [...track.children];
  const setDot = () => dots.forEach((d, i) => d.classList.toggle('on', i === current));
  // The slide whose center is nearest the track's center is the current one.
  track.addEventListener('scroll', () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    const dist = (el) => Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
    const best = slides().reduce((b, el, i, all) => (dist(el) < dist(all[b]) ? i : b), 0);
    if (best !== current) {
      current = best;
      setDot();
    }
  });
  const goTo = (i) => {
    const el = slides()[i];
    if (el) track.scrollTo({ left: el.offsetLeft - (track.clientWidth - el.offsetWidth) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  setDot();
  return {
    el: h('section.screen.screen--carousel', {}, text('p.hint', s.hint), track, h('div.dots', { 'aria-hidden': 'true' }, dots)),
    shareData: () => {
      const it = items[current] ?? {};
      if (it.share === false) return null;
      return {
        kicker: plain(it.kicker),
        headline: plain(it.title),
        meta: plain(it.meta),
        body: plain(it.body),
        lines: [
          ...gridLines(it.grid),
          ...(it.lists ?? []).map((l) => `${l.title}: ${l.items.map((x) => x.title).join(', ')}`),
          ...(it.stats ?? []),
          ...(it.lines ?? []),
          it.you,
        ]
          .filter(has)
          .map(plain),
      };
    },
    // Arrow keys move the carousel before they move the story.
    step: (dir, source) => {
      if (source !== 'key' || (dir > 0 ? current >= items.length - 1 : current <= 0)) return false;
      goTo(current + dir);
      return true;
    },
  };
}

// Roster evolution: draft day and the final whistle, one page each. Swipe
// between them or use the tabs.
function compare(s) {
  const lists = s.lists ?? [];
  let at = 0;
  const pages = lists.map((l) => h('div.page', { role: 'tabpanel', 'aria-label': l.title }, rows(l.items, { pictures: true, cls: '.rows--compact' })));
  const track = h('div.pages', { dataset: { gesture: 'pan-xy' } }, pages);
  const tabs = lists.map((l, i) => h('button.tab', { type: 'button', role: 'tab', dataset: { gesture: 'tap' }, onclick: () => go(i) }, l.title));
  const paint = () => tabs.forEach((t, i) => t.setAttribute('aria-selected', String(i === at)));
  const go = (i) => {
    at = i;
    track.scrollTo({ left: i * track.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
    paint();
  };
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== at && pages[i]) {
      at = i;
      paint();
    }
  });
  paint();
  return {
    el: h('section.screen.screen--compare', {}, text('p.hint', s.hint), h('div.tabs', { role: 'tablist' }, tabs), track, text('p.note', s.note)),
    step: (dir, source) => {
      if (source !== 'key' || (dir > 0 ? at >= lists.length - 1 : at <= 0)) return false;
      go(at + dir);
      return true;
    },
  };
}

// Final standing: your bracket path, one round per tap. Rounds still to
// come show as empty slots.
function bracket(s, ctx) {
  const games = s.items ?? [];
  let shown = 0;
  const roundEls = games.map((g) =>
    h(
      'li.match',
      { class: g.result ? `match--${String(g.result).toLowerCase()}` : '' },
      h('span.match__name', {}, g.title ?? ''),
      text('span.match__meta', g.meta),
      h('span.match__score', {}, text('b', g.value), text('span.match__result', g.label)),
      rich('span.match__note', g.body),
    ),
  );
  const hint = text('p.hint', s.hint);
  const section = h(
    'section.screen.screen--bracket',
    {},
    h('div.stack', {}, text('p.kicker', s.kicker), rich('h1.heading', s.heading), h('ol.ladder', {}, roundEls), rich('p.body.bracket__outcome', s.body)),
    hint,
  );
  const reveal = () => {
    shown++;
    roundEls.forEach((r, i) => r.classList.toggle('match--shown', i < shown));
    const done = shown >= games.length;
    section.classList.toggle('is-complete', done);
    if (hint) hint.hidden = done;
  };
  reveal();
  return {
    el: section,
    step: (dir) => {
      if (dir < 0 || shown >= games.length) return false;
      reveal();
      ctx.fx?.('hit');
      return true;
    },
  };
}

// Audio Twin: a face in a ring, who they are, four small facts.
function profile(s) {
  return {
    el: h(
      'section.screen.screen--profile',
      {},
      h(
        'div.stack',
        {},
        face(s.face, s.headline, 'face--ring'),
        text('p.kicker', s.kicker),
        rich('h1.headline', s.headline),
        text('p.meta', s.meta),
        grid(s.grid),
        rich('p.body', s.body),
        lines(s.lines),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

// Audio Twin "How you're connected": two sides joined by a line. Used for
// head-to-head games and for the start/sit call that hurt most.
function side(p) {
  return h(
    'div.side',
    {},
    face(p.face || p.image, p.title, 'face--m'),
    h('span.side__title', {}, p.title ?? ''),
    text('span.side__value', p.value),
    text('span.side__label', p.label),
  );
}

function versus(s) {
  const pairs = (s.pairs ?? []).filter((p) => p?.left && p?.right);
  return {
    el: h(
      'section.screen.screen--versus',
      {},
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        rich('h1.heading', s.heading),
        pairs.map((p) =>
          h(
            'div.pair',
            { class: has(p.winner) ? `pair--${p.winner}` : '' },
            text('p.pair__caption', p.caption),
            h('div.pair__sides', {}, side(p.left), h('span.pair__link', { 'aria-hidden': 'true' }), side(p.right)),
            rich('p.pair__note', p.note),
          ),
        ),
        rich('p.body', s.body),
        lines(s.lines),
      ),
    ),
    shareData: () =>
      shareOf(s, {
        lines: [
          ...pairs.map((p) => [has(p.caption) ? `${plain(p.caption)}:` : null, p.left.title, p.left.value, '–', p.right.value, p.right.title].filter(has).join(' ')),
          ...(s.lines ?? []).map(plain),
        ],
      }),
  };
}

function guess(s) {
  const out = h('output.big', {}, '30');
  const input = h('input', { type: 'range', min: '20', max: '40', step: '0.5', value: '30', dataset: { gesture: 'pan-x' } });
  input.addEventListener('input', () => (out.textContent = input.value));
  const answer = h('p.body', { hidden: true }, `Answer: ${s.answer}`);
  const lock = h('button.pill', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => (answer.hidden = false) }, 'Lock it in');
  return { el: h('section.screen.screen--guess', {}, h('div.stack', {}, text('h1.headline', s.headline), out, input, lock, answer), text('p.hint', s.hint)) };
}

// Exit ("Play Wrapped Party"): send it to the league, or go again.
function end(s, ctx) {
  return {
    el: h(
      'section.screen.screen--end',
      {},
      h(
        'div.stack',
        {},
        rich('h1.headline', s.headline),
        rich('p.subline', s.subline),
        h(
          'div.actions',
          {},
          h('button.pill', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.invite() }, 'Send it to your league'),
          h('button.pill.pill--ghost', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.restart() }, 'Watch again'),
          h('button.pill.pill--ghost', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.exit() }, 'Pick another league'),
        ),
      ),
    ),
  };
}

const RENDERERS = { teaser, stat, player, feature, countdown, reel, stadium, list, crate, pack, card, carousel, compare, bracket, profile, versus, guess, end };

// The screen types story.json may use (checked by the tests).
export const SCREEN_TYPES = Object.keys(RENDERERS);

export function renderScreen(screen, ctx) {
  const render = RENDERERS[screen.type] ?? stat;
  const out = render(screen, ctx);
  out.el.dataset.type = screen.type;
  out.el.dataset.kind = screen.kind;
  return out;
}
