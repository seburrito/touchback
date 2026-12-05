// Sound state for the frame: mute toggle and the first-tap unlock browsers
// require. The music itself (Spotify embed, PLAN.md "Video and music")
// plugs in here in the media stage; until then nothing plays.

const KEY = 'touchback.muted';

export function createSound() {
  let muted = false;
  try {
    muted = localStorage.getItem(KEY) === '1';
  } catch {
    // storage blocked: start unmuted
  }
  let unlocked = false;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f({ muted, unlocked }));

  return {
    // True once the music is wired up (stage 5). Until then the frame shows
    // each chapter's track as planned, not as playing, and no mute button.
    available: false,
    get muted() {
      return muted;
    },
    get unlocked() {
      return unlocked;
    },
    // Call from inside a tap or key handler.
    unlock() {
      if (unlocked) return;
      unlocked = true;
      emit();
    },
    toggleMute() {
      muted = !muted;
      try {
        localStorage.setItem(KEY, muted ? '1' : '0');
      } catch {
        // not persisted
      }
      emit();
    },
    onChange(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}
