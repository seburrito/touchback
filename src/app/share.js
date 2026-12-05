// Share images: every payoff screen exports as a 9:16 picture for WhatsApp
// or Instagram stories, with the league name, season and site link
// (PLAN.md, "Screen frame"). Drawn in the Prime time look: navy, light
// streaks, the chapter's color, Barlow Condensed for the big type. The
// colors come from the phone's CSS tokens, so the picture matches the screen.

const W = 1080;
const H = 1920;
const PAD = 96;
const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
const BODY = 'Barlow, system-ui, sans-serif';

// The root tokens in app.css (start and loading screens).
const DEFAULT_COLORS = { bg: '#070b18', ink: '#f5f7ff', accent: '#6b95ff', glow: '#2f6bff', onGlow: '#ffffff' };

// Fonts a canvas uses must be loaded first, or it silently falls back.
const FONTS = [`italic 900 100px ${DISPLAY}`, `italic 800 100px ${DISPLAY}`, `400 40px ${BODY}`, `700 40px ${BODY}`];
const loadFonts = () => Promise.all(FONTS.map((f) => document.fonts?.load(f).catch(() => null)));

function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (hex, a) => `rgba(${rgb(hex).join(', ')}, ${a})`;
// color-mix(in srgb, hex p, #000)
const darken = (hex, p) => `rgb(${rgb(hex).map((c) => Math.round(c * p)).join(', ')})`;

const display = (size, weight = 900) => `italic ${weight} ${size}px ${DISPLAY}`;
const body = (size, weight = 400) => `${weight} ${size}px ${BODY}`;

function wrap(ctx, str, maxWidth) {
  const words = String(str).split(/\s+/);
  const out = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

// The biggest size at which the text fits in maxLines without a word
// sticking out.
function fitSize(ctx, str, font, { start, min, maxLines, maxWidth = W - PAD * 2 }) {
  for (let size = start; size > min; size -= 4) {
    ctx.font = font(size);
    const rows = wrap(ctx, str, maxWidth);
    if (rows.length <= maxLines && rows.every((r) => ctx.measureText(r).width <= maxWidth)) return size;
  }
  return min;
}

// A CSS linear-gradient(<angle>) over the whole picture.
function cssGradient(ctx, deg, stops) {
  const t = (deg * Math.PI) / 180;
  const [dx, dy] = [Math.sin(t), -Math.cos(t)];
  const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
  const g = ctx.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function glowSpot(ctx, cx, cy, rx, ry, color, a) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(0.7, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

// The same layers as .atmos in app.css.
function background(ctx, c) {
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  glowSpot(ctx, W, H, W * 0.9, H * 0.45, c.glow, 0.55);
  glowSpot(ctx, 0, 0, W * 0.7, H * 0.35, c.glow, 0.3);
  const clear = rgba(c.glow, 0);
  cssGradient(ctx, 112, [[0.18, clear], [0.184, rgba(c.glow, 0.22)], [0.26, clear]]);
  cssGradient(ctx, 112, [[0.3, clear], [0.303, rgba(c.glow, 0.12)], [0.34, clear]]);
  cssGradient(ctx, 112, [[0.7, 'rgba(255,255,255,0)'], [0.702, 'rgba(255,255,255,0.06)'], [0.73, 'rgba(255,255,255,0)']]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 2);

  // Hash marks down both edges, fading in and out.
  const top = 240;
  const bottom = H - 330;
  for (let y = top; y < bottom; y += 54) {
    const f = (y - top) / (bottom - top);
    ctx.fillStyle = rgba(c.accent, 0.5 * Math.min(1, f / 0.15, (1 - f) / 0.15));
    ctx.fillRect(0, y, 38, 6);
    ctx.fillRect(W - 38, y, 38, 6);
  }

  // The slanted slab across the bottom; the footer sits on it.
  ctx.save();
  ctx.translate(-W * 0.1, H + 65);
  ctx.transform(1, Math.tan((-9 * Math.PI) / 180), 0, 1, 0, 0);
  const w = W * 1.2;
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, rgba(c.glow, 0.6));
  g.addColorStop(0.55, rgba(c.glow, 0.24));
  g.addColorStop(0.8, rgba(c.glow, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, -480, w, 480);
  ctx.restore();
}

// Lays the content out top to bottom. With draw false it only measures,
// so the block can be centered.
function content(ctx, data, c, y, draw) {
  const center = W / 2;
  const text = (str, x, ty, { font, color, align = 'center' }) => {
    if (!draw) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, ty);
  };
  const lines = (str, { font, color, size, gap = 1.18, maxLines = 6 }) => {
    if (str == null || str === '') return;
    ctx.font = font;
    const rows = wrap(ctx, str, W - PAD * 2).slice(0, maxLines);
    rows.forEach((r, i) => text(r, center, y + i * size * gap, { font, color }));
    y += rows.length * size * gap;
  };

  // The kicker is a chip, like on screen.
  if (data.kicker) {
    const k = String(data.kicker).toUpperCase();
    ctx.font = display(46, 800);
    const w = ctx.measureText(k).width + 64;
    if (draw) {
      ctx.fillStyle = c.glow;
      ctx.beginPath();
      ctx.moveTo(center - w / 2 + 16, y);
      ctx.lineTo(center + w / 2, y);
      ctx.lineTo(center + w / 2 - 16, y + 66);
      ctx.lineTo(center - w / 2, y + 66);
      ctx.fill();
    }
    text(k, center, y + 11, { font: display(46, 800), color: c.onGlow });
    y += 66 + 30;
  }
  if (data.headline) {
    const h = String(data.headline).toUpperCase();
    const size = fitSize(ctx, h, display, { start: data.big ? 96 : 132, min: 52, maxLines: 3 });
    lines(h, { font: display(size), color: c.accent, size, gap: 0.92, maxLines: 3 });
    y += 24;
  }
  if (data.meta) {
    lines(data.meta, { font: body(38), color: rgba(c.ink, 0.7), size: 38 });
    y += 26;
  }
  if (data.big) {
    // One line, like on screen; two only if one would get too small.
    const b = String(data.big).toUpperCase();
    const one = fitSize(ctx, b, display, { start: 380, min: 80, maxLines: 1 });
    const size = one >= 200 ? one : Math.max(one, fitSize(ctx, b, display, { start: 380, min: 80, maxLines: 2 }));
    ctx.font = display(size);
    const rows = wrap(ctx, b, W - PAD * 2);
    rows.forEach((r, i) => {
      const ty = y + i * size * 0.88;
      text(r, center + size * 0.03, ty + size * 0.03, { font: display(size), color: darken(c.glow, 0.45) });
      text(r, center, ty, { font: display(size), color: c.accent });
    });
    y += rows.length * size * 0.88 + 16;
  }
  if (data.label) {
    lines(String(data.label).toUpperCase(), { font: display(64, 800), color: c.accent, size: 64, gap: 1 });
    y += 30;
  }
  if (data.body) {
    lines(data.body, { font: body(44), color: rgba(c.ink, 0.9), size: 44, gap: 1.32 });
    y += 24;
  }
  for (const l of data.lines ?? []) {
    lines(l, { font: body(40), color: rgba(c.ink, 0.85), size: 40, gap: 1.3 });
    y += 12;
  }

  // List rows are lower-third bars, as on screen.
  if (data.items?.length) {
    y += 24;
    for (const [i, it] of data.items.slice(0, 6).entries()) {
      // Yours is filled and slanted; the others are bars with a glow edge.
      const you = it.highlight;
      if (draw && you) {
        ctx.fillStyle = c.glow;
        ctx.beginPath();
        ctx.moveTo(PAD - 4, y);
        ctx.lineTo(W - PAD + 20, y);
        ctx.lineTo(W - PAD + 4, y + 128);
        ctx.lineTo(PAD - 20, y + 128);
        ctx.fill();
      } else if (draw) {
        const g = ctx.createLinearGradient(PAD, 0, W - PAD, 0);
        g.addColorStop(0, rgba(c.glow, 0.2));
        g.addColorStop(0.85, rgba(c.glow, 0));
        ctx.fillStyle = g;
        ctx.fillRect(PAD - 20, y, W - PAD * 2 + 40, 128);
        ctx.fillStyle = c.glow;
        ctx.fillRect(PAD - 20, y, 10, 128);
      }
      const strong = you ? c.onGlow : c.accent;
      text(String(it.n ?? i + 1), PAD + 34, y + 28, { font: display(68), color: strong });
      const room = W - PAD * 2 - 330;
      ctx.font = body(48, 700);
      const title = wrap(ctx, it.title ?? '', room)[0] ?? '';
      text(title, PAD + 90, it.meta ? 22 + y : 38 + y, { font: body(48, 700), color: you ? c.onGlow : c.ink, align: 'left' });
      if (it.meta) {
        ctx.font = body(32);
        text(wrap(ctx, it.meta, room)[0] ?? '', PAD + 90, y + 80, { font: body(32), color: you ? rgba(c.onGlow, 0.75) : rgba(c.ink, 0.6), align: 'left' });
      }
      if (it.value) text(String(it.value), W - PAD, y + 30, { font: display(68), color: strong, align: 'right' });
      y += 128 + 14;
    }
  }
  return y;
}

export async function drawShareImage(data, { leagueName, season, site, username, colors }) {
  await loadFonts();
  const c = { ...DEFAULT_COLORS, ...Object.fromEntries(Object.entries(colors ?? {}).filter(([, v]) => v)) };
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  background(ctx, c);

  ctx.textAlign = 'center';
  ctx.font = display(42, 800);
  ctx.fillStyle = c.accent;
  ctx.fillText(`${leagueName} · ${season}`.toUpperCase(), W / 2, 118);
  ctx.font = body(34);
  ctx.fillStyle = rgba(c.ink, 0.7);
  ctx.fillText(username, W / 2, 172);

  // Center the content between the header and the footer slab.
  const [top, bottom] = [300, H - 380];
  const height = content(ctx, data, c, 0, false);
  content(ctx, data, c, Math.max(top, top + (bottom - top - height) / 2), true);

  ctx.textAlign = 'center';
  ctx.font = display(76);
  ctx.fillStyle = c.ink;
  ctx.fillText('TOUCHBACK', W / 2, H - 230);
  ctx.font = body(34);
  ctx.fillStyle = rgba(c.ink, 0.8);
  ctx.fillText(site, W / 2, H - 138);
  return canvas;
}

export const canvasToBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

// Shares the image where the browser can share files (phones), otherwise
// downloads it.
export async function shareOrDownload(blob, filename, title) {
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
