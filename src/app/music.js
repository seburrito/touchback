// Music: each chapter's track, played through Spotify's embed player
// (PLAN.md, "Video and music"). One embed stays on the page for the whole
// visit and loads each chapter's track as the story reaches it; starting
// and stopping go through Spotify's iFrame API. Visitors who aren't logged
// in to Spotify hear its 30-second previews, and a preview that runs out
// starts over. Some browsers (iPhones above all) won't let a page start
// the embed by itself: then the status turns 'blocked' and the visitor
// presses play in the embed once.

const API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
const BLOCKED_AFTER_MS = 4000; // asked to play, still silent: the browser said no
const GIVE_UP_MS = 15000; // the embed never loaded
const OWN_MS = 1500; // play and pause events this soon after our own command are ours

let api = null;
function loadApi() {
  api ??= new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement('script');
    script.src = API_URL;
    script.async = true;
    script.onerror = () => reject(new Error('The Spotify embed did not load'));
    document.head.append(script);
    setTimeout(() => reject(new Error('The Spotify embed timed out')), GIVE_UP_MS);
  });
  return api;
}

export const trackUri = (id) => (id ? `spotify:track:${id}` : null);

// slot: the element the embed's iframe replaces.
// onState({ status }): status is 'off' (nothing to play), 'loading',
//   'ready' (cued, silent), 'playing', 'blocked' or 'unavailable'.
// onVisitor('play' | 'pause'): the visitor pressed the embed's own button.
export function createMusic(slot, { onState, onVisitor }) {
  let controller = null;
  let ready = false;
  let failed = false;
  let want = null; // URI the story wants
  let loaded = null; // URI the embed holds
  let active = false; // we should be making sound
  let playing = false;
  let blocked = false;
  let lastCommand = 0;
  let blockedTimer = 0;
  let restarting = false;
  let status = null;

  const emit = () => {
    const next = failed
      ? 'unavailable'
      : !want
        ? 'off'
        : !ready
          ? 'loading'
          : playing
            ? 'playing'
            : blocked
              ? 'blocked'
              : 'ready';
    if (next === status) return;
    status = next;
    onState({ status });
  };

  function command(fn) {
    lastCommand = performance.now();
    fn();
  }

  function armBlocked() {
    clearTimeout(blockedTimer);
    blockedTimer = setTimeout(() => {
      if (active && want && !playing) {
        blocked = true;
        emit();
      }
    }, BLOCKED_AFTER_MS);
  }

  // Load what the story wants and, when we're active, play it.
  function sync() {
    if (!controller || !ready || !want) return;
    if (loaded !== want) {
      loaded = want;
      playing = false;
      command(() => controller.loadUri(want));
      if (!active) return emit();
    } else if (!active || playing) {
      return emit();
    }
    command(() => controller.play());
    armBlocked();
    emit();
  }

  function onUpdate({ data }) {
    if (!data || (data.playingURI && data.playingURI !== loaded)) return; // the last track, still reporting
    const nowPlaying = !data.isPaused;
    const ours = performance.now() - lastCommand < OWN_MS;
    if (nowPlaying && !active && !ours) onVisitor?.('play');
    else if (!nowPlaying && active && playing && !ours) onVisitor?.('pause');
    playing = nowPlaying && active;
    if (playing) {
      blocked = false;
      clearTimeout(blockedTimer);
    }
    // A preview that ran out stays "playing" at its last second: start over.
    const atEnd = data.duration > 0 && data.position >= data.duration - 300;
    if (active && atEnd && !restarting) {
      restarting = true;
      command(() => controller.play());
    } else if (!atEnd) {
      restarting = false;
    }
    emit();
  }

  function create() {
    if (controller || failed) return;
    controller = 'creating';
    loadApi()
      .then((IFrameAPI) => {
        const timer = setTimeout(() => {
          if (!ready) fail();
        }, GIVE_UP_MS);
        const first = want;
        IFrameAPI.createController(slot, { uri: first, width: '100%', height: 80 }, (c) => {
          controller = c;
          loaded = first;
          c.addListener('ready', () => {
            clearTimeout(timer);
            if (!ready) {
              ready = true;
              sync();
            }
          });
          c.addListener('playback_update', onUpdate);
          c.addListener('playback_started', () => onUpdate({ data: { isPaused: false, playingURI: loaded } }));
        });
      })
      .catch(fail);
  }

  function fail() {
    failed = true;
    controller = null;
    emit();
  }

  return {
    get status() {
      return status ?? 'off';
    },
    // The track the story is on: { spotify } or null.
    cue(id) {
      want = trackUri(id);
      if (want) create();
      if (!want && playing) command(() => controller.pause());
      if (!want) playing = false;
      sync();
      emit();
    },
    start() {
      active = true;
      blocked = false;
      sync();
    },
    stop() {
      active = false;
      blocked = false;
      clearTimeout(blockedTimer);
      if (ready && playing) command(() => controller.pause());
      playing = false;
      emit();
    },
  };
}
