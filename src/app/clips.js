// Highlight clips (PLAN.md, "Video and music"): wherever one player is the
// subject, a muted YouTube clip of him plays in his picture's place. The
// picture stays underneath as an animated card, and it's all you see until
// the clip really plays, or if it never does: no clip found, the video was
// taken down, autoplay is off (low-power mode), or the reader asked for
// reduced motion. Clips come from data/highlights.json, written by
// scripts/find-highlights.mjs: footage from the current NFL season, whichever
// season the story wraps.

import { h } from './dom.js';
import { reducedMotion } from './motion.js';

const API_URL = 'https://www.youtube.com/iframe_api';
const SHOW_AFTER_MS = 1200; // let YouTube's title overlay pass before fading in

let api = null;
function loadApi() {
  api ??= new Promise((resolve, reject) => {
    if (globalThis.YT?.Player) return resolve(globalThis.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(globalThis.YT);
    };
    const script = document.createElement('script');
    script.src = API_URL;
    script.async = true;
    script.onerror = () => reject(new Error('The YouTube player did not load'));
    document.head.append(script);
  });
  return api;
}

// Clips by player ID; none if the file is missing.
export async function loadHighlights(fetchJson) {
  try {
    return (await fetchJson('data/highlights.json'))?.players ?? {};
  } catch {
    return {};
  }
}

const noCaptions = (player) => {
  for (const name of ['captions', 'cc']) {
    try {
      player.unloadModule?.(name);
    } catch {
      // not loaded
    }
  }
};

// Plays clip ({ videoId, start, vertical }) inside frame, cropped to fill
// it. Returns a function that stops it.
export function playClip(frame, clip) {
  if (!frame || !clip?.videoId || reducedMotion()) return () => {};
  const target = h('div');
  const host = h('div.clip', { 'aria-hidden': 'true', style: { '--a': clip.vertical ? 9 / 16 : 16 / 9 } }, target);
  frame.append(host);
  let player = null;
  let gone = false;
  let timer = 0;
  loadApi()
    .then((YT) => {
      if (gone) return;
      player = new YT.Player(target, {
        host: 'https://www.youtube-nocookie.com',
        videoId: clip.videoId,
        playerVars: {
          autoplay: 1,
          mute: 1,
          controls: 0,
          playsinline: 1,
          loop: 1,
          playlist: clip.videoId, // looping one video needs it as its own playlist
          start: clip.start ?? 0,
          rel: 0,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          cc_load_policy: 0,
        },
        events: {
          onReady: (e) => {
            e.target.mute();
            noCaptions(e.target);
            e.target.playVideo();
          },
          // Muted videos switch captions on by themselves; they'd sit on
          // top of our own text.
          onApiChange: (e) => noCaptions(e.target),
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING && !timer) timer = setTimeout(() => host.classList.add('clip--playing'), SHOW_AFTER_MS);
          },
          onError: (e) => {
            host.classList.add('clip--failed');
            host.dataset.error = String(e.data);
          },
        },
      });
    })
    .catch(() => host.classList.add('clip--failed'));
  return () => {
    gone = true;
    clearTimeout(timer);
    try {
      player?.destroy?.();
    } catch {
      // already gone
    }
    host.remove();
  };
}
