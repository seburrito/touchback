// The story engine: turns the story definition (story.json) and one
// manager's Wrap into the flat list of screens the player shows.
// Pure functions only, so it runs in the browser and in the Node tests.
// How to write story.json: see src/story/README.md.

import { playerHeadshotUrl, sleeperAvatarUrl } from '../data/sleeper.js';
import { fmt, fmtMoney, fmtPts, fmtRecord, ordinal } from '../format.js';

// ---- Formatters: {path|name} or {path|name:arg} -----------------------------

const MINUS = '−';

export const FORMATTERS = {
  pts: (v) => fmtPts(v),
  int: (v) => fmt(v),
  num: (v, d = '1') => fmt(v, Number(d)),
  ordinal: (v) => ordinal(v),
  record: (v) => fmtRecord(v),
  pct: (v, d = '0') => `${fmt(v * 100, Number(d))}%`,
  money: (v) => fmtMoney(v),
  abs: (v) => Math.abs(v),
  signed: (v, d = '0') => (v > 0 ? '+' : v < 0 ? MINUS : '') + fmt(Math.abs(v), Number(d)),
  // vsAverage → "32 above" / "12 below" / "right at"
  vs: (v, d = '0') => {
    const shown = fmt(Math.abs(v), Number(d));
    if (Number(shown.replace(/,/g, '')) === 0) return 'right at';
    return `${shown} ${v > 0 ? 'above' : 'below'}`;
  },
  // {gamesMissed|count:game} → "1 game" / "25 games"; irregular: count:injury/injuries
  count: (v, words = 'item') => {
    const [one, many = `${one}s`] = words.split('/');
    return `${fmt(v)} ${v === 1 ? one : many}`;
  },
  // [13, 14] → "13th place"
  place: (v) => `${ordinal(Array.isArray(v) ? v[0] : v)} place`,
  list: (v) => {
    const a = (v ?? []).filter((x) => x != null && x !== '');
    return a.length <= 1 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
  },
  upper: (v) => String(v).toUpperCase(),
  lower: (v) => String(v).toLowerCase(),
  headshot: (v) => (v ? playerHeadshotUrl(v) : ''),
  avatar: (v) => sleeperAvatarUrl(v, true),
  // A team from the wrap ({ avatar, teamAvatarUrl }) → its picture, or ''
  // (the screen then shows the initial).
  teamAvatar: (t) => t?.teamAvatarUrl || sleeperAvatarUrl(t?.avatar, true) || '',
  or: (v, fallback = '') => (v == null || v === '' ? fallback : v),
};

// ---- Paths and scopes --------------------------------------------------------
// A scope is a list of objects, innermost first: the current list item, the
// chapter's data, then the Wrap itself ({ me, league, chapters }).

function lookup(scopes, path) {
  const parts = path.split('.');
  const head = parts[0];
  const owner = scopes.find((s) => s != null && typeof s === 'object' && Object.hasOwn(s, head));
  if (!owner) return undefined;
  let v = owner[head];
  for (const p of parts.slice(1)) {
    if (v == null) return undefined;
    v = p === 'length' && Array.isArray(v) ? v.length : v[p];
  }
  return v;
}

// ---- Conditions --------------------------------------------------------------
// path, !path, path == 'text', path != 3, path < 1, &&, ||, parentheses.

const TOKEN = /\s*(\(|\)|&&|\|\||==|!=|<=|>=|<|>|!|'[^']*'|-?\d+(?:\.\d+)?|[\w$.]+)/y;

function tokenize(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const start = TOKEN.lastIndex;
    const m = TOKEN.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(start))) break;
      throw new Error(`Bad condition "${src}" at ${start}`);
    }
    out.push(m[1]);
  }
  return out;
}

export function evalCondition(src, scopes) {
  if (typeof src === 'boolean') return src;
  if (src == null || src === '') return true;
  const t = tokenize(String(src));
  let i = 0;
  const operand = () => {
    const tok = t[i++];
    if (tok === '(') {
      const v = or();
      i++; // ')'
      return v;
    }
    if (tok === '!') return !operand();
    if (tok?.startsWith("'")) return tok.slice(1, -1);
    if (/^-?\d/.test(tok)) return Number(tok);
    if (tok === 'true') return true;
    if (tok === 'false') return false;
    if (tok === 'null') return null;
    return lookup(scopes, tok);
  };
  const compare = () => {
    const a = operand();
    const op = t[i];
    if (!['==', '!=', '<', '>', '<=', '>='].includes(op)) return a;
    i++;
    const b = operand();
    switch (op) {
      case '==': return a == b; // eslint-disable-line eqeqeq
      case '!=': return a != b; // eslint-disable-line eqeqeq
      case '<': return a < b;
      case '>': return a > b;
      case '<=': return a <= b;
      default: return a >= b;
    }
  };
  const and = () => {
    let v = compare();
    while (t[i] === '&&') {
      i++;
      const r = compare();
      v = v && r;
    }
    return v;
  };
  const or = () => {
    let v = and();
    while (t[i] === '||') {
      i++;
      const r = and();
      v = v || r;
    }
    return v;
  };
  return Boolean(or());
}

// ---- Templates ---------------------------------------------------------------
// "You scored {value|int} points" → each {…} is a path plus formatters.

export function renderTemplate(template, scopes, missing = []) {
  return template.replace(/\{([^{}]+)\}/g, (_, expr) => {
    const [path, ...pipes] = expr.split('|').map((s) => s.trim());
    let v = lookup(scopes, path);
    const hasFallback = pipes.some((p) => p === 'or' || p.startsWith('or:'));
    if (v == null && !hasFallback) {
      missing.push(path);
      return '–';
    }
    for (const pipe of pipes) {
      const [name, ...args] = pipe.split(':');
      const f = FORMATTERS[name];
      if (!f) throw new Error(`Unknown formatter "${name}" in {${expr}}`);
      v = f(v, ...args.join(':').split(',').filter((x) => x !== ''));
    }
    return String(v);
  });
}

// Fields that hold a path or a condition, never text to render.
const RESERVED = new Set(['type', 'if', 'each', 'reverse', 'variantBy', 'variants', 'items', 'item', 'limit', 'pin', 'share', 'fullList', 'lists', 'collage', 'gate', 'highlight', 'id']);
// Arrays under these keys keep every entry that passes its "if"; any other
// array of { text } entries is a list of alternatives: the first match wins.
const MULTI = new Set(['lines', 'stats', 'facts']);

function resolveValue(value, scopes, missing, key) {
  if (typeof value === 'string') return renderTemplate(value, scopes, missing);
  if (Array.isArray(value)) {
    const alternatives = !MULTI.has(key) && value.length && value.every((x) => x && typeof x === 'object' && 'text' in x);
    if (alternatives) {
      const hit = value.find((x) => evalCondition(x.if, scopes));
      return hit ? resolveValue(hit.text, scopes, missing, key) : null;
    }
    return value
      .filter((x) => !(x && typeof x === 'object' && 'if' in x) || evalCondition(x.if, scopes))
      .map((x) => (x && typeof x === 'object' && 'text' in x ? resolveValue(x.text, scopes, missing, key) : resolveValue(x, scopes, missing, key)));
  }
  if (value && typeof value === 'object') return resolveFields(value, scopes, missing);
  return value;
}

function resolveFields(obj, scopes, missing) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (RESERVED.has(k)) continue;
    out[k] = resolveValue(v, scopes, missing, k);
  }
  return out;
}

function withVariant(spec, scopes) {
  if (!spec.variants) return spec;
  const key = lookup(scopes, spec.variantBy ?? 'variant');
  const over = spec.variants[key] ?? spec.variants.default;
  return over ? { ...spec, ...over } : spec;
}

function itemScopes(item, i, count, scopes) {
  const vars = { $item: item, $index: i, $number: i + 1, $first: i === 0, $last: i === count - 1, $count: count };
  return [vars, item, ...scopes];
}

// "items" is a path to an array (each entry rendered with "item") or a
// literal array of template objects (each may carry an "if"). Every entry
// gets "n", its place in the full list. With "pin", a highlighted entry
// that the limit cut off still shows, last, with "pinned: true".
function resolveItems(spec, scopes, missing, { limit } = {}) {
  if (spec.items == null) return null;
  if (typeof spec.items === 'string') {
    const all = lookup(scopes, spec.items);
    if (!Array.isArray(all)) {
      missing.push(spec.items);
      return [];
    }
    const shown = limit ? all.slice(0, limit) : all;
    const prepare = (item, i) => {
      const s = itemScopes(item, i, shown.length, scopes);
      return { s, tpl: withVariant(spec.item ?? {}, s) };
    };
    const render = (item, i, extra) => {
      const { s, tpl } = prepare(item, i);
      const out = { n: i + 1, ...resolveFields(tpl, s, missing), ...resolveExtras(tpl, s, missing), ...extra };
      if (tpl.highlight) out.highlight = evalCondition(tpl.highlight, s);
      return out;
    };
    const out = shown.map((item, i) => render(item, i));
    if (spec.pin && shown.length < all.length && !out.some((x) => x.highlight)) {
      const i = all.findIndex((item, j) => {
        if (j < shown.length) return false;
        const { s, tpl } = prepare(item, j);
        return tpl.highlight && evalCondition(tpl.highlight, s);
      });
      if (i >= 0) out.push(render(all[i], i, { pinned: true }));
    }
    return out;
  }
  const kept = spec.items.filter((x) => evalCondition(x.if, scopes));
  return kept.map((x, i) => {
    const s = itemScopes({}, i, kept.length, scopes);
    const tpl = withVariant(x, s);
    return { n: i + 1, id: x.id, share: x.share === undefined ? undefined : evalCondition(x.share, s), ...resolveFields(tpl, s, missing), ...resolveExtras(tpl, s, missing) };
  });
}

// List-shaped fields beside the text: "fullList" (the Full list sheet),
// "collage" (pictures) and "lists" (several titled lists), each
// { title?, items, item, limit? }.
function resolveExtras(spec, scopes, missing) {
  const out = {};
  const one = (l) => ({ title: renderTemplate(l.title ?? '', scopes, missing), items: resolveItems(l, scopes, missing, { limit: l.limit }) });
  if (spec.fullList) out.fullList = one(spec.fullList);
  if (spec.collage) out.collage = one(spec.collage).items;
  if (spec.lists) out.lists = spec.lists.filter((l) => evalCondition(l.if, scopes)).map(one);
  return out;
}

// ---- Story → screens ---------------------------------------------------------

const INTERACTIVE = new Set(['crate', 'pack', 'carousel', 'compare', 'bracket', 'guess']);

function screenKind(type) {
  if (type === 'teaser') return 'teaser';
  if (INTERACTIVE.has(type)) return 'interactive';
  return 'payoff';
}

function expandScreen(spec, scopes) {
  if (!spec.each) return evalCondition(spec.if, scopes) ? [{ spec, scopes }] : [];
  let list = lookup(scopes, spec.each);
  if (!Array.isArray(list)) return [];
  if (spec.reverse) list = [...list].reverse();
  return list
    .map((item, i) => ({ spec, scopes: itemScopes(item, i, list.length, scopes) }))
    .filter(({ scopes: s }) => evalCondition(spec.if, s));
}

// The chapters that play for this Wrap, each with its screen specs and
// scopes: enabled chapters whose "if" holds, or their fallback screens.
function playableChapters(story, wrap) {
  const root = { me: wrap.me, league: wrap.league, chapters: wrap.chapters };
  const out = [];
  for (const ch of story.chapters) {
    if (ch.enabled === false) continue;
    const data = ch.data ? wrap.chapters[ch.data] : {};
    const scopes = [data ?? {}, root];
    const ok = data != null && evalCondition(ch.if, scopes);
    const specs = ok ? ch.screens : ch.fallback;
    if (!specs?.length) continue;
    const expanded = specs.flatMap((s) => expandScreen(s, scopes));
    if (expanded.length) out.push({ ch, expanded, fallback: !ok });
  }
  return out;
}

export function buildStory(story, wrap) {
  const missing = [];
  const chapters = [];
  const screens = [];
  for (const { ch, expanded, fallback } of playableChapters(story, wrap)) {
    const chapterIndex = chapters.length;
    const chScopes = expanded[0].scopes.slice(-2);
    const track = Array.isArray(ch.track) ? (ch.track.find((t) => evalCondition(t.if, chScopes)) ?? null) : (ch.track ?? null);
    chapters.push({
      id: ch.id,
      n: ch.n,
      title: ch.title,
      act: ch.act,
      accent: ch.accent ?? null,
      track: track && { title: track.title, artist: track.artist, ...(track.spotify ? { spotify: track.spotify } : {}) },
      fallback,
      screenCount: expanded.length,
      firstScreen: screens.length,
    });
    expanded.forEach(({ spec: raw, scopes }, indexInChapter) => {
      const spec = withVariant(raw, scopes);
      const here = [];
      const kind = screenKind(spec.type);
      const share = spec.share != null && kind !== 'teaser' ? evalCondition(spec.share, scopes) : false;
      const items = resolveItems(spec, scopes, here, { limit: spec.limit ?? (spec.type === 'list' ? 5 : null) });
      screens.push({
        id: `${ch.id}.${indexInChapter + 1}`,
        chapterIndex,
        chapterId: ch.id,
        indexInChapter,
        type: spec.type,
        kind,
        gate: spec.gate ?? null,
        share,
        ...resolveFields(spec, scopes, here),
        ...(items ? { items } : {}),
        ...resolveExtras(spec, scopes, here),
      });
      for (const path of here) missing.push(`${ch.id}.${indexInChapter + 1}: {${path}}`);
    });
  }
  return { chapters, screens, missing };
}
