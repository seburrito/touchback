// Motion: the broadcast wipe between chapters and the scoreboard counters.
// Entrances themselves are CSS (app.css, "Motion"). Everything here steps
// aside when the reader asks for reduced motion.

import { h } from './dom.js';

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// ---- Wipe -----------------------------------------------------------------------

// A new chapter wipes the old screen away like a TV graphic: a slanted band
// in the new chapter's color sweeps left to right (right to left going
// back), the old screen, in its own colors, still showing ahead of it. The
// new screen is already live underneath, so no tap is lost; the next
// screen just ends the wipe. At the story's start there is no old screen:
// the band wipes the bare background away.
export function wipe(before, oldEl, { accent, kind, back = false }) {
  const dataset = Object.fromEntries(Object.entries({ accent, kind }).filter(([, v]) => v));
  // Moving a node restarts its CSS animations: the old screen stays as it was.
  oldEl?.classList.remove('enter', 'enter-back', 'enter--wipe');
  const old = h('div.wipe__old', { dataset }, h('div.atmos'), oldEl);
  const el = h(
    'div.wipe',
    { class: back ? 'wipe--back' : '', 'aria-hidden': 'true', inert: true },
    old,
    h('div.wipe__trail'),
    h('div.wipe__band'),
    h('div.wipe__edge'),
  );
  before.before(el);
  const done = () => el.remove();
  el.addEventListener('animationend', (e) => e.target === el && done());
  return done;
}

// ---- Counters ---------------------------------------------------------------------

// Numbers in a value: "1,585", "207.9", "−175", "+131", "$85", "88.4%",
// "98–84". Not ranks ("13th", "2nd toughest"), digits inside a word ("WR26",
// "QB2") or the total in "8 of 16": those stay as they are.
const NUM = /[+\-−]?\d[\d,]*(?:\.\d+)?/g;

export function counterParts(text) {
  const parts = [];
  for (const m of text.matchAll(NUM)) {
    let raw = m[0];
    let index = m.index;
    const prevCh = text[index - 1] ?? '';
    // A minus inside "5-9" is a dash, not a sign.
    if (/^[+\-−]/.test(raw) && index > 0 && !/[\s(]/.test(prevCh)) {
      raw = raw.slice(1);
      index += 1;
    }
    const before = text.slice(0, index);
    const after = text.slice(index + raw.length);
    if (/\p{L}$/u.test(before) || /^(st|nd|rd|th)\b/i.test(after)) continue;
    if (/\bof\s*$/i.test(before)) continue;
    const sign = /^[+\-−]/.test(raw) ? raw[0] : '';
    const digits = raw.slice(sign.length);
    const value = Number(digits.replace(/,/g, ''));
    if (!Number.isFinite(value) || value === 0) continue;
    parts.push({ index, length: raw.length, sign, value, decimals: (digits.split('.')[1] ?? '').length, comma: digits.includes(',') });
  }
  return parts;
}

// The text at progress t (0 → 1) of the count.
export function counterText(text, parts, t) {
  let out = '';
  let at = 0;
  for (const p of parts) {
    const v = p.value * t;
    const n = v.toLocaleString('en-US', {
      minimumFractionDigits: p.decimals,
      maximumFractionDigits: p.decimals,
      useGrouping: p.comma,
    });
    out += text.slice(at, p.index) + p.sign + n;
    at = p.index + p.length;
  }
  return out + text.slice(at);
}

const easeOut = (t) => 1 - (1 - t) ** 4;

// Counts the numbers in el up from zero, like a scoreboard, starting after
// delay ms. The final text is put back exactly.
export function countUp(el, { delay = 0, duration = 1100 } = {}) {
  if (el.children.length) return; // marked-up values stay as they are
  const text = el.textContent;
  const parts = counterParts(text);
  if (!parts.length) return;
  el.dataset.counting = '';
  el.textContent = counterText(text, parts, 0);
  let start = null;
  const frame = (now) => {
    if (!el.isConnected) return;
    start ??= now + delay;
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    el.textContent = t < 1 ? counterText(text, parts, easeOut(t)) : text;
    if (t < 1) requestAnimationFrame(frame);
    else delete el.dataset.counting;
  };
  requestAnimationFrame(frame);
}

// When an element's entrance starts: the animation-delay of the element or
// its nearest animated ancestor inside the screen.
function entranceDelay(el, root) {
  for (let n = el; n && n !== root.parentElement; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.animationName && s.animationName !== 'none') return parseFloat(s.animationDelay) * (s.animationDelay.endsWith('ms') ? 1 : 1000) || 0;
  }
  return 0;
}

// Runs a new screen's counters. Only forward: going back shows the numbers
// as they are.
export function playScreen(screenEl, dir) {
  if (dir < 0 || reducedMotion()) return;
  for (const el of screenEl.querySelectorAll('.big, .grid dd, .side__value')) {
    countUp(el, { delay: entranceDelay(el, screenEl) + 120, duration: el.matches('.big') ? 1200 : 900 });
  }
}
