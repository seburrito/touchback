// Sound for the whole visit: the music (music.js), the effects (sfx.js),
// mute, and the first tap browsers require before anything may play.
//
// The music's Spotify embed sits in a drop-down under the top bar (the
// "dock"). It stays on the page between screens and stories (data-keep)
// because moving an iframe reloads it; the top bar's "now playing" pill
// opens it.

import { h } from './dom.js';
import { createMusic } from './music.js';
import { createSfx } from './sfx.js';

const KEY = 'touchback.muted';

const NOTES = {
  loading: 'Loading Spotify…',
  ready: 'Previews play unless you are logged in to Spotify in this browser.',
  playing: 'Previews play unless you are logged in to Spotify in this browser.',
  blocked: 'Your browser wants one tap first: press play.',
  unavailable: "Spotify didn't load, so the story plays without music.",
  off: 'No song for this part of the story.',
};

export function createSound() {
  let muted = false;
  try {
    muted = localStorage.getItem(KEY) === '1';
  } catch {
    // storage blocked: start unmuted
  }
  let unlocked = false;
  let dockOpen = false;
  let track = null;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f());

  const slot = h('div.np__embed');
  const note = h('p.np__note');
  const dock = h(
    'div.np',
    { dataset: { keep: '', gesture: 'tap' }, role: 'region', 'aria-label': 'Now playing on Spotify', 'aria-hidden': 'true', inert: true },
    h('div.np__frame', {}, slot),
    note,
  );

  const sfx = createSfx();
  let blockedOnce = false;
  const music = createMusic(slot, {
    onState: ({ status }) => {
      note.textContent = NOTES[status] ?? '';
      // Played from the dock after a block: put the dock away again.
      if (status === 'playing' && dockOpen && blockedOnce) setTimeout(() => api.closeDock(), 900);
      if (status === 'blocked') blockedOnce = true;
      emit();
    },
    onVisitor: (action) => {
      if (action === 'play') {
        unlocked = true;
        setMuted(false);
      } else setMuted(true);
    },
  });

  function setMuted(m) {
    muted = m;
    try {
      localStorage.setItem(KEY, muted ? '1' : '0');
    } catch {
      // not persisted
    }
    if (muted) music.stop();
    else if (unlocked) music.start();
    emit();
  }

  const api = {
    // Effects work wherever Web Audio does; the music once Spotify loads.
    available: sfx.supported,
    get muted() {
      return muted;
    },
    get unlocked() {
      return unlocked;
    },
    get track() {
      return track;
    },
    // 'off', 'loading', 'ready', 'playing', 'blocked' or 'unavailable'.
    get status() {
      return music.status;
    },
    dock,
    get dockOpen() {
      return dockOpen;
    },
    // Call from inside a tap or key handler.
    unlock() {
      if (unlocked) return;
      unlocked = true;
      sfx.resume();
      if (!muted) music.start();
      emit();
    },
    // The mute button is a tap too: it unlocks sound on the way.
    toggleMute() {
      unlocked = true;
      sfx.resume();
      setMuted(!muted);
    },
    // The chapter's track ({ title, artist, spotify }), or null.
    setTrack(t) {
      track = t ?? null;
      music.cue(track?.spotify ?? null);
      emit();
    },
    fx(name, opts) {
      if (unlocked && !muted) sfx.play(name, opts);
    },
    openDock() {
      if (dockOpen) return;
      dockOpen = true;
      dock.classList.add('np--open');
      dock.setAttribute('aria-hidden', 'false');
      dock.inert = false;
      emit();
    },
    closeDock() {
      if (!dockOpen) return;
      dockOpen = false;
      dock.classList.remove('np--open');
      dock.setAttribute('aria-hidden', 'true');
      dock.inert = true;
      emit();
    },
    // Opening the player is a tap as well: the music starts.
    toggleDock() {
      api.unlock();
      if (dockOpen) api.closeDock();
      else api.openDock();
    },
    onChange(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
  note.textContent = NOTES.off;
  return api;
}
