// The app's notification sound, made with Web Audio, so no sound file is
// needed. Shared by the bell, the meeting reminders and the follow-ups.

let audioCtx = null;
const getAudio = () => {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
};

// Browsers only allow sound after the user has interacted with the page, so
// the audio context is woken by a click or key press — and by the next one if
// the first did not manage it (some keys do not count, a device can be busy).
if (typeof window !== "undefined") {
  const unlock = () => {
    const ctx = getAudio();
    if (ctx && ctx.state !== "running") {
      ctx.resume?.().catch?.(() => {});
      return;
    }
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

// A short messenger-style "pop": two quick, bright notes (tu-tuk), each with a
// tiny downward pitch flick that makes it sound like a pop rather than a bell.
// About a quarter of a second in all, and quiet.
const pop = (ctx) => {
  const t0 = ctx.currentTime + 0.02;
  [
    [1046.5, 0], // C6
    [1568, 0.11], // G6
  ].forEach(([freq, delay]) => {
    const start = t0 + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    // Starts a little sharp and drops onto the note in 40 ms: the "pop".
    osc.frequency.setValueAtTime(freq * 1.35, start);
    osc.frequency.exponentialRampToValueAtTime(freq, start + 0.04);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.16, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  });
};

let lastPlayed = 0;

/** Plays the notification sound. Alerts that arrive together sound once. */
export const playChime = () => {
  const ctx = getAudio();
  if (!ctx || Date.now() - lastPlayed < 1500) return;
  lastPlayed = Date.now();
  const asked = Date.now();
  // Before the first click the browser holds sound back, and resume() waits
  // for that click. By then the alert is old news: stay quiet.
  Promise.resolve(ctx.resume?.())
    .then(() => {
      if (Date.now() - asked < 3000) pop(ctx);
    })
    .catch(() => {}); // sound is a nicety; never let it break anything
};

/** Whether a sound would be heard now (it needs one click on the page first). */
export const canPlayChime = () => audioCtx?.state === "running";

// What each tab has already sounded for: { id: time }.
const SOUNDED = "crm_sounded";
const SAME_MS = 45 * 1000; // tabs check the server up to 30 s apart

/** Plays the pop for `id`, unless another CRM tab has just done so. */
export const playChimeOnce = (id) => {
  if (canPlayChime()) {
    try {
      const now = Date.now();
      const past = Object.entries(JSON.parse(localStorage.getItem(SOUNDED)) || {}).filter(
        ([, at]) => now - at < SAME_MS,
      );
      if (past.some(([k]) => k === id)) return;
      localStorage.setItem(SOUNDED, JSON.stringify(Object.fromEntries([...past, [id, now]])));
    } catch {
      // storage blocked: every tab plays its own
    }
  }
  playChime();
};
