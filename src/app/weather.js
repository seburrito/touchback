// Rain and snow for the stadium (chapter 18), drawn on a canvas over the
// video. Baked into the video, their noise would triple its size. The drops
// sit at different depths, and shift with the view as you look around, the
// near ones most.

const RAIN = {
  count: 150,
  make: (w, h) => {
    const z = Math.random(); // 0 far … 1 near
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      z,
      len: 9 + z * 22,
      speed: 700 + z * 900,
      alpha: 0.18 + z * 0.35,
      width: z > 0.75 ? 1.6 : 1,
    };
  },
};

const SNOW = {
  count: 120,
  make: (w, h) => {
    const z = Math.random();
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      z,
      r: 0.8 + z * 2.8,
      speed: 22 + z * 60,
      sway: 8 + z * 20,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.45 + z * 0.5,
    };
  },
};

const SLANT = 0.2; // radians from vertical, like wind from the left

// kind: 'rain' or 'snow'. shift(): how far the view has panned, in CSS
// pixels. Returns a function that stops it.
export function startWeather(canvas, kind, { shift = () => 0 } = {}) {
  const spec = kind === 'snow' ? SNOW : kind === 'rain' ? RAIN : null;
  const ctx = canvas?.getContext?.('2d');
  if (!spec || !ctx) return () => {};
  let w = 0;
  let h = 0;
  let dpr = 1;
  let drops = [];
  let frame = 0;
  let last = performance.now();
  let t = 0;

  const resize = () => {
    dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    if (box.width === w && box.height === h) return;
    w = box.width;
    h = box.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    drops = Array.from({ length: spec.count }, () => spec.make(w, h));
  };

  const wrapX = (x) => ((x % w) + w) % w;

  function draw(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pan = shift();
    if (kind === 'rain') {
      ctx.lineCap = 'round';
      for (const d of drops) {
        d.y += d.speed * dt;
        d.x += d.speed * dt * Math.tan(SLANT);
        if (d.y - d.len > h) {
          d.y = -d.len;
          d.x = Math.random() * w;
        }
        const x = wrapX(d.x - pan * (0.15 + d.z * 0.5));
        ctx.strokeStyle = `rgba(210, 225, 255, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(x, d.y);
        ctx.lineTo(x - Math.sin(SLANT) * d.len, d.y - Math.cos(SLANT) * d.len);
        ctx.stroke();
      }
    } else {
      for (const d of drops) {
        d.y += d.speed * dt;
        if (d.y - d.r > h) {
          d.y = -d.r;
          d.x = Math.random() * w;
        }
        const x = wrapX(d.x + Math.sin(t * 0.9 + d.phase) * d.sway - pan * (0.15 + d.z * 0.5));
        ctx.fillStyle = `rgba(255, 255, 255, ${d.alpha})`;
        ctx.beginPath();
        ctx.arc(x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    frame = requestAnimationFrame(draw);
  }

  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
