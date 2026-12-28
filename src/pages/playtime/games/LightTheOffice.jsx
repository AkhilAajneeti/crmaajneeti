import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "components/AppIcon";
import GameLayout, { SideButton, StageButton, StageOverlay } from "../components/GameLayout";
import { readBest, saveBest } from "../bestScores";
import { newSeed, seeded } from "../useGame";

/**
 * Board puzzle: turn the cable tiles until power from the middle reaches
 * every desk. Plain SVG and buttons — nothing runs between clicks.
 *
 * Every board is new; the level only sets its size. A board is made by wiring
 * the grid first and turning the tiles afterwards, so it can always be solved.
 */

// Openings of a tile as bits: north 1, east 2, south 4, west 8.
const SIDES = [
  { bit: 1, back: 4, dx: 0, dy: -1 },
  { bit: 2, back: 8, dx: 1, dy: 0 },
  { bit: 4, back: 1, dx: 0, dy: 1 },
  { bit: 8, back: 2, dx: -1, dy: 0 },
];
const turn = (mask, times) => {
  let m = mask;
  for (let i = 0; i < times % 4; i += 1) m = ((m << 1) | (m >> 3)) & 15;
  return m;
};

const sizeFor = (level) => (level <= 3 ? 5 : level <= 8 ? 6 : 7);
const DEVICES = ["monitor", "lamp", "cup", "printer", "phone", "fan"];

/** A fresh board for `level`, different on every call. */
export const buildLevel = (level, seed = newSeed()) => {
  const size = sizeFor(level);
  const random = seeded(seed);
  // The power source sits anywhere but on the rim.
  const inner = () => 1 + Math.floor(random() * (size - 2));
  const source = inner() * size + inner();
  const masks = new Array(size * size).fill(0);
  const seen = new Set([source]);
  const open = [source];

  // Grow a tree from the power source until every tile is wired in.
  while (open.length) {
    const pick = random() < 0.55 ? open.length - 1 : Math.floor(random() * open.length);
    const cell = open[pick];
    const x = cell % size;
    const y = Math.floor(cell / size);
    const free = SIDES.filter(({ dx, dy }) => {
      const nx = x + dx;
      const ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < size && ny < size && !seen.has(ny * size + nx);
    });
    if (!free.length) {
      open.splice(pick, 1);
      continue;
    }
    const side = free[Math.floor(random() * free.length)];
    const next = (y + side.dy) * size + x + side.dx;
    masks[cell] |= side.bit;
    masks[next] |= side.back;
    seen.add(next);
    open.push(next);
  }

  const tiles = masks.map((mask, i) => ({
    mask,
    device:
      i !== source && [1, 2, 4, 8].includes(mask)
        ? DEVICES[Math.floor(random() * DEVICES.length)]
        : null,
  }));
  const turns = masks.map(() => Math.floor(random() * 4));
  // Fewest clicks back to the wiring it was built from (a straight cable
  // looks the same after two turns, so it never needs more than one).
  const par = masks.reduce((sum, mask, i) => {
    let clicks = 0;
    while (turn(mask, turns[i] + clicks) !== mask) clicks += 1;
    return sum + clicks;
  }, 0);
  const board = { id: seed, size, source, tiles, turns, par };
  // Turned back into place by pure chance? Take another one.
  return poweredTiles(board, turns).size === tiles.length ? buildLevel(level, seed + 1) : board;
};

/** Tiles that power reaches with the given turns. */
export const poweredTiles = ({ size, source, tiles }, turns) => {
  const now = tiles.map((t, i) => turn(t.mask, turns[i]));
  const lit = new Set([source]);
  const queue = [source];
  while (queue.length) {
    const cell = queue.pop();
    const x = cell % size;
    const y = Math.floor(cell / size);
    for (const { bit, back, dx, dy } of SIDES) {
      const nx = x + dx;
      const ny = y + dy;
      const next = ny * size + nx;
      if (!(now[cell] & bit) || nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      if (now[next] & back && !lit.has(next)) {
        lit.add(next);
        queue.push(next);
      }
    }
  }
  return lit;
};

const Device = ({ kind, on }) => {
  const body = on ? "#fff4dc" : "#8d7079";
  const glow = on ? "#ffc556" : "#4b343c";
  const line = "#2b181e";
  return (
    <g stroke={line} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
      {kind === "monitor" && (
        <>
          <path d="M43 66h14M50 60v6" stroke={body} strokeWidth="4" />
          <rect x="30" y="32" width="40" height="28" rx="4" fill={body} />
          <rect x="35" y="37" width="30" height="18" rx="2" fill={glow} stroke="none" />
          {on && <path d="M39 50l6-6 5 4 9-8" stroke="#8a1230" fill="none" />}
        </>
      )}
      {kind === "lamp" && (
        <>
          {on && <path d="M37 47h26l9 20H28z" fill="#ffc556" opacity="0.35" stroke="none" />}
          <path d="M41 30h18l8 18H33z" fill={glow} />
          <path d="M50 48v18" stroke={body} strokeWidth="4" />
          <path d="M39 68h22" stroke={body} strokeWidth="5" />
        </>
      )}
      {kind === "cup" && (
        <>
          <path d="M62 44h5a6 6 0 0 1 0 13h-6" fill="none" stroke={body} strokeWidth="4" />
          <path d="M34 40h29v16a10 10 0 0 1-10 10h-9a10 10 0 0 1-10-10z" fill={body} />
          <path d="M37 43h23v5H37z" fill={on ? "#b4642a" : glow} stroke="none" />
          {on && <path d="M43 34c-3-4 3-5 0-9M54 34c-3-4 3-5 0-9" stroke="#fff4dc" fill="none" />}
        </>
      )}
      {kind === "phone" && (
        <>
          <rect x="37" y="27" width="26" height="46" rx="6" fill={body} />
          <rect x="41" y="33" width="18" height="30" rx="2" fill={glow} stroke="none" />
          <path d="M47 68h6" />
          {on && <path d="M45 44h10M45 50h10M45 56h6" stroke="#8a1230" fill="none" />}
        </>
      )}
      {kind === "fan" && (
        <>
          <path d="M50 58v11M39 70h22" stroke={body} strokeWidth="5" />
          <circle cx="50" cy="44" r="18" fill={on ? "#7ed8e6" : glow} />
          <path
            d="M50 44q-3-12 5-14 6 4-5 14 12-3 14 5-4 6-14-5 3 12-5 14-6-4 5-14-12 3-14-5 4-6 14 5z"
            fill={body}
            strokeWidth="2"
          />
          <circle cx="50" cy="44" r="3.5" fill={line} stroke="none" />
        </>
      )}
      {kind === "printer" && (
        <>
          <path d="M37 30h26v14H37z" fill={on ? "#ffffff" : glow} />
          <rect x="30" y="42" width="40" height="18" rx="4" fill={body} />
          <path d="M37 55h26v13H37z" fill={on ? "#ffffff" : glow} />
          <circle cx="63" cy="48" r="2.4" fill={on ? "#36c98f" : line} stroke="none" />
        </>
      )}
    </g>
  );
};

const Tile = memo(({ index, tile, turns, lit, isSource, locked, onTurn }) => {
  const arms = SIDES.filter((s) => tile.mask & s.bit).map(
    (s) => `M50 50L${50 + s.dx * 50} ${50 + s.dy * 50}`,
  );
  const name = isSource ? "Power source" : tile.device || "cable";
  return (
    <button
      type="button"
      data-tile={index}
      onClick={() => onTurn(index)}
      disabled={locked}
      aria-label={`${name}, ${lit ? "powered" : "no power"}. Turn`}
      className="relative aspect-square rounded-[14%] bg-[#33202a] transition-colors hover:bg-[#432b36] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc556] disabled:hover:bg-[#33202a]"
    >
      <svg viewBox="0 0 100 100" className="block h-full w-full" aria-hidden="true">
        <g
          style={{
            transform: `rotate(${turns * 90}deg)`,
            transformOrigin: "50px 50px",
            transition: "transform 160ms ease-out",
          }}
          strokeLinecap="round"
          fill="none"
        >
          {arms.map((d) => (
            <g key={d}>
              {lit && <path d={d} stroke="#ffb52e" strokeWidth="30" opacity="0.16" />}
              <path d={d} stroke={lit ? "#a8541a" : "#22131a"} strokeWidth="17" />
              <path d={d} stroke={lit ? "#ffc556" : "#6b4e59"} strokeWidth="9" />
              {lit && <path d={d} stroke="#fff3d1" strokeWidth="3" />}
            </g>
          ))}
        </g>
        {isSource ? (
          <>
            <circle cx="50" cy="50" r="29" fill="#ffc556" />
            <circle cx="50" cy="50" r="29" fill="none" stroke="#a8541a" strokeWidth="4" />
            <path d="M54 30L38 54h11l-4 17 17-25H51z" fill="#6d1022" />
          </>
        ) : tile.device ? (
          <>
            <circle cx="50" cy="50" r="30" fill={lit ? "#7a2a35" : "#22131a"} />
            <Device kind={tile.device} on={lit} />
          </>
        ) : (
          <circle cx="50" cy="50" r="8" fill={lit ? "#ffc556" : "#6b4e59"} />
        )}
      </svg>
    </button>
  );
});
Tile.displayName = "Tile";

const starsFor = (moves, par) => (moves <= par + 2 ? 3 : moves <= par * 1.5 ? 2 : 1);

const LightTheOffice = ({ game, onExit }) => {
  const [done, setDone] = useState(() => readBest(game.id));
  const [level, setLevel] = useState(() => readBest(game.id) + 1);
  const [board, setBoard] = useState(() => buildLevel(level));
  const [turns, setTurns] = useState(board.turns);
  const [moves, setMoves] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const stageRef = useRef(null);

  const load = (nextBoard) => {
    setBoard(nextBoard);
    setTurns(nextBoard.turns);
    setMoves(0);
    setShowResult(false);
  };
  /** Starts `next` (or this level again) on a new board. */
  const goTo = (next) => {
    setLevel(next);
    load(buildLevel(next));
  };

  const lit = useMemo(() => poweredTiles(board, turns), [board, turns]);
  const solved = lit.size === board.tiles.length;

  // Let the fully lit board be seen for a moment before the result covers it.
  useEffect(() => {
    if (!solved) return undefined;
    if (saveBest(game.id, level)) setDone(level);
    const id = setTimeout(() => setShowResult(true), 900);
    return () => clearTimeout(id);
  }, [solved, level, game.id]);

  const onTurn = useCallback((index) => {
    setTurns((prev) => prev.map((t, i) => (i === index ? t + 1 : t)));
    setMoves((m) => m + 1);
  }, []);

  // Arrow keys walk the board; Enter or Space turns the tile in focus.
  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -board.size, ArrowDown: board.size }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = document.activeElement?.dataset?.tile;
    const from = at === undefined ? board.source - step : Number(at);
    const to = from + step;
    const sameRow = Math.floor(to / board.size) === Math.floor(from / board.size);
    if (to < 0 || to >= board.tiles.length || (Math.abs(step) === 1 && !sameRow)) return;
    stageRef.current?.querySelector(`[data-tile="${to}"]`)?.focus();
  };

  const stars = starsFor(moves, board.par);

  return (
    <GameLayout
      game={game}
      stageRef={stageRef}
      stageWidth="min(34rem, calc(100dvh - 13rem))"
      stats={[
        { label: "Level", value: level },
        { label: "Moves", value: moves },
      ]}
      actions={
        <>
          <SideButton icon="RotateCcw" onClick={() => load(board)} disabled={!moves || solved}>
            Reset
          </SideButton>
          <SideButton icon="RefreshCw" onClick={() => goTo(level)}>
            Shuffle
          </SideButton>
        </>
      }
    >
      <div className="bg-[#22131a] p-3 sm:p-4" onKeyDown={onKeyDown}>
        <div
          className="grid gap-1 sm:gap-1.5"
          style={{ gridTemplateColumns: `repeat(${board.size}, minmax(0, 1fr))` }}
        >
          {board.tiles.map((tile, i) => (
            <Tile
              key={`${board.id}-${i}`}
              index={i}
              tile={tile}
              turns={turns[i]}
              lit={lit.has(i)}
              isSource={i === board.source}
              locked={solved}
              onTurn={onTurn}
            />
          ))}
        </div>
      </div>

      {showResult && (
        <StageOverlay>
          <p className="text-sm text-white/85">Level {level} complete</p>
          <p className="my-3 flex justify-center gap-2" aria-label={`${stars} of 3 stars`}>
            {[1, 2, 3].map((n) => (
              <Icon
                key={n}
                name="Star"
                size={34}
                fill={n <= stars ? "#ffc556" : "none"}
                className={n <= stars ? "text-[#ffc556]" : "text-white/40"}
              />
            ))}
          </p>
          <p className="mb-5 text-sm text-white/85">
            {moves} moves. It can be done in {board.par}.
          </p>
          <div className="flex flex-col items-center gap-1">
            <StageButton icon="Play" onClick={() => goTo(level + 1)} autoFocus>
              Next level
            </StageButton>
            <StageButton quiet onClick={onExit}>
              All games
            </StageButton>
          </div>
        </StageOverlay>
      )}
      <p className="sr-only" aria-live="polite">
        {lit.size} of {board.tiles.length} tiles powered. {done} levels completed.
      </p>
    </GameLayout>
  );
};

export default LightTheOffice;
