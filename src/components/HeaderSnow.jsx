import React, { useEffect, useRef } from "react";

/**
 * Snow falling inside the top header and settling along its bottom edge.
 *
 * One <canvas>, one requestAnimationFrame loop — no DOM node per flake, so it
 * costs next to nothing and never touches React state while it runs.
 *
 * The "ground" is a height map: the header's width split into 3px columns,
 * each holding how much snow has landed there. A flake that touches the pile
 * adds a small mound where it fell; neighbouring columns then slump into each
 * other so the drift stays smooth instead of growing spikes. It fills up to a
 * few pixels and then holds — a snowline, not a wall.
 *
 * Off outside winter (Nov–Feb), and off entirely for anyone whose system asks
 * for reduced motion.
 */

const WINTER_MONTHS = [10, 11, 0, 1]; // Nov, Dec, Jan, Feb
export const isSnowSeason = () => WINTER_MONTHS.includes(new Date().getMonth());

const COLUMN = 3; // px per height-map column
const MAX_PILE = 7; // px — how deep the snowline can get
const FLAKES_PER_100PX = 2.2;

const rand = (a, b) => a + Math.random() * (b - a);

const makeFlake = (w, fromTop) => ({
  x: rand(0, w),
  y: fromTop ? rand(-20, -4) : rand(-20, 60),
  r: rand(0.9, 2.4),
  speed: rand(10, 24), // px per second — slow, a header is only 64px tall
  drift: rand(6, 16),
  phase: rand(0, Math.PI * 2),
  freq: rand(0.6, 1.4),
});

const HeaderSnow = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;

    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes = [];
    let pile = new Float32Array(0);
    let raf = 0;
    let last = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nw = Math.max(1, Math.round(rect.width));
      const nh = Math.max(1, Math.round(rect.height));
      canvas.width = nw * dpr;
      canvas.height = nh * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keep what has already settled when the width changes (sidebar
      // collapse, window resize), stretched onto the new column count.
      const cols = Math.ceil(nw / COLUMN) + 1;
      const next = new Float32Array(cols);
      if (pile.length) {
        for (let i = 0; i < cols; i++) {
          next[i] = pile[Math.min(pile.length - 1, Math.floor((i / cols) * pile.length))];
        }
      }
      pile = next;
      w = nw;
      h = nh;

      const target = Math.round((w / 100) * FLAKES_PER_100PX);
      while (flakes.length < target) flakes.push(makeFlake(w, false));
      flakes.length = target;
    };

    const land = (x, amount) => {
      const c = Math.round(x / COLUMN);
      for (let d = -4; d <= 4; d++) {
        const i = c + d;
        if (i < 0 || i >= pile.length) continue;
        pile[i] = Math.min(MAX_PILE, pile[i] + amount * Math.exp(-(d * d) / 6));
      }
    };

    // Snow slumps: a column much taller than its neighbour hands some over.
    const settle = () => {
      for (let i = 1; i < pile.length; i++) {
        const diff = pile[i] - pile[i - 1];
        if (Math.abs(diff) > 0.8) {
          const move = diff * 0.25;
          pile[i] -= move;
          pile[i - 1] += move;
        }
      }
    };

    const pileAt = (x) => pile[Math.max(0, Math.min(pile.length - 1, Math.round(x / COLUMN)))] || 0;

    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, w, h);

      // Pure white vanishes on the cream light theme, so there the flakes take
      // a pale winter blue. Read every frame: dark mode can flip at any time.
      const dark = document.documentElement.getAttribute("data-mode") === "dark";

      ctx.fillStyle = dark ? "rgba(255,255,255,0.95)" : "rgba(147,182,219,0.95)";
      ctx.shadowColor = dark ? "rgba(255,255,255,0.35)" : "rgba(71,105,145,0.45)";
      ctx.shadowBlur = 3;
      for (const f of flakes) {
        f.y += f.speed * dt;
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.drift;
        const ground = h - pileAt(x);
        if (f.y + f.r >= ground) {
          land(x, f.r * 1.1);
          Object.assign(f, makeFlake(w, true));
          continue;
        }
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      settle();

      // The snowline along the bottom edge: white body, and in light mode a
      // thin cool rim on top so it does not dissolve into the cream.
      ctx.shadowColor = dark ? "rgba(255,255,255,0.25)" : "rgba(71,105,145,0.35)";
      ctx.shadowBlur = 4;
      ctx.fillStyle = "rgba(255,255,255,0.98)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < pile.length; i++) ctx.lineTo(i * COLUMN, h - pile[i]);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      if (!dark) {
        ctx.strokeStyle = "rgba(147,182,219,0.9)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < pile.length; i++) {
          const y = h - pile[i];
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * COLUMN, y);
        }
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      // -z-10 inside the header's own stacking context (it is fixed + z-40):
      // painted over the header background but under its buttons and text.
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
    />
  );
};

export default HeaderSnow;
