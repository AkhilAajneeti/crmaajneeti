// The app's notification sound, made with Web Audio, so no sound file is
// needed. Shared by the notification bell, meeting reminders and follow-ups.

let audioCtx = null;
const getAudio = () => {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
};

// Browsers only allow sound after the user has interacted with the page, so
// the audio context is woken on the first click/key press.
if (typeof window !== "undefined") {
  const unlock = () => {
    const ctx = getAudio();
    ctx?.resume?.();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

/**
 * A short messenger-style "pop": two quick, bright notes (tu-tuk), each with
 * a tiny downward pitch flick that makes it sound like a pop rather than a
 * bell. About a quarter of a second in all, and quiet.
 */
export const playChime = () => {
  try {
    const ctx = getAudio();
    if (!ctx) return;
    ctx.resume?.();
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
  } catch {
    // sound is a nicety; never let it break anything
  }
};
