// Tiny DOM helpers. Text always goes in as text nodes: team names and
// usernames are user content, so nothing here ever sets innerHTML.

export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.classList.add(...String(v).split(/\s+/).filter(Boolean));
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object')
      for (const [prop, val] of Object.entries(v)) el.style.setProperty(prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), val);
    else if (k === 'text') el.textContent = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

// Replaces an element's children, except those marked data-keep: the
// music's embed, which would reload if it were moved.
export function fill(parent, ...children) {
  const kept = [...parent.children].filter((c) => c.hasAttribute('data-keep'));
  for (const c of [...parent.childNodes]) if (!kept.includes(c)) c.remove();
  parent.insertBefore(append(document.createDocumentFragment(), children), kept[0] ?? null);
  return parent;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  back: 'M15 5l-7 7 7 7',
  down: 'M12 4v15M6 13l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6h14v-6',
  list: 'M5 7h14M5 12h14M5 17h9',
  sound: 'M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12',
  muted: 'M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6',
  play: 'M8 5.5v13l10.5-6.5z',
  drag: 'M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18',
};

export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

// Three little bars for the "now playing" pill.
export function equalizer() {
  return h('span.eq', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
}

export function img(src, cls = '') {
  if (!src) return null;
  const el = h(`img${cls ? `.${cls}` : ''}`, { src, alt: '', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
  el.addEventListener('error', () => el.classList.add('broken'), { once: true });
  return el;
}
