import React, { useEffect, useRef } from "react";
import GameLayout, { RoundActions, RoundOverlay } from "../components/GameLayout";
import {
  clamp,
  prefersReducedMotion,
  rand,
  roundRect,
  shuffled,
  useGame,
  useGameLoop,
} from "../useGame";

/**
 * Timing game: a crane swings each department's floor over the tower; drop it
 * so it lines up. Whatever hangs over the edge breaks off, so the tower gets
 * narrower with every sloppy drop. The day passes as the building grows.
 * Every round has its own mix of departments, skyline and weather.
 */

const W = 480;
const H = 560;
const FLOOR = 36; // height of one storey
const SIDE = 14; // width of the visible side wall
const LIFT = 8; // how far the roof line rises towards the back
const START_W = 190;
const GROUND = H - 64;
const SWING_GAP = 46; // how high above the tower the crane carries a floor
const FONT = "Inter, system-ui, sans-serif";

const RECEPTION = { name: "Reception", wall: "#b8324f" };
const DEPARTMENTS = [
  { name: "Sales", wall: "#e2873b" },
  { name: "Support", wall: "#2f9e8f" },
  { name: "HR", wall: "#c95d8b" },
  { name: "Accounts", wall: "#4f7fc4" },
  { name: "Marketing", wall: "#dba93a" },
  { name: "IT", wall: "#5a6acf" },
  { name: "Design", wall: "#a65fc0" },
  { name: "Pantry", wall: "#6fa852" },
  { name: "Legal", wall: "#7a6a5e" },
  { name: "Nap room", wall: "#7f8fd8" },
  { name: "Chai corner", wall: "#c07a3e" },
  { name: "Gym", wall: "#d9544a" },
  { name: "Library", wall: "#8a5a3c" },
  { name: "Research", wall: "#3f93b8" },
  { name: "Training", wall: "#d4a02f" },
  { name: "Admin", wall: "#5c7f86" },
  { name: "Studio", wall: "#d3608f" },
  { name: "Finance", wall: "#3f8f5f" },
  { name: "Game zone", wall: "#7a52c9" },
  { name: "Cafe", wall: "#b86a4a" },
];

// Each round is set in one of these. Only the look differs, never the
// difficulty, so best scores stay comparable. `skies` are the colours reached
// at a given floor count; stars and moon come out over 12 floors from `dusk`.
const NIGHT = { at: 34, top: [14, 18, 48], bottom: [62, 52, 104] };
const SCENES = [
  {
    title: "Kite season",
    falls: "kites",
    dusk: 22,
    grass: "#7fae66",
    tree: ["#5d9450", "#7bb566"],
    skies: [
      { at: 0, top: [126, 200, 238], bottom: [255, 234, 196] },
      { at: 10, top: [96, 178, 232], bottom: [214, 240, 250] },
      { at: 22, top: [104, 62, 122], bottom: [247, 148, 102] },
      NIGHT,
    ],
  },
  {
    title: "Monsoon day",
    falls: "rain",
    noSun: true,
    dusk: 22,
    grass: "#5f9a5c",
    tree: ["#3f7d48", "#5a9c5c"],
    skies: [
      { at: 0, top: [112, 146, 172], bottom: [198, 214, 218] },
      { at: 10, top: [90, 120, 152], bottom: [172, 194, 206] },
      { at: 22, top: [66, 68, 104], bottom: [158, 132, 148] },
      NIGHT,
    ],
  },
  {
    title: "Winter morning",
    falls: "snow",
    dusk: 22,
    grass: "#eef4f8",
    tree: ["#86a894", "#f7fbfd"],
    skies: [
      { at: 0, top: [168, 206, 232], bottom: [250, 238, 232] },
      { at: 10, top: [138, 188, 226], bottom: [230, 240, 248] },
      { at: 22, top: [122, 100, 156], bottom: [246, 182, 164] },
      NIGHT,
    ],
  },
  {
    title: "Diwali evening",
    falls: "fireworks",
    noSun: true,
    dusk: 2,
    grass: "#4f7d58",
    tree: ["#3d6b4c", "#548a5e"],
    skies: [
      { at: 0, top: [84, 50, 118], bottom: [250, 156, 104] },
      { at: 10, top: [44, 32, 88], bottom: [176, 86, 116] },
      { at: 20, top: [20, 20, 58], bottom: [90, 56, 114] },
      NIGHT,
    ],
  },
];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const skyAt = (skies, floors) => {
  let i = 0;
  while (skies[i + 1] && skies[i + 1].at <= floors) i += 1;
  const from = skies[i];
  const to = skies[i + 1] || from;
  const t = to === from ? 0 : (floors - from.at) / (to.at - from.at);
  return { top: mix(from.top, to.top, t), bottom: mix(from.bottom, to.bottom, t) };
};
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

const shade = (hex, by) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => clamp(Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by)), 0, 255);
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
};

const makeFloor = (department, x, w) => ({
  ...department,
  x,
  w,
  lit: Array.from({ length: 12 }, () => Math.random() < 0.72),
  squash: 0,
});

const makeScenery = () => ({
  far: Array.from({ length: 15 }, (_, i) => ({ x: i * 36 - 18, w: rand(26, 44), h: rand(70, 190) })),
  near: Array.from({ length: 11 }, (_, i) => ({ x: i * 50 - 20, w: rand(34, 54), h: rand(36, 110) })),
  clouds: Array.from({ length: 9 }, (_, i) => ({
    x: rand(0, W),
    y: 120 - i * 210 + rand(-50, 50),
    s: rand(0.6, 1.25),
    v: rand(4, 13),
  })),
  stars: Array.from({ length: 60 }, () => ({ x: rand(0, W), y: rand(0, H * 0.8), r: rand(0.6, 1.6) })),
  // Rain, snow or kites; `z` is nearness (0 far, 1 near).
  bits: Array.from({ length: 70 }, () => ({ x: rand(0, W), y: rand(0, H), z: Math.random(), p: rand(0, 6) })),
  bursts: [],
  burstIn: 0.4,
});

let lastScene = null;
const pickScene = () => {
  lastScene = shuffled(SCENES.filter((k) => k !== lastScene))[0];
  return lastScene;
};

const newRound = () => {
  const x = (W - START_W) / 2;
  const scene = pickScene();
  const order = shuffled(DEPARTMENTS);
  const fromLeft = Math.random() < 0.5;
  return {
    scene,
    order, // the departments of this round, bottom to top
    floors: [makeFloor(RECEPTION, x, START_W)],
    crane: { x: fromLeft ? 30 : W - START_W - 30, w: START_W, dir: fromLeft ? 1 : -1 },
    next: makeFloor(order[0], 0, START_W),
    falling: null, // the floor on its way down
    debris: [],
    words: [{ text: scene.title, x: W / 2, y: 190, color: "#ffffff", size: 26, age: -0.6 }],
    rings: [],
    dust: [],
    streak: 0,
    camera: 0,
    time: 0,
    endIn: null,
  };
};

// Score is the number of floors placed on top of the reception.
const scoreOf = (s) => s.floors.length - 1;
const topY = (s) => GROUND - s.floors.length * FLOOR;

const say = (s, text, x, y, color = "#ffffff", size = 20) =>
  s.words.push({ text, x: clamp(x, 80, W - 80), y, color, size, age: 0 });

const drop = (s) => {
  if (s.falling || s.endIn !== null) return;
  s.falling = { ...s.next, x: s.crane.x, w: s.crane.w, y: topY(s) - SWING_GAP - FLOOR, v: 260 };
};

const land = (s) => {
  const f = s.falling;
  const below = s.floors[s.floors.length - 1];
  const y = topY(s) - FLOOR;
  s.falling = null;
  const offset = f.x - below.x;
  const overlap = Math.min(f.x + f.w, below.x + below.w) - Math.max(f.x, below.x);

  if (overlap <= 4) {
    s.debris.push({ ...f, y, vx: Math.sign(offset || 1) * 60, vy: 40, angle: 0, spin: Math.sign(offset || 1) * 1.6 });
    s.endIn = 1;
    return;
  }

  let placed;
  if (Math.abs(offset) <= 6) {
    // Lined up: nothing breaks off, and a run of three wins some width back.
    s.streak += 1;
    const extra = s.streak >= 3 ? Math.min(12, START_W - below.w) : 0;
    placed = { ...f, x: below.x - extra / 2, w: below.w + extra };
    s.rings.push({ x: placed.x, y, w: placed.w, age: 0 });
    say(s, s.streak >= 3 ? `Perfect ×${s.streak}` : "Perfect", placed.x + placed.w / 2, y - 24, "#fff1c4", 22);
  } else {
    s.streak = 0;
    const x = Math.max(f.x, below.x);
    placed = { ...f, x, w: overlap };
    const cutW = f.w - overlap;
    s.debris.push({
      ...f,
      w: cutW,
      x: offset > 0 ? x + overlap : f.x,
      y,
      vx: Math.sign(offset) * rand(40, 80),
      vy: 30,
      angle: 0,
      spin: Math.sign(offset) * rand(1.2, 2.4),
    });
  }
  placed.squash = 1;
  s.floors.push(placed);
  for (let i = 0; i < 10; i += 1) {
    s.dust.push({
      x: rand(placed.x, placed.x + placed.w),
      y: y + FLOOR,
      vx: rand(-60, 60),
      vy: rand(-46, -6),
      r: rand(2, 5),
      age: 0,
    });
  }
  const n = scoreOf(s);
  if (n % 10 === 0) say(s, `${n} floors!`, W / 2, y - 62, "#ffffff", 28);
  s.next = makeFloor(s.order[(s.floors.length - 1) % s.order.length], 0, placed.w);
  s.crane = { x: s.crane.dir > 0 ? -placed.w * 0.4 : W - placed.w * 0.6, w: placed.w, dir: s.crane.dir > 0 ? 1 : -1 };
};

const update = (s, dt) => {
  s.time += dt;
  if (!s.falling && s.endIn === null) {
    const speed = Math.min(150 + scoreOf(s) * 6, 360);
    s.crane.x += s.crane.dir * speed * dt;
    const lo = -s.crane.w * 0.4;
    const hi = W - s.crane.w * 0.6;
    if (s.crane.x > hi) s.crane.dir = -1;
    if (s.crane.x < lo) s.crane.dir = 1;
  }
  if (s.falling) {
    s.falling.v += 1900 * dt;
    s.falling.y += s.falling.v * dt;
    if (s.falling.y >= topY(s) - FLOOR) land(s);
  }
  // Keep the top of the tower a little below the middle of the picture.
  const want = Math.max(0, H * 0.56 - topY(s));
  s.camera += (want - s.camera) * Math.min(1, dt * 4);

  for (const f of s.floors) if (f.squash) f.squash = Math.max(0, f.squash - dt * 5);
  for (const d of s.debris) {
    d.vy += 900 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.spin * dt;
  }
  s.debris = s.debris.filter((d) => d.y + s.camera < H + 120);
  for (const list of [s.words, s.rings, s.dust]) for (const p of list) p.age += dt;
  for (const w of s.words) w.y -= 26 * dt;
  for (const p of s.dust) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  s.words = s.words.filter((p) => p.age < 1.1);
  s.rings = s.rings.filter((p) => p.age < 0.5);
  s.dust = s.dust.filter((p) => p.age < 0.6);
  if (s.endIn !== null) s.endIn -= dt;
};

// --- Drawing -----------------------------------------------------------------------
const quad = (ctx, points, fill) => {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
};

const drawFloor = (ctx, f, x, y, night) => {
  const { w, wall } = f;
  // Side wall and roof first, then the front over them.
  quad(ctx, [[x + w, y], [x + w + SIDE, y - LIFT], [x + w + SIDE, y + FLOOR - LIFT], [x + w, y + FLOOR]], shade(wall, -0.42));
  quad(ctx, [[x, y], [x + SIDE, y - LIFT], [x + w + SIDE, y - LIFT], [x + w, y]], shade(wall, 0.45));
  ctx.fillStyle = wall;
  ctx.fillRect(x, y, w, FLOOR);
  ctx.fillStyle = shade(wall, 0.3);
  ctx.fillRect(x, y, w, 3);
  ctx.fillStyle = shade(wall, -0.28);
  ctx.fillRect(x, y + FLOOR - 3, w, 3);

  const count = Math.floor((w - 8) / 19);
  const pad = (w - count * 19 + 5) / 2;
  const showName = w > 96;
  const plate = showName ? f.name.length * 6 + 16 : 0;
  for (let i = 0; i < count; i += 1) {
    const wx = x + pad + i * 19;
    if (showName && wx + 14 > x + w / 2 - plate / 2 - 2 && wx < x + w / 2 + plate / 2 + 2) continue;
    const on = f.lit[i % f.lit.length];
    ctx.fillStyle = on ? (night > 0.3 ? "#ffe08a" : "#fff3cf") : shade(wall, -0.5);
    ctx.fillRect(wx, y + 9, 14, 17);
    ctx.fillStyle = on ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.1)";
    ctx.fillRect(wx, y + 9, 5, 17);
  }
  if (showName) {
    roundRect(ctx, x + w / 2 - plate / 2, y + 9, plate, 17, 4);
    ctx.fillStyle = "#fffaf0";
    ctx.fill();
    ctx.font = `700 10.5px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#3a1a22";
    ctx.fillText(f.name, x + w / 2, y + 21.2);
  }
};

const cloud = (ctx, x, y, s) => {
  ctx.beginPath();
  ctx.ellipse(x, y, 34 * s, 12 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 16 * s, y - 7 * s, 16 * s, 13 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 10 * s, y - 11 * s, 20 * s, 16 * s, 0, 0, Math.PI * 2);
  ctx.fill();
};

const kite = (ctx, x, y, size, color, sway) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.35 + sway * 0.12);
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.quadraticCurveTo(sway * 9, size * 1.8, sway * -5, size * 2.8);
  ctx.strokeStyle = "rgba(60,34,48,0.45)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  quad(ctx, [[0, -size], [size * 0.8, 0], [0, size], [-size * 0.8, 0]], color);
  quad(ctx, [[0, -size], [size * 0.8, 0], [0, size]], "rgba(255,255,255,0.28)");
  ctx.restore();
};

const KITES = ["#e8425f", "#ffb63c", "#7a52c9", "#2f9e8f"];
const SPARKS = ["#ffd34d", "#ff7d9c", "#7fe3ff", "#b7f08a", "#ffb06b"];

// What the sky is doing, in screen space behind the tower.
const drawWeather = (ctx, s, scenery, dt, night) => {
  const { falls } = s.scene;
  if (falls === "kites") {
    ctx.globalAlpha = 1 - night;
    KITES.forEach((color, i) => {
      const k = scenery.bits[i];
      k.x += (8 + k.z * 10) * dt;
      if (k.x > W + 40) k.x = -40;
      const sway = Math.sin(s.time * 1.6 + k.p);
      kite(ctx, k.x, 70 + i * 62 + sway * 9, 11 + k.z * 7, color, sway);
    });
  } else if (falls === "fireworks") {
    scenery.burstIn -= dt;
    if (dt > 0 && scenery.burstIn <= 0) {
      scenery.burstIn = rand(0.7, 1.5);
      scenery.bursts.push({
        x: rand(50, W - 50),
        y: rand(50, 250),
        r: rand(34, 66),
        color: SPARKS[Math.floor(rand(0, SPARKS.length))],
        age: 0,
      });
    }
    for (const b of scenery.bursts) {
      b.age += dt;
      const out = 1 - (1 - Math.min(1, b.age / 0.7)) ** 3;
      ctx.globalAlpha = Math.max(0, 1 - b.age / 1.4);
      ctx.fillStyle = b.color;
      for (let i = 0; i < 28; i += 1) {
        const a = (i / 14) * Math.PI * 2 + (i > 13 ? 0.22 : 0);
        const d = b.r * out * (i > 13 ? 0.58 : 1);
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d + b.age * b.age * 16, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    scenery.bursts = scenery.bursts.filter((b) => b.age < 1.4);
  } else if (falls === "rain") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    for (const d of scenery.bits) {
      const v = 380 + d.z * 320;
      d.y += v * dt;
      d.x -= v * 0.16 * dt;
      if (d.y > H) {
        d.y = -20;
        d.x = rand(0, W + 90);
      }
      ctx.globalAlpha = 0.16 + d.z * 0.3;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 2.4 - d.z, d.y + 13 + d.z * 7);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = "#ffffff";
    for (const d of scenery.bits) {
      d.y += (24 + d.z * 38) * dt;
      if (d.y > H) {
        d.y = -6;
        d.x = rand(0, W);
      }
      ctx.globalAlpha = 0.45 + d.z * 0.5;
      ctx.beginPath();
      ctx.arc(d.x + Math.sin(s.time + d.p) * 10, d.y, 1.2 + d.z * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
};

const draw = (ctx, s, scenery, dt) => {
  // The sky follows the camera, so it changes smoothly rather than per floor.
  const height = Math.max(0, (s.camera + (GROUND - H * 0.56)) / FLOOR);
  const sky = skyAt(s.scene.skies, Math.min(height, 40));
  const night = clamp((height - s.scene.dusk) / 12, 0, 1);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(sky.top));
  g.addColorStop(1, rgb(sky.bottom));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (night > 0) {
    ctx.fillStyle = "#ffffff";
    for (const star of scenery.stars) {
      ctx.globalAlpha = night * (0.45 + 0.4 * Math.sin(s.time * 2 + star.x));
      ctx.fillRect(star.x, star.y, star.r, star.r);
    }
    // Crescent moon, only once the sun is gone.
    ctx.globalAlpha = clamp((night - 0.4) * 2.5, 0, 1);
    ctx.beginPath();
    ctx.arc(388, 92, 26, Math.PI * 0.18, Math.PI * 1.45);
    ctx.quadraticCurveTo(372, 106, 388 + 26 * Math.cos(Math.PI * 0.18), 92 + 26 * Math.sin(Math.PI * 0.18));
    ctx.fillStyle = "#fdf3d3";
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (night < 0.35 && !s.scene.noSun) {
    ctx.globalAlpha = 1 - night / 0.35;
    ctx.beginPath();
    ctx.arc(388, 104 + height * 9, 30, 0, Math.PI * 2);
    ctx.fillStyle = "#fff6d8";
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Skyline, each layer sliding down at its own rate as the tower rises.
  ctx.fillStyle = rgb(mix(sky.bottom, sky.top, 0.35));
  for (const b of scenery.far) ctx.fillRect(b.x, GROUND - b.h + s.camera * 0.25, b.w, b.h + 400);
  ctx.fillStyle = rgb(mix(sky.bottom, [58, 34, 62], 0.42));
  for (const b of scenery.near) ctx.fillRect(b.x, GROUND - b.h + s.camera * 0.5, b.w, b.h + 400);

  ctx.fillStyle = `rgba(255,255,255,${0.78 - night * 0.62})`;
  for (const c of scenery.clouds) {
    c.x += c.v * dt;
    if (c.x > W + 60) c.x = -60;
    cloud(ctx, c.x, c.y + s.camera * 0.7, c.s);
  }

  drawWeather(ctx, s, scenery, dt, night);

  ctx.save();
  ctx.translate(0, s.camera);

  // Street
  if (s.camera < 140) {
    ctx.fillStyle = s.scene.grass;
    ctx.fillRect(0, GROUND, W, 14);
    ctx.fillStyle = "#4a4450";
    ctx.fillRect(0, GROUND + 14, W, 200);
    ctx.fillStyle = "#f3e6c8";
    for (let x = 8; x < W; x += 46) ctx.fillRect(x, GROUND + 36, 24, 3);
    for (const x of [34, 84, 402, 450]) {
      ctx.fillStyle = "#7b5138";
      ctx.fillRect(x - 2.5, GROUND - 14, 5, 16);
      ctx.beginPath();
      ctx.arc(x, GROUND - 24, 15, 0, Math.PI * 2);
      ctx.fillStyle = s.scene.tree[0];
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 5, GROUND - 29, 8, 0, Math.PI * 2);
      ctx.fillStyle = s.scene.tree[1];
      ctx.fill();
    }
  }

  s.floors.forEach((f, i) => {
    const y = GROUND - (i + 1) * FLOOR;
    if (y + s.camera > H + 20) return; // scrolled out of sight
    drawFloor(ctx, f, f.x, y + Math.sin(f.squash * Math.PI) * 2.5, night);
  });

  for (const d of s.debris) {
    ctx.save();
    ctx.translate(d.x + d.w / 2, d.y + FLOOR / 2);
    ctx.rotate(d.angle);
    drawFloor(ctx, d, -d.w / 2, -FLOOR / 2, night);
    ctx.restore();
  }

  // Crane hook with the next floor
  if (s.falling) {
    drawFloor(ctx, s.falling, s.falling.x, s.falling.y, night);
  } else if (s.endIn === null) {
    const y = topY(s) - SWING_GAP - FLOOR;
    const mid = s.crane.x + s.crane.w / 2;
    ctx.strokeStyle = night > 0.4 ? "rgba(255,255,255,0.75)" : "rgba(50,32,46,0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mid, -s.camera - 10);
    ctx.lineTo(mid, y - 26);
    ctx.moveTo(s.crane.x + 8, y);
    ctx.lineTo(mid, y - 26);
    ctx.lineTo(s.crane.x + s.crane.w - 8, y);
    ctx.stroke();
    roundRect(ctx, mid - 7, y - 33, 14, 11, 3);
    ctx.fillStyle = "#ffb52e";
    ctx.fill();
    drawFloor(ctx, { ...s.next, w: s.crane.w }, s.crane.x, y, night);
  }

  for (const r of s.rings) {
    const grow = r.age * 60;
    ctx.globalAlpha = 1 - r.age / 0.5;
    ctx.strokeStyle = "#fff1c4";
    ctx.lineWidth = 3;
    roundRect(ctx, r.x - grow, r.y - grow * 0.5, r.w + grow * 2, FLOOR + grow, 6);
    ctx.stroke();
  }
  ctx.fillStyle = "#f1e4d3";
  for (const p of s.dust) {
    ctx.globalAlpha = 0.7 * (1 - p.age / 0.6);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (1 + p.age), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "center";
  for (const w of s.words) {
    ctx.globalAlpha = Math.min(1, (1.1 - w.age) * 2);
    ctx.font = `800 ${w.size}px ${FONT}`;
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(48,20,36,0.7)";
    ctx.strokeText(w.text, w.x, w.y);
    ctx.fillStyle = w.color;
    ctx.fillText(w.text, w.x, w.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.textAlign = "center";
  ctx.font = `800 40px ${FONT}`;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(48,20,36,0.55)";
  ctx.strokeText(String(scoreOf(s)), W / 2, 52);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(String(scoreOf(s)), W / 2, 52);
};

const resultFor = (floors) =>
  floors >= 40
    ? "A skyscraper. The board is impressed."
    : floors >= 25
      ? "A proper corporate headquarters."
      : floors >= 12
        ? "The company is scaling up."
        : floors >= 5
          ? "A cosy startup office."
          : "Every company starts somewhere.";

const OfficeTower = ({ game, onExit }) => {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const state = useRef(null);
  if (!state.current) state.current = newRound();
  const scenery = useRef(null);
  if (!scenery.current) scenery.current = makeScenery();
  const calm = useRef(prefersReducedMotion());
  const round = useGame(game.id);
  const playing = round.status === "playing";

  const start = () => {
    // The first round is the one already on show behind the Play button.
    if (round.status !== "ready") {
      state.current = newRound();
      scenery.current = makeScenery();
    }
    round.start();
  };

  useGameLoop({
    canvasRef,
    width: W,
    height: H,
    running: playing,
    onFrame: (ctx, dt) => {
      const s = state.current;
      if (dt > 0) {
        const before = scoreOf(s);
        update(s, dt);
        if (scoreOf(s) !== before) round.setScore(scoreOf(s));
      }
      draw(ctx, s, scenery.current, calm.current ? 0 : dt);
      if (dt > 0 && s.endIn !== null && s.endIn <= 0) round.finish(scoreOf(s));
    },
  });

  useEffect(() => {
    if (!playing) return undefined;
    // Off the button that was just pressed, so Space drops a floor instead
    // of pressing that button again.
    stageRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (![" ", "Enter", "ArrowDown"].includes(e.key) || e.target.closest?.("button")) return;
      e.preventDefault();
      if (!e.repeat) drop(state.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing]);

  return (
    <GameLayout
      game={game}
      stageRef={stageRef}
      stageWidth={`min(32rem, calc((100dvh - 12rem) * ${W / H}))`}
      stats={[
        { label: "Floors", value: round.score },
        { label: "Best", value: round.best },
      ]}
      actions={<RoundActions round={round} onStart={start} />}
    >
      <canvas
        ref={canvasRef}
        aria-label="Office Tower game area"
        onPointerDown={() => playing && drop(state.current)}
        className="block w-full cursor-pointer select-none"
        style={{ aspectRatio: `${W} / ${H}`, touchAction: "manipulation" }}
      />
      <RoundOverlay
        game={game}
        round={round}
        resultLine={resultFor(round.score)}
        onStart={start}
        onExit={onExit}
      />
    </GameLayout>
  );
};

export default OfficeTower;
