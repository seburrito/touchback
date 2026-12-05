// Share images: every payoff screen exports as a 9:16 picture for WhatsApp
// or Instagram stories, with the league name, season and site link
// (PLAN.md, "Screen frame"). Plain for now; the look comes later.

const W = 1080;
const H = 1920;
const PAD = 90;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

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

// Draws text centered (or left-aligned) and returns the new y.
function block(ctx, str, y, { size, weight = 400, color = '#f2f2f2', align = 'center', gap = 1.18, maxLines = 6, maxWidth = W - PAD * 2, x: left = PAD }) {
  if (str == null || str === '') return y;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  const x = align === 'center' ? W / 2 : left;
  const rows = wrap(ctx, str, maxWidth).slice(0, maxLines);
  rows.forEach((r, i) => ctx.fillText(r, x, y + i * size * gap));
  return y + rows.length * size * gap;
}

// The biggest size at which the text fits in two lines.
function fitSize(ctx, str, start, weight, maxWidth = W - PAD * 2) {
  for (let size = start; size > 40; size -= 8) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (wrap(ctx, str, maxWidth).length <= 2) return size;
  }
  return 40;
}

export function drawShareImage(data, { leagueName, season, site, username }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#191919');
  bg.addColorStop(1, '#0b0b0b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  block(ctx, `${leagueName} · ${season}`.toUpperCase(), 110, { size: 34, weight: 700, color: '#9a9a9a' });
  block(ctx, username, 160, { size: 34, color: '#9a9a9a' });

  const hasList = data.items?.length;
  let y = hasList ? 300 : 520;
  y = block(ctx, data.kicker, y, { size: 44, weight: 600, color: '#bdbdbd' }) + 24;
  if (data.headline) y = block(ctx, data.headline, y, { size: fitSize(ctx, data.headline, 96, 800), weight: 800, maxLines: 2 }) + 20;
  y = block(ctx, data.meta, y, { size: 40, color: '#bdbdbd' }) + 30;
  if (data.big) {
    const size = fitSize(ctx, data.big, 300, 900);
    y = block(ctx, data.big, y, { size, weight: 900, gap: 1.02, maxLines: 2 }) + 10;
  }
  y = block(ctx, data.label, y, { size: 48, weight: 600 }) + 40;
  y = block(ctx, data.body, y, { size: 44, color: '#d6d6d6', gap: 1.3 }) + 30;
  for (const l of data.lines ?? []) y = block(ctx, l, y, { size: 40, color: '#d6d6d6', gap: 1.3 }) + 14;

  if (hasList) {
    y += 20;
    data.items.slice(0, 5).forEach((it, i) => {
      ctx.font = `800 56px ${FONT}`;
      ctx.fillStyle = '#7a7a7a';
      ctx.textAlign = 'left';
      ctx.fillText(String(it.number ?? i + 1), PAD, y);
      // Titles and meta start past the rank number.
      block(ctx, it.title, y, { size: 52, weight: 700, align: 'left', maxLines: 1, maxWidth: W - PAD * 2 - 330, x: PAD + 90 });
      ctx.font = `800 52px ${FONT}`;
      ctx.fillStyle = '#f2f2f2';
      ctx.textAlign = 'right';
      if (it.value) ctx.fillText(it.value, W - PAD, y);
      block(ctx, it.meta, y + 66, { size: 34, color: '#9a9a9a', align: 'left', maxLines: 1, maxWidth: W - PAD * 2 - 90, x: PAD + 90 });
      y += 170;
    });
  }

  block(ctx, 'TOUCHBACK', H - 200, { size: 40, weight: 900, color: '#f2f2f2' });
  block(ctx, site, H - 140, { size: 34, color: '#9a9a9a' });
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
