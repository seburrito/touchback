// Placeholder screens: one plain renderer per screen type, showing each
// screen's resolved text. The chapter designs replace these later; the
// contract stays: render(screen, ctx) → { el, shareData?, onShow?, onHide? }.

import { h, img } from './dom.js';

const text = (tag, value) => (value == null || value === '' ? null : h(tag, {}, value));

// Shrinks the big number as the text gets longer ("1,585" vs a team name).
function bigClass(value) {
  const n = String(value ?? '').length;
  return n <= 6 ? 'big' : n <= 10 ? 'big big--m' : n <= 16 ? 'big big--s' : 'big big--xs';
}

const big = (value) => (value == null || value === '' ? null : h(`div.${bigClass(value).replace(/ /g, '.')}`, {}, value));

const lines = (list, cls = 'lines') =>
  list?.length ? h(`ul.${cls}`, {}, list.filter(Boolean).map((l) => h('li', {}, l))) : null;

// The text a payoff screen puts on its share image.
const shareOf = (s, extra = {}) => ({
  kicker: s.kicker,
  headline: s.headline ?? s.heading,
  big: s.big,
  label: s.label,
  meta: s.meta,
  body: [s.body, s.subline].filter(Boolean).join(' '),
  lines: [...(s.stats ?? []), ...(s.lines ?? [])],
  ...extra,
});

function teaser(s) {
  return {
    el: h(
      'section.screen.screen--teaser',
      {},
      h('div.stack', {}, text('h1.headline', s.headline), text('p.subline', s.subline)),
      s.hint ? h('p.hint.hint--pulse', {}, s.hint) : null,
    ),
  };
}

function stat(s) {
  return {
    el: h(
      'section.screen.screen--stat',
      {},
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        text('h1.headline', s.headline),
        big(s.big),
        text('p.label', s.label),
        text('p.body', s.body),
        lines(s.stats, 'stats'),
        lines(s.lines),
        text('p.note', s.note),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

function player(s) {
  return {
    el: h(
      `section.screen.screen--player.screen--${s.type}`,
      {},
      h(
        'div.stack',
        {},
        text('p.kicker', s.kicker),
        img(s.image, 'headshot'),
        text('h1.headline', s.headline),
        text('p.meta', s.meta),
        big(s.big),
        text('p.label', s.label),
        text('p.body', s.body),
        lines(s.lines),
      ),
    ),
    shareData: () => shareOf(s),
  };
}

function listRow(item, i) {
  return h(
    'li.row',
    { class: item.highlight ? 'row--you' : '' },
    h('span.row__n', {}, item.number ?? i + 1),
    item.image ? img(item.image, 'row__img') : null,
    h('span.row__text', {}, h('span.row__title', {}, item.title), text('span.row__meta', item.meta)),
    text('span.row__value', item.value),
  );
}

function list(s) {
  return {
    el: h(
      'section.screen.screen--list',
      {},
      h('div.stack', {}, text('h1.heading', s.heading), text('p.subline', s.subline), h('ol.rows', {}, (s.items ?? []).map(listRow))),
    ),
    shareData: () => shareOf(s, { items: s.items }),
  };
}

function bracket(s) {
  return {
    el: h(
      'section.screen.screen--bracket',
      {},
      h('div.stack', {}, text('p.kicker', s.kicker), text('p.meta', s.meta), big(s.big), text('p.label', s.label), text('p.body', s.body)),
    ),
    shareData: () => shareOf(s),
  };
}

// A trading card that flips on tap.
function card(s) {
  const front = h(
    'div.card__face.card__front',
    {},
    text('p.card__rank', s.kicker),
    img(s.image, 'headshot'),
    text('h1.headline', s.headline),
    text('p.meta', s.meta),
    big(s.big),
    text('p.label', s.label),
    lines(s.stats, 'stats'),
  );
  const back = h('div.card__face.card__back', {}, text('p.card__rank', s.kicker), text('h2.headline', s.headline), lines(s.back?.lines));
  const el = h('div.card', { dataset: { gesture: 'tap' }, role: 'button', tabindex: '0', 'aria-label': `Flip card ${s.kicker ?? ''}` }, front, back);
  const flip = () => el.classList.toggle('card--flipped');
  el.addEventListener('click', flip);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') flip();
  });
  return {
    el: h('section.screen.screen--card', {}, el, text('p.hint', s.hint)),
    shareData: () => shareOf(s),
  };
}

// Horizontal swipe through cards; shares the card in view.
function carousel(s) {
  const items = s.items ?? [];
  const dots = items.map(() => h('i'));
  const track = h(
    'div.carousel',
    { dataset: { gesture: 'pan-x' } },
    items.map((it) =>
      h(
        'article.slide',
        {},
        text('p.kicker', it.kicker),
        img(it.image, 'headshot'),
        text('h2.headline', it.title),
        text('p.meta', it.meta),
        text('p.body', it.body),
        lines(it.stats, 'stats'),
        lines(it.lines),
      ),
    ),
  );
  let current = 0;
  const slides = () => [...track.children];
  const setDot = () => dots.forEach((d, i) => d.classList.toggle('on', i === current));
  // The slide whose center is nearest the track's center is the current one.
  track.addEventListener('scroll', () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    slides().forEach((el, i) => {
      const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
      if (d < Math.abs(slides()[best].offsetLeft + slides()[best].offsetWidth / 2 - mid)) best = i;
    });
    if (best !== current) {
      current = best;
      setDot();
    }
  });
  const goTo = (i) => {
    const el = slides()[i];
    if (el) track.scrollTo({ left: el.offsetLeft - (track.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  };
  setDot();
  return {
    el: h('section.screen.screen--carousel', {}, text('p.hint', s.hint), track, h('div.dots', { 'aria-hidden': 'true' }, dots)),
    shareData: () => {
      const it = items[current] ?? {};
      return it.share === false ? null : { kicker: it.kicker, headline: it.title, meta: it.meta, body: it.body, lines: [...(it.stats ?? []), ...(it.lines ?? [])] };
    },
    keys: {
      // Arrow keys move the carousel before they move the story.
      next: () => {
        if (current >= items.length - 1) return false;
        goTo(current + 1);
        return true;
      },
      prev: () => {
        if (current <= 0) return false;
        goTo(current - 1);
        return true;
      },
    },
  };
}

function compare(s) {
  return {
    el: h(
      'section.screen.screen--compare',
      {},
      text('p.hint', s.hint),
      h(
        'div.columns',
        { dataset: { gesture: 'pan-y' } },
        (s.lists ?? []).map((l) => h('div.column', {}, h('h2.heading', {}, l.title), h('ol.rows.rows--compact', {}, l.items.map(listRow)))),
      ),
    ),
  };
}

function pack(s, ctx) {
  const el = h(
    'button.pack',
    { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.next() },
    text('span.pack__title', s.headline),
    text('span.pack__meta', s.meta),
  );
  return { el: h('section.screen.screen--pack', {}, el, text('p.hint', s.hint)) };
}

function guess(s) {
  const out = h('output.big', {}, '30');
  const input = h('input', { type: 'range', min: '20', max: '40', step: '0.5', value: '30', dataset: { gesture: 'pan-x' } });
  input.addEventListener('input', () => (out.textContent = input.value));
  const answer = h('p.body', { hidden: true }, `Answer: ${s.answer}`);
  const lock = h('button.pill', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => (answer.hidden = false) }, 'Lock it in');
  return { el: h('section.screen.screen--guess', {}, h('div.stack', {}, text('h1.headline', s.headline), out, input, lock, answer), text('p.hint', s.hint)) };
}

function end(s, ctx) {
  return {
    el: h(
      'section.screen.screen--end',
      {},
      h(
        'div.stack',
        {},
        text('h1.headline', s.headline),
        text('p.subline', s.subline),
        h(
          'div.actions',
          {},
          h('button.pill', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.restart() }, 'Watch again'),
          h('button.pill.pill--ghost', { type: 'button', dataset: { gesture: 'tap' }, onclick: () => ctx.exit() }, 'Pick another league'),
        ),
      ),
    ),
  };
}

const RENDERERS = { teaser, stat, player, countdown: player, list, bracket, card, carousel, compare, pack, guess, end };

// The screen types story.json may use (checked by the tests).
export const SCREEN_TYPES = Object.keys(RENDERERS);

export function renderScreen(screen, ctx) {
  const render = RENDERERS[screen.type] ?? stat;
  const out = render(screen, ctx);
  out.el.dataset.type = screen.type;
  out.el.dataset.kind = screen.kind;
  return out;
}
