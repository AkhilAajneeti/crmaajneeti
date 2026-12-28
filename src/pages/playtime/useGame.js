import { useCallback, useEffect, useRef, useState } from "react";
import { readBest, saveBest } from "./bestScores";

/**
 * Round state for games played in timed rounds on a canvas:
 *   ready → playing ⇄ paused → over
 * Pauses itself when the tab is hidden or the window loses focus, so a call
 * or a chat message never costs anyone a round.
 */
export const useGame = (gameId) => {
  const [status, setStatus] = useState("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readBest(gameId));
  const [isNewBest, setIsNewBest] = useState(false);

  const start = useCallback(() => {
    setScore(0);
    setIsNewBest(false);
    setStatus("playing");
  }, []);
  const pause = useCallback(
    () => setStatus((s) => (s === "playing" ? "paused" : s)),
    [],
  );
  const resume = useCallback(
    () => setStatus((s) => (s === "paused" ? "playing" : s)),
    [],
  );
  const finish = useCallback(
    (finalScore) => {
      setScore(finalScore);
      if (saveBest(gameId, finalScore)) {
        setBest(finalScore);
        setIsNewBest(true);
      }
      setStatus("over");
    },
    [gameId],
  );

  useEffect(() => {
    if (status !== "playing" && status !== "paused") return undefined;
    const onHide = () => document.hidden && pause();
    const onKey = (e) => {
      if (e.repeat || (e.key !== "Escape" && e.key.toLowerCase() !== "p")) return;
      if (status === "playing") pause();
      else resume();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", pause);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", pause);
      window.removeEventListener("keydown", onKey);
    };
  }, [status, pause, resume]);

  return { status, score, setScore, best, isNewBest, start, pause, resume, finish };
};

/**
 * Draws a game on a canvas in fixed `width` × `height` units, scaled to
 * whatever size it has on screen, so a round is equally hard on a phone and
 * a monitor. The frame loop runs only while `running`; otherwise one still
 * frame is drawn and nothing keeps ticking.
 */
export const useGameLoop = ({ canvasRef, width, height, running, onFrame }) => {
  const frame = useRef(onFrame);
  frame.current = onFrame;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    let raf = 0;
    let last = 0;

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round((canvas.clientWidth || width) * dpr));
      const h = Math.round((w * height) / width);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
    };
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      frame.current(ctx, dt);
      raf = requestAnimationFrame(tick);
    };

    fit();
    frame.current(ctx, 0);
    if (running) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    const ro = new ResizeObserver(() => {
      fit();
      frame.current(ctx, 0);
    });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [canvasRef, width, height, running]);
};

export const rand = (a, b) => a + Math.random() * (b - a);
/** Repeatable random numbers: the same seed always gives the same board. */
export const seeded = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export const shuffled = (list, random = Math.random) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Rounded rectangle path (ctx.roundRect is missing in older browsers). */
export const roundRect = (ctx, x, y, w, h, r) => {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
};
