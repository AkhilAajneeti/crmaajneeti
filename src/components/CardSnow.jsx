import React, { useEffect, useRef } from "react";
import { isSnowSeason } from "components/HeaderSnow";

/**
 * Snow falling onto a row of cards and slowly settling on their top edges —
 * the same idea as the header's snow (components/HeaderSnow.jsx).
 *
 * The cards start bare. Flakes fall from a band above the row, carried a
 * little to the right by a breeze; one that reaches a card's top edge lands
 * there and adds to that card's pile, so the snow builds up over about a
 * minute and then holds at a few pixels. Flakes that fall between cards just
 * pass by.
 *
 * Usage: put <CardRowSnow active={cardsLoaded} /> inside the `relative`
 * element whose direct children are the cards (e.g. the KPI grid). It
 * measures those children itself and follows them when they move, resize or
 * are replaced. While `active` is false (cards still loading) flakes still
 * stop at the card tops, but nothing settles and no snowline is drawn.
 *
 * Interactive: moving the pointer over a card's snow brushes it off — the
 * snow under the pointer disappears in a little puff of flakes, and fresh
 * snow settles there again over time. The canvas itself never takes the
 * pointer (clicks go straight to the cards); it listens on the window.
 *
 * One <canvas>, one requestAnimationFrame loop, paused while the tab is
 * hidden; no DOM node per flake and no React state while it runs. Off
 * outside winter (Nov–Feb) and for anyone who asks for reduced motion.
 */

const BAND = 48; // px of sky above the row
const COLUMN = 3; // px per height-map column
const MAX_PILE = 8; // px — how deep a card's snow can get
const MIN_DRAW = 0.6; // px — thinner than this is not drawn (no flat lines)
const EDGE_INSET = 12; // px — rounded corners: no snow right at the ends
const FLAKES_PER_100PX = 2.2;
const BRUSH_RADIUS = 20; // px — how wide the pointer sweeps snow off
const MAX_PUFFS = 220; // cap on loose flakes kicked up by brushing

const rand = (a, b) => a + Math.random() * (b - a);

const makeFlake = (w, fromTop) => ({
  x: rand(-20, w),
  y: fromTop ? rand(-14, -4) : rand(-14, BAND),
  r: rand(1.1, 2.6),
  speed: rand(14, 28), // px per second
  wind: rand(5, 14), // steady drift to the right, px per second
  sway: rand(4, 10),
  phase: rand(0, Math.PI * 2),
  freq: rand(0.6, 1.4),
});

const CardRowSnow = ({ active = true }) => {
  const canvasRef = useRef(null);
  // Read by the animation loop, so changing it never restarts the effect.
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    const row = canvas?.parentElement;
    if (!canvas || !row) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;

    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes = [];
    // One pile per card, kept by position in the row so it survives the
    // cards being re-rendered (e.g. skeletons replaced by numbers).
    let surfaces = []; // { left, top, width, pile: Float32Array }
    let raf = 0;
    let last = performance.now();
    // Pointer over the canvas area, in canvas coordinates; `vx` is its last
    // horizontal movement, so a sweep throws the snow the way it moves.
    let pointer = null; // { x, y, vx, at }
    let puffs = []; // { x, y, vx, vy, r, life, age }

    const measure = () => {
      const base = canvas.getBoundingClientRect();
      const cards = [...row.children].filter((el) => el !== canvas);
      surfaces = cards.map((el, i) => {
        // Each card keeps its own gentle "terrain", so its drift settles into
        // soft mounds and dips instead of a flat slab.
        const terrain =
          surfaces[i]?.terrain || {
            f1: rand(0.05, 0.09),
            f2: rand(0.13, 0.21),
            p1: rand(0, Math.PI * 2),
            p2: rand(0, Math.PI * 2),
          };
        const r = el.getBoundingClientRect();
        const left = r.left - base.left + EDGE_INSET;
        const width = Math.max(0, r.width - EDGE_INSET * 2);
        const cols = Math.max(1, Math.ceil(width / COLUMN) + 1);
        const prev = surfaces[i]?.pile;
        // Same width: keep the very same pile (this runs every frame).
        let pile = prev;
        if (!prev || prev.length !== cols) {
          pile = new Float32Array(cols);
          if (prev?.length) {
            for (let c = 0; c < cols; c++) {
              pile[c] = prev[Math.min(prev.length - 1, Math.floor((c / cols) * prev.length))];
            }
          }
        }
        // `outerLeft/outerWidth`: the whole card, where flakes stop;
        // `left/width`: inside the rounded corners, where snow can settle.
        return {
          left,
          top: r.top - base.top,
          width,
          outerLeft: r.left - base.left,
          outerWidth: r.width,
          pile,
          terrain,
        };
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      measure();
      const target = Math.round((w / 100) * FLAKES_PER_100PX);
      while (flakes.length < target) flakes.push(makeFlake(w, false));
      flakes.length = target;
    };

    // Thinner towards a card's ends, so the snowline rounds off at corners.
    const capFor = (s, c) => {
      const t = c / Math.max(1, s.pile.length - 1);
      // Flat along most of the card, rounding off only near the ends.
      // Rounded shoulders at both ends, like a pillow — not a wedge.
      const ends = Math.pow(Math.sin(Math.PI * t), 0.35);
      const { f1, f2, p1, p2 } = s.terrain;
      // 0.6–1.0 of the full depth, varying smoothly along the card.
      const rolling = 0.8 + 0.13 * Math.sin(c * f1 + p1) + 0.07 * Math.sin(c * f2 + p2);
      return MAX_PILE * ends * rolling;
    };

    const surfaceAt = (x) =>
      surfaces.find((s) => x >= s.outerLeft && x <= s.outerLeft + s.outerWidth) || null;

    const land = (s, x, amount) => {
      const c = Math.round((x - s.left) / COLUMN);
      for (let d = -4; d <= 4; d++) {
        const i = c + d;
        if (i < 0 || i >= s.pile.length) continue;
        s.pile[i] = Math.min(capFor(s, i), s.pile[i] + amount * Math.exp(-(d * d) / 6));
      }
    };

    // A column much taller than its neighbour hands some over, so the drift
    // stays smooth instead of growing spikes.
    const settle = () => {
      for (const s of surfaces) {
        const p = s.pile;
        for (let i = 1; i < p.length; i++) {
          const diff = p[i] - p[i - 1];
          if (Math.abs(diff) > 0.7) {
            const move = diff * 0.25;
            p[i] -= move;
            p[i - 1] += move;
          }
        }
      }
    };

    // Smooth curve through points (quadratic through the midpoints), from the
    // current pen position; pts[0] is where the pen already is.
    const traceSmooth = (pts) => {
      for (let k = 1; k < pts.length - 1; k++) {
        const mx = (pts[k][0] + pts[k + 1][0]) / 2;
        const my = (pts[k][1] + pts[k + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[k][0], pts[k][1], mx, my);
      }
      const end = pts[pts.length - 1];
      ctx.lineTo(end[0], end[1]);
    };

    // Brush the snow off under the pointer, turning what is removed into a
    // little puff of loose flakes.
    const brush = (now) => {
      if (!pointer || now - pointer.at > 250) return;
      const { x: px, y: py, vx } = pointer;
      for (const s of surfaces) {
        if (px < s.left - BRUSH_RADIUS || px > s.left + s.width + BRUSH_RADIUS) continue;
        if (py < s.top - MAX_PILE - BRUSH_RADIUS || py > s.top + BRUSH_RADIUS * 0.6) continue;
        const p = s.pile;
        const c0 = Math.max(0, Math.floor((px - BRUSH_RADIUS - s.left) / COLUMN));
        const c1 = Math.min(p.length - 1, Math.ceil((px + BRUSH_RADIUS - s.left) / COLUMN));
        for (let c = c0; c <= c1; c++) {
          if (p[c] < 0.2) continue;
          const cx = s.left + c * COLUMN;
          const cy = s.top - p[c] / 2;
          const dist = Math.hypot(cx - px, (cy - py) * 0.7);
          if (dist >= BRUSH_RADIUS) continue;
          const removed = p[c] * Math.min(1, (1 - dist / BRUSH_RADIUS) * 1.6);
          p[c] -= removed;
          // Roughly one loose flake per 1.2 px of snow moved.
          let n = removed / 1.2 + (Math.random() < (removed / 1.2) % 1 ? 1 : 0);
          while (n-- >= 1 && puffs.length < MAX_PUFFS) {
            const away = Math.sign(cx - px || rand(-1, 1));
            puffs.push({
              x: cx + rand(-1.5, 1.5),
              y: s.top - p[c] - rand(0, 2),
              vx: away * rand(15, 55) + vx * rand(6, 14),
              vy: -rand(25, 70),
              r: rand(0.8, 1.9),
              life: rand(0.6, 1.1),
              age: 0,
            });
          }
        }
      }
    };

    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      // Follow the cards every frame: they can lift on hover or slide in,
      // and the snow has to move with them.
      measure();

      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.getAttribute("data-mode") === "dark";

      // Flakes: white, with a soft cool halo so they show on the cream theme.
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.shadowColor = dark ? "rgba(255,255,255,0.4)" : "rgba(80,110,150,0.75)";
      ctx.shadowBlur = 3;
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += f.wind * dt;
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;

        const s = surfaceAt(x);
        if (s) {
          const c = Math.max(0, Math.min(s.pile.length - 1, Math.round((x - s.left) / COLUMN)));
          const ground = s.top - s.pile[c];
          if (f.y + f.r >= ground && f.y - f.r <= s.top + 2) {
            // Cards still loading, or a rounded corner: the flake melts at the
            // edge and nothing builds.
            if (activeRef.current && x >= s.left && x <= s.left + s.width) land(s, x, f.r * 0.9);
            Object.assign(f, makeFlake(w, true));
            continue;
          }
        }
        // Past the row (fell between cards) or blown off the side: start over.
        if (f.y > BAND + 40 || x > w + 10) {
          Object.assign(f, makeFlake(w, true));
          continue;
        }
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (activeRef.current) brush(now);
      settle();

      // Each card's snow: a soft, rounded drift resting on the top edge and
      // hanging a little over it, shaded white → pale blue-grey with a soft
      // shadow on the card, so it reads as snow on the cream theme too.
      // Only the stretches that actually hold snow are drawn — bare parts of
      // the edge get nothing, so there is never a line along an empty card.
      if (activeRef.current) {
        for (const s of surfaces) {
          const p = s.pile;
          const xAt = (i) => s.left + i * COLUMN;
          const base = s.top + 1.5;
          let i = 0;
          while (i < p.length) {
            if (p[i] < MIN_DRAW) {
              i += 1;
              continue;
            }
            const a = i;
            while (i < p.length && p[i] >= MIN_DRAW) i += 1;
            const b = i - 1;

            const top = [[xAt(a - 1), base]];
            for (let k = a; k <= b; k++) top.push([xAt(k), base - p[k]]);
            top.push([xAt(b + 1), base]);
            // The underside bulges slightly over the card's edge.
            const under = [[xAt(b + 1), base]];
            for (let k = b; k >= a; k--) under.push([xAt(k), base + Math.min(2.5, p[k] * 0.3)]);
            under.push([xAt(a - 1), base]);

            const grad = ctx.createLinearGradient(0, base - MAX_PILE, 0, base + 3);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(0.55, dark ? "#f1f5f9" : "#f9fbfe");
            grad.addColorStop(1, dark ? "#cbd5e1" : "#d9e4f0");

            ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(71,85,105,0.3)";
            ctx.shadowBlur = 5;
            ctx.shadowOffsetY = 1.5;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(top[0][0], top[0][1]);
            traceSmooth(top);
            traceSmooth(under);
            ctx.closePath();
            ctx.fill();

            // A faint cool rim along the top so the white edge holds its
            // shape against the cream background.
            ctx.shadowColor = "transparent";
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.strokeStyle = dark ? "rgba(255,255,255,0.6)" : "rgba(148,176,209,0.55)";
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(top[0][0], top[0][1]);
            traceSmooth(top);
            ctx.stroke();
          }
        }
      }
      ctx.shadowOffsetY = 0;

      // Loose flakes from brushing: thrown up and aside, then falling and
      // fading out.
      if (puffs.length) {
        ctx.shadowColor = dark ? "rgba(255,255,255,0.4)" : "rgba(80,110,150,0.7)";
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
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
          ctx.fill();
          alive.push(q);
        }
        ctx.globalAlpha = 1;
        puffs = alive;
      }
      ctx.shadowBlur = 0;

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
    ro.observe(row);
    // Cards swapped (skeleton → numbers) or reflowed: measure again.
    const mo = new MutationObserver(() => requestAnimationFrame(measure));
    mo.observe(row, { childList: true });

    // Pointer tracking for brushing. Listens on the window because the
    // canvas lets every pointer event through to the cards below it.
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
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerOut);
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!isSnowSeason()) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 right-0 z-[3]"
      style={{ top: -BAND, width: "100%", height: `calc(100% + ${BAND}px)` }}
    />
  );
};

export default CardRowSnow;
