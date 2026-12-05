// Sound effects, made in the browser with the Web Audio API: no files to
// host and nothing to license. A whistle at kickoff, a crowd roar for the
// big reveals, a helmet hit for head-to-heads, the rustle of a card pack,
// the flick of a card and a whoosh under the chapter wipe.

const VOLUME = 0.55;

// context: an AudioContext to play into, e.g. an OfflineAudioContext to
// record the sounds; by default one is made on the first tap.
export function createSfx({ context = null } = {}) {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let ctx = null;
  let out = null;
  let noiseBuf = null;

  function init() {
    if (ctx || !(context || AC)) return;
    ctx = context ?? new AC();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain();
    out.gain.value = VOLUME;
    out.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // ---- Building blocks ------------------------------------------------------------------
  const gain = (v = 0) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  // An envelope: [time offset, level] pairs, linear between them.
  const env = (param, t, points) => {
    param.setValueAtTime(points[0][1], t + points[0][0]);
    for (const [dt, v] of points.slice(1)) param.linearRampToValueAtTime(v, t + dt);
  };
  const noise = (t, dur) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur);
    return src;
  };
  const filter = (type, frequency, Q = 1) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  };
  const osc = (type, frequency, t, dur) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = frequency;
    o.start(t);
    o.stop(t + dur);
    return o;
  };

  // ---- The sounds ------------------------------------------------------------------------
  const SOUNDS = {
    // A referee's pea whistle: a high tone with a fast flutter, some breath.
    whistle(t) {
      const dur = 0.62;
      const tone = osc('sine', 3050, t, dur);
      const flutter = osc('sine', 27, t, dur);
      const depth = gain(180);
      flutter.connect(depth).connect(tone.frequency);
      const g = gain();
      env(g.gain, t, [[0, 0], [0.03, 0.42], [0.5, 0.36], [dur, 0]]);
      tone.connect(g).connect(out);
      const breath = gain();
      env(breath.gain, t, [[0, 0], [0.03, 0.08], [dur, 0]]);
      noise(t, dur).connect(filter('bandpass', 3200, 2)).connect(breath).connect(out);
    },

    // A stadium crowd rising and settling: filtered noise in two layers.
    roar(t) {
      const dur = 3.2;
      const body = gain();
      env(body.gain, t, [[0, 0], [0.6, 0.55], [1.6, 0.42], [dur, 0]]);
      noise(t, dur).connect(filter('bandpass', 650, 0.5)).connect(filter('lowpass', 2400)).connect(body).connect(out);
      const cheer = gain();
      env(cheer.gain, t, [[0, 0], [0.5, 0.18], [1.2, 0.08], [1.7, 0.16], [dur, 0]]);
      noise(t, dur).connect(filter('bandpass', 1700, 1.4)).connect(cheer).connect(out);
    },

    // Two helmets: a low thump, a plastic crack and a short ring.
    hit(t) {
      const thump = osc('sine', 150, t, 0.25);
      thump.frequency.setValueAtTime(150, t);
      thump.frequency.exponentialRampToValueAtTime(45, t + 0.16);
      const tg = gain();
      env(tg.gain, t, [[0, 0.9], [0.2, 0]]);
      thump.connect(tg).connect(out);
      const crack = gain();
      env(crack.gain, t, [[0, 0.7], [0.07, 0]]);
      noise(t, 0.09).connect(filter('bandpass', 2200, 1.5)).connect(crack).connect(out);
      const ring = osc('triangle', 820, t, 0.16);
      const rg = gain();
      env(rg.gain, t, [[0, 0.1], [0.14, 0]]);
      ring.connect(rg).connect(out);
    },

    // Foil tearing: a run of short, bright crackles.
    rustle(t) {
      for (let i = 0; i < 16; i++) {
        const at = t + i * 0.028 + Math.random() * 0.02;
        const len = 0.02 + Math.random() * 0.035;
        const g = gain();
        env(g.gain, at, [[0, 0.12 + Math.random() * 0.22], [len, 0]]);
        noise(at, len).connect(filter('highpass', 2600)).connect(g).connect(out);
      }
    },

    // A card snapped over: one short swish and a tick.
    flick(t) {
      const g = gain();
      env(g.gain, t, [[0, 0], [0.012, 0.4], [0.07, 0]]);
      noise(t, 0.08).connect(filter('bandpass', 3400, 0.8)).connect(g).connect(out);
      const tick = osc('sine', 1800, t + 0.05, 0.02);
      const kg = gain();
      env(kg.gain, t + 0.05, [[0, 0.12], [0.02, 0]]);
      tick.connect(kg).connect(out);
    },

    // Air moving past: noise swept up through a narrow filter.
    whoosh(t) {
      const dur = 0.62;
      const f = filter('bandpass', 380, 1.3);
      f.frequency.setValueAtTime(380, t);
      f.frequency.exponentialRampToValueAtTime(2600, t + 0.48);
      const g = gain();
      env(g.gain, t, [[0, 0], [0.26, 0.22], [dur, 0]]);
      noise(t, dur).connect(f).connect(g).connect(out);
    },
  };

  return {
    supported: Boolean(AC),
    names: Object.keys(SOUNDS),
    // Call from inside a tap: browsers start audio only after one.
    resume() {
      init();
      if (ctx?.state === 'suspended' && !context) ctx.resume().catch(() => {});
    },
    play(name, { delay = 0 } = {}) {
      if (!ctx || !SOUNDS[name]) return;
      SOUNDS[name](ctx.currentTime + 0.01 + delay / 1000);
    },
  };
}
