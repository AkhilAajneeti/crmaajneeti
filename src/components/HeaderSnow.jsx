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
 * Interactive: moving the pointer over the snowline brushes it off — the
 * snow under the pointer disappears in a little puff of flakes, and new snow
 * settles there again over time. The canvas never takes the pointer (the
 * header's buttons work as before); it listens on the window.
 *
 * Off outside winter (Nov–Feb), and off entirely for anyone whose system asks
 * for reduced motion.
 */

const WINTER_MONTHS = [10, 11, 0, 1]; // Nov, Dec, Jan, Feb
export const isSnowSeason = () => WINTER_MONTHS.includes(new Date().getMonth());

const COLUMN = 3; // px per height-map column
const MAX_PILE = 7; // px — how deep the snowline can get
const FLAKES_PER_100PX = 2.2;
const BRUSH_RADIUS = 20; // px — how wide the pointer sweeps snow off
const MAX_PUFFS = 220; // cap on loose flakes kicked up by brushing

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
    // Pointer over the header, in canvas coordinates; `vx` is its last
    // horizontal movement, so a sweep throws the snow the way it moves.
    let pointer = null; // { x, y, vx, at }
    let puffs = []; // { x, y, vx, vy, r, life, age }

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

    // Brush the snowline off under the pointer, turning what is removed into
    // a little puff of loose flakes.
    const brush = (now) => {
      if (!pointer || now - pointer.at > 250) return;
      const { x: px, y: py, vx } = pointer;
      if (py < h - MAX_PILE - BRUSH_RADIUS) return;
      const c0 = Math.max(0, Math.floor((px - BRUSH_RADIUS) / COLUMN));
      const c1 = Math.min(pile.length - 1, Math.ceil((px + BRUSH_RADIUS) / COLUMN));
      for (let c = c0; c <= c1; c++) {
        if (pile[c] < 0.2) continue;
        const cx = c * COLUMN;
        const cy = h - pile[c] / 2;
        const dist = Math.hypot(cx - px, (cy - py) * 0.7);
        if (dist >= BRUSH_RADIUS) continue;
        const removed = pile[c] * Math.min(1, (1 - dist / BRUSH_RADIUS) * 1.6);
        pile[c] -= removed;
        // Roughly one loose flake per 1.2 px of snow moved.
        let n = removed / 1.2 + (Math.random() < (removed / 1.2) % 1 ? 1 : 0);
        while (n-- >= 1 && puffs.length < MAX_PUFFS) {
          const away = Math.sign(cx - px || rand(-1, 1));
          puffs.push({
            x: cx + rand(-1.5, 1.5),
            y: h - pile[c] - rand(0, 2),
            vx: away * rand(15, 55) + vx * rand(6, 14),
            vy: -rand(25, 70),
            r: rand(0.8, 1.9),
            life: rand(0.6, 1.1),
            age: 0,
          });
        }
      }
    };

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

      brush(now);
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

      // Loose flakes from brushing: thrown up and aside, then falling and
      // fading out.
      if (puffs.length) {
        ctx.fillStyle = dark ? "rgba(255,255,255,0.95)" : "rgba(147,182,219,0.95)";
        ctx.shadowColor = dark ? "rgba(255,255,255,0.35)" : "rgba(71,105,145,0.45)";
        ctx.shadowBlur = 2;
        const alive = [];
        for (const q of puffs) {
          q.age += dt;
          if (q.age >= q.life) continue;
          q.vy += 160 * dt; // gravity
          q.vx *= 1 - 1.5 * dt; // air drag
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          ctx.globalAlpha = Math.max(0, 1 - q.age / q.life);
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
          ctx.fill();
          alive.push(q);
        }
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        puffs = alive;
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

    // Pointer tracking for brushing. Listens on the window because the
    // canvas lets every pointer event through to the header's buttons.
    const onPointerMove = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) {
        pointer = null;
        return;
      }
      pointer = { x, y, vx: pointer ? x - pointer.x : 0, at: performance.now() };
    };
    const onPointerOut = () => {
      pointer = null;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerOut);
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerOut);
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
