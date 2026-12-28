import React, { useCallback, useEffect, useRef, useState } from "react";
import GameLayout, { SideButton, StageButton, StageOverlay } from "../components/GameLayout";
import { readBest, saveBest, storageKey } from "../bestScores";
import { clamp, newSeed, seeded, shuffled } from "../useGame";

/**
 * Word search on a notepad: office words are hidden among the letters, and
 * the player marks them with a highlighter. One SVG; the only thing that runs
 * by itself is a one-second clock.
 *
 * Every board is new: a random theme and random words each time, steering
 * away from what this player has just had. The level only sets how hard it is.
 */

const THEMES = [
  ["Sales floor", "TARGET QUOTA PIPELINE CLIENT PITCH DISCOUNT INVOICE REFERRAL REVENUE BONUS DEAL FOLLOWUP PROSPECT CLOSING CONTRACT DEMO PRICING UPSELL FUNNEL NEGOTIATE COLDCALL SIGNATURE TERRITORY LEADS QUOTE REPEAT"],
  ["Chai break", "SAMOSA BISCUIT GINGER CARDAMOM KETTLE SUGAR MASALA PAKORA TOAST COFFEE SNACK FRIENDS KULHAD BUNMASKA MATHRI CUTTING LEMON SAUCER STRAINER GOSSIP RUSK NAMKEEN JALEBI KACHORI TULSI FOAM"],
  ["Meeting room", "AGENDA MINUTES WHITEBOARD PROJECTOR MARKER SPEAKER NOTES DEADLINE FEEDBACK SCHEDULE INVITE PLAN ACTION SUMMARY QUESTION SLIDES BRAINSTORM DECISION WEBCAM MUTED REVIEW HANDSHAKE CHAIRS UPDATE AGREE TOPIC"],
  ["On your desk", "STAPLER NOTEBOOK KEYBOARD MONITOR CALENDAR LAPTOP CHARGER PENCIL HEADSET FOLDER MOUSE PLANT ERASER SCISSORS HIGHLIGHTER DRAWER LAMP PRINTER ENVELOPE DIARY COASTER TISSUES GLUE RULER BOTTLE PHONE"],
  ["Marketing", "CAMPAIGN HASHTAG BRAND LOGO SLOGAN BANNER AUDIENCE TRENDING CONTENT VIRAL BILLBOARD REACH INFLUENCER POSTER CLICKS JINGLE LAUNCH SURVEY REEL FOLLOWERS TAGLINE CREATIVE STORY LANDING DESIGN MASCOT"],
  ["IT support", "PASSWORD ROUTER BROWSER SERVER BACKUP DATABASE FIREWALL NETWORK RESTART CABLE SCREEN DOWNLOAD VIRUS LOGIN CURSOR FOLDER WINDOW SOFTWARE UPGRADE BUFFER ETHERNET CLOUD ADMIN TICKET DRIVER PIXEL"],
  ["People team", "INTERVIEW ONBOARD PAYROLL HOLIDAY TRAINING POLICY APPRAISAL TEAMWORK CULTURE WELCOME RESUME GROWTH MENTOR BENEFITS PROMOTION LEAVE HANDBOOK OFFER JOINING SKILLS WELLNESS INTERN BUDDY REWARD TALENT ORIENTATE"],
  ["Accounts", "BUDGET LEDGER AUDIT EXPENSE RECEIPT PROFIT SALARY BALANCE CREDIT VOUCHER INTEREST CASHFLOW CHEQUE ASSETS REFUND PAYMENT TAXES SAVINGS PENNY MARGIN FINANCE ACCOUNT RUPEE WALLET DEPOSIT TOTAL"],
  ["The commute", "METRO TRAFFIC SCOOTER HELMET TICKET PLATFORM BICYCLE SIGNAL PARKING HIGHWAY UMBRELLA RICKSHAW FLYOVER PETROL CROSSING PODCAST BACKPACK TUNNEL DRIVER STATION SEATBELT DIVERSION POTHOLE BRIDGE CARPOOL WINDOW"],
  ["Weekend plans", "MOVIE CRICKET PICNIC SLEEP BRUNCH SHOPPING FAMILY MUSIC TRAVEL GAMING BEACH HIKING POPCORN BARBECUE NAPPING GARDEN PAINTING KARAOKE BOWLING CAMPING CYCLING READING BAKING ROADTRIP CARROM SUNDAY"],
  ["Indian cities", "DELHI MUMBAI JAIPUR LUCKNOW CHENNAI KOLKATA INDORE BHOPAL SURAT KOCHI NAGPUR PATNA VARANASI UDAIPUR MYSURU AMRITSAR GWALIOR SHIMLA RANCHI GUWAHATI HYDERABAD CHANDIGARH AHMEDABAD VADODARA KANPUR NASHIK"],
  ["Office party", "BALLOON CAKE DANCE PIZZA CANDLES CHEERS SELFIE SURPRISE TROPHY LAUGHTER GIFTS CONFETTI STREAMER PLAYLIST COSTUME ANTAKSHARI SPEECH PHOTO RIBBON DESSERT GAMES DHOL TOAST SPARKLE GUESTS MOCKTAIL"],
  ["Street food", "MOMOS PANIPURI BHELPURI VADAPAV JALEBI KATHIROLL CHOWMEIN CHUTNEY LASSI KULFI DOSA IDLI CHAAT FALOODA PARATHA TIKKI RABRI POHA KEBAB NIMBU BHUTTA MISAL FRANKIE UTTAPAM CHOLE BHATURE"],
  ["Real estate", "BALCONY TERRACE PLOT BROKER MORTGAGE KITCHEN APARTMENT TENANT LOCATION VILLA GARDEN PARKING LOBBY POSSESSION BUILDER BROCHURE SITEVISIT TOWER BOOKING CARPET DUPLEX FACING FLOORPLAN GATED ELEVATOR AMENITIES"],
  ["Festivals", "DIWALI HOLI PONGAL ONAM NAVRATRI CHRISTMAS BAISAKHI RAKHI LOHRI DUSSEHRA RANGOLI LANTERN GULAL MITHAI GARBA MEHNDI FAMILY LIGHTS KITES DIYA TORAN DANDIYA JANMASHTAMI BUNTING SWEETS FIREWORK"],
  ["Cricket match", "WICKET BOUNDARY BATSMAN BOWLER UMPIRE INNINGS SIXER STUMPS GLOVES FIELDER SPINNER YORKER GOOGLY TROPHY STADIUM CAPTAIN CENTURY PITCH HELMET POWERPLAY RUNOUT CATCH APPEAL REPLAY DRESSING TOSS"],
  ["Team spirit", "TRUST HELPFUL TOGETHER KINDNESS SUPPORT HONESTY PATIENCE RESPECT LISTEN COURAGE FOCUS ENERGY SHARING PASSION SUCCESS CREATIVE LEADER BALANCE SMILE CURIOUS HUMOUR LEARNING VISION EFFORT THANKYOU CELEBRATE"],
  ["Weather report", "MONSOON THUNDER RAINBOW SUNSHINE BREEZE WINTER SUMMER FOGGY LIGHTNING CLOUDY DRIZZLE HUMID SNOWFALL HAILSTONE SPRING AUTUMN STORM FORECAST UMBRELLA PUDDLE SWEATER HEATWAVE CYCLONE FROST TEMPERATURE GUST"],
  ["In the wild", "TIGER ELEPHANT PEACOCK MONKEY LEOPARD PARROT DOLPHIN RABBIT SQUIRREL CAMEL PANDA GIRAFFE PENGUIN KANGAROO TORTOISE CHEETAH ZEBRA CROCODILE HEDGEHOG OSTRICH DEER BUFFALO EAGLE OTTER FLAMINGO BUTTERFLY"],
  ["Fruit basket", "MANGO BANANA PAPAYA GUAVA LITCHI ORANGE COCONUT PINEAPPLE CHERRY APRICOT POMEGRANATE MELON GRAPES KIWI STRAWBERRY PEACH CUSTARD JAMUN AVOCADO BLUEBERRY APPLE SAPOTA PEAR PLUM LEMON JACKFRUIT"],
].map(([name, words]) => ({ name, words: words.split(" ") }));

const FILLER = "EEEAAARRRIIOOTTTNNNSSLLCCUUDDPPMMHHGGBBFYWKV";
// Never let random letters spell something rude at work.
const RUDE = ["SEX", "ASS", "TIT", "CUM", "FAG", "FUC", "FUK", "SHIT", "DICK", "COCK", "PORN", "RAPE", "SLUT", "NIG"];
const INKS = ["#ffe05c", "#ffa3cd", "#8fe9c2", "#95d3ff", "#ffc183", "#cdb6ff", "#c9ec7a", "#ffb0a3", "#9fe3ea"];

const ALL_WAYS = [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]];

/** Letters from a to b (inclusive), or [] when they are not on one line. */
export const cellsBetween = (a, b) => {
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  const len = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  if (a.x + dx * len !== b.x || a.y + dy * len !== b.y) return [];
  return Array.from({ length: len + 1 }, (_, i) => ({ x: a.x + dx * i, y: a.y + dy * i }));
};

const softenFiller = (grid, fixed, size, random) => {
  const swap = "VWKGYZ";
  for (let pass = 0; pass < 20; pass += 1) {
    let clean = true;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        for (const [dx, dy] of ALL_WAYS) {
          for (const bad of RUDE) {
            const ex = x + dx * (bad.length - 1);
            const ey = y + dy * (bad.length - 1);
            if (ex < 0 || ey < 0 || ex >= size || ey >= size) continue;
            const cells = cellsBetween({ x, y }, { x: ex, y: ey });
            if (cells.some((c, i) => grid[c.y][c.x] !== bad[i])) continue;
            const free = cells.find((c) => !fixed[c.y][c.x]);
            if (!free) continue; // part of a real word, e.g. pASSword
            grid[free.y][free.x] = swap[Math.floor(random() * swap.length)];
            clean = false;
          }
        }
      }
    }
    if (clean) return;
  }
};

const overlaps = (a, b) => {
  const back = [...b].reverse().join("");
  return a.includes(b) || b.includes(a) || a.includes(back) || back.includes(a);
};

/**
 * A fresh board for `level`, different on every call. `history` is what was
 * played lately, oldest first: recent themes are skipped, and words that have
 * not been seen come first, then the ones seen longest ago.
 */
export const buildBoard = (level, history = {}, seed = newSeed()) => {
  const { themes: pastThemes = [], words: pastWords = [] } = history;
  const size = level <= 4 ? 9 : level <= 10 ? 10 : 11;
  const count = size - 2;
  // Early boards read forwards only; backwards words come in from level 7.
  const ways = ALL_WAYS.slice(0, level <= 2 ? 3 : level <= 6 ? 4 : 8);

  for (let attempt = 0; ; attempt += 1) {
    const random = seeded(seed + attempt * 7919);
    const rested = THEMES.filter((t) => !pastThemes.includes(t.name));
    const theme = shuffled(rested.length ? rested : THEMES, random)[0];
    const words = [];
    const pool = shuffled(theme.words.filter((w) => w.length <= size), random).sort(
      (a, b) => pastWords.lastIndexOf(a) - pastWords.lastIndexOf(b),
    );
    for (const word of pool) {
      if (words.length < count && !words.some((w) => overlaps(w, word))) words.push(word);
    }

    const grid = Array.from({ length: size }, () => Array(size).fill(""));
    const places = {};
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      for (let tries = 0; tries < 150 && !places[word]; tries += 1) {
        const [dx, dy] = ways[Math.floor(random() * ways.length)];
        const a = { x: Math.floor(random() * size), y: Math.floor(random() * size) };
        const b = { x: a.x + dx * (word.length - 1), y: a.y + dy * (word.length - 1) };
        if (b.x < 0 || b.y < 0 || b.x >= size || b.y >= size) continue;
        const cells = cellsBetween(a, b);
        if (cells.some((c, i) => grid[c.y][c.x] && grid[c.y][c.x] !== word[i])) continue;
        cells.forEach((c, i) => {
          grid[c.y][c.x] = word[i];
        });
        places[word] = { a, b };
      }
      if (!places[word]) break;
    }
    if (words.some((w) => !places[w])) continue; // did not fit; try another mix

    const fixed = grid.map((row) => row.map(Boolean));
    for (const row of grid) {
      row.forEach((letter, x) => {
        if (!letter) row[x] = FILLER[Math.floor(random() * FILLER.length)];
      });
    }
    softenFiller(grid, fixed, size, random);
    return { size, theme: theme.name, words, grid, places };
  }
};

// What was played lately, kept in this browser so that words do not come
// straight back the next day either.
const HISTORY = "playtime_words_v1";
const readHistory = () => {
  try {
    return JSON.parse(localStorage.getItem(storageKey(HISTORY))) || {};
  } catch {
    return {};
  }
};
/** `history` with this board's theme and words moved to its recent end. */
export const withBoard = ({ themes = [], words = [] }, board) => ({
  themes: [...themes.filter((t) => t !== board.theme), board.theme].slice(-10),
  words: [...words.filter((w) => !board.words.includes(w)), ...board.words].slice(-400),
});
const remember = (board) => {
  try {
    localStorage.setItem(
      storageKey(HISTORY),
      JSON.stringify(withBoard(readHistory(), board)),
    );
  } catch {
    /* storage blocked: boards are still random */
  }
};

/** The word a marked line spells, forwards or backwards, or null. */
export const wordOnLine = (board, a, b, left) => {
  const text = cellsBetween(a, b).map((c) => board.grid[c.y][c.x]).join("");
  const back = [...text].reverse().join("");
  return left.find((w) => w === text || w === back) || null;
};

// Snap the end of a stroke to the nearest of the eight straight directions.
const snapEnd = (a, to, size) => {
  const dx = to.x - a.x;
  const dy = to.y - a.y;
  if (!dx && !dy) return a;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.round(Math.cos(angle));
  const uy = Math.round(Math.sin(angle));
  let len = Math.max(Math.abs(dx), Math.abs(dy));
  while (len > 0) {
    const x = a.x + ux * len;
    const y = a.y + uy * len;
    if (x >= 0 && y >= 0 && x < size && y < size) return { x, y };
    len -= 1;
  }
  return a;
};

const same = (a, b) => a.x === b.x && a.y === b.y;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const CELL = 10;
const mid = (n) => n * CELL + CELL / 2;

const Stroke = ({ a, b, color, className }) => (
  <line
    x1={mid(a.x)}
    y1={mid(a.y)}
    // A zero-length line would not be painted in every browser.
    x2={mid(b.x) + 0.01}
    y2={mid(b.y)}
    stroke={color}
    strokeWidth="7.6"
    strokeLinecap="round"
    className={className}
    style={{ mixBlendMode: "multiply" }}
  />
);

const WordHunt = ({ game, onExit }) => {
  const [level, setLevel] = useState(() => readBest(game.id) + 1);
  const [board, setBoard] = useState(() => buildBoard(level, readHistory()));
  const [found, setFound] = useState([]); // [{ word, a, b }]
  const [mark, setMarkState] = useState(null); // { a, b, picking }
  const [missed, setMissed] = useState(null);
  const [cursor, setCursor] = useState(null); // keyboard position
  const [hint, setHint] = useState(null); // a word whose first letter is shown
  const [seconds, setSeconds] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const svgRef = useRef(null);
  const stageRef = useRef(null);

  // Pointer events can arrive faster than renders, so handlers read this.
  const markRef = useRef(null);
  const setMark = useCallback((next) => {
    markRef.current = next;
    setMarkState(next);
  }, []);

  useEffect(() => remember(board), [board]);

  /** Starts `next` (or this level again) with new words. */
  const goTo = (next) => {
    setLevel(next);
    setBoard(buildBoard(next, readHistory()));
    setFound([]);
    setMark(null);
    setMissed(null);
    setCursor(null);
    setHint(null);
    setSeconds(0);
    setShowResult(false);
  };

  const left = board.words.filter((w) => !found.some((f) => f.word === w));
  const finished = left.length === 0;

  useEffect(() => {
    if (finished) return undefined;
    const id = setInterval(() => {
      if (!document.hidden) setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [finished, board]);

  useEffect(() => {
    if (!finished) return undefined;
    saveBest(game.id, level);
    const id = setTimeout(() => setShowResult(true), 800);
    return () => clearTimeout(id);
  }, [finished, level, game.id]);

  useEffect(() => {
    if (!missed) return undefined;
    const id = setTimeout(() => setMissed(null), 350);
    return () => clearTimeout(id);
  }, [missed]);

  const finishMark = (a, b) => {
    setMark(null);
    const word = wordOnLine(board, a, b, left);
    if (!word) {
      setMissed({ a, b });
      return;
    }
    setFound((prev) => [...prev, { word, a, b }]);
    if (hint === word) setHint(null);
  };

  const cellAt = (e) => {
    const box = svgRef.current.getBoundingClientRect();
    const at = (v, start, length) =>
      clamp(Math.floor(((v - start) / length) * board.size), 0, board.size - 1);
    return { x: at(e.clientX, box.left, box.width), y: at(e.clientY, box.top, box.height) };
  };

  // Drag across a word, or tap its first letter and then its last.
  const onDown = (e) => {
    if (finished) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setCursor(null);
    const cell = cellAt(e);
    const m = markRef.current;
    if (m?.picking) setMark({ a: m.a, b: snapEnd(m.a, cell, board.size), dragging: true, second: true });
    else setMark({ a: cell, b: cell, dragging: true });
  };
  const onMove = (e) => {
    const m = markRef.current;
    if (!m?.dragging) return;
    const b = snapEnd(m.a, cellAt(e), board.size);
    if (!same(b, m.b)) setMark({ ...m, b });
  };
  const onUp = () => {
    const m = markRef.current;
    if (!m?.dragging) return;
    if (!same(m.a, m.b)) finishMark(m.a, m.b);
    else setMark(m.second ? null : { a: m.a, b: m.a, picking: true });
  };

  const onKeyDown = (e) => {
    if (finished) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const at = cursor || { x: Math.floor(board.size / 2), y: Math.floor(board.size / 2) };
    if (step) {
      e.preventDefault();
      const next = {
        x: clamp(at.x + step[0], 0, board.size - 1),
        y: clamp(at.y + step[1], 0, board.size - 1),
      };
      setCursor(next);
      if (mark?.picking) setMark({ ...mark, b: snapEnd(mark.a, next, board.size) });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!cursor) setCursor(at);
      else if (!mark) setMark({ a: at, b: at, picking: true });
      else if (same(mark.a, mark.b)) setMark(null);
      else finishMark(mark.a, mark.b);
    } else if (e.key === "Escape") setMark(null);
  };

  const inkOf = (word) => INKS[board.words.indexOf(word) % INKS.length];
  const side = board.size * CELL;

  return (
    <GameLayout
      game={game}
      stageRef={stageRef}
      stageWidth="min(33rem, max(19rem, calc(100dvh - 19.5rem)))"
      stats={[
        { label: "Level", value: level },
        { label: "Time", value: clock(seconds) },
      ]}
      actions={
        <>
          <SideButton
            icon="Lightbulb"
            onClick={() => setHint(left[0])}
            disabled={finished || Boolean(hint)}
          >
            Hint
          </SideButton>
          <SideButton icon="RefreshCw" onClick={() => goTo(level)}>
            Shuffle
          </SideButton>
        </>
      }
    >
      <div className="bg-[#fffdf4] text-[#2c2430]">
        {/* The pad's glued top edge */}
        <div className="flex items-center justify-between bg-[#1f6f66] px-4 py-2.5 text-white sm:px-6">
          <h2 className="text-base font-bold">{board.theme}</h2>
          <p className="text-sm font-semibold tabular-nums">
            {found.length} of {board.words.length} found
          </p>
        </div>

        <div className="px-3 pt-3 sm:px-5 sm:pt-4">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${side} ${side}`}
            tabIndex={0}
            role="application"
            aria-label={`Letter grid, ${board.theme}. Arrow keys move, Enter marks the first and last letter of a word.`}
            className="block w-full cursor-crosshair select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#1f6f66]"
            style={{ touchAction: "none" }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setMark(null)}
            onKeyDown={onKeyDown}
          >
            {Array.from({ length: board.size - 1 }, (_, i) => (
              <line
                key={i}
                x1="0"
                x2={side}
                y1={(i + 1) * CELL}
                y2={(i + 1) * CELL}
                stroke="#cfe3ee"
                strokeWidth="0.25"
              />
            ))}
            {found.map((f) => (
              <Stroke key={f.word} a={f.a} b={f.b} color={inkOf(f.word)} />
            ))}
            {missed && <Stroke a={missed.a} b={missed.b} color="#ffb9b3" className="animate-pulse" />}
            {mark && <Stroke a={mark.a} b={mark.b} color="#d9d4dc" />}
            {hint && (
              <circle
                cx={mid(board.places[hint].a.x)}
                cy={mid(board.places[hint].a.y)}
                r="4.4"
                fill="none"
                stroke="#e2622b"
                strokeWidth="0.9"
                strokeDasharray="2.2 1.2"
              />
            )}
            {cursor && (
              <rect
                x={cursor.x * CELL + 0.6}
                y={cursor.y * CELL + 0.6}
                width={CELL - 1.2}
                height={CELL - 1.2}
                rx="2"
                fill="none"
                stroke="#1f6f66"
                strokeWidth="0.7"
              />
            )}
            <g
              fontFamily="Inter, system-ui, sans-serif"
              fontSize="5.6"
              fontWeight="700"
              textAnchor="middle"
              fill="#2c2430"
              pointerEvents="none"
            >
              {board.grid.map((row, y) =>
                row.map((letter, x) => (
                  <text key={`${x}-${y}`} x={mid(x)} y={mid(y) + 2}>
                    {letter}
                  </text>
                )),
              )}
            </g>
          </svg>
        </div>

        <ul className="flex flex-wrap justify-center gap-x-2 gap-y-1.5 px-3 pb-4 pt-3 sm:px-5 sm:pb-5">
          {board.words.map((word) => {
            const done = !left.includes(word);
            return (
              <li
                key={word}
                className={`rounded px-1.5 py-0.5 text-[13px] font-bold tracking-wide ${
                  done ? "text-[#2c2430]/60 line-through" : ""
                }`}
                style={done ? { backgroundColor: inkOf(word) } : undefined}
              >
                {word}
              </li>
            );
          })}
        </ul>
      </div>

      {showResult && (
        <StageOverlay>
          <p className="text-sm text-white/85">Level {level} complete</p>
          <p className="my-1 text-6xl font-bold tabular-nums">{clock(seconds)}</p>
          <p className="mb-5 text-sm text-white/85">
            You found all {board.words.length} words in {board.theme}.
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
        {found.length ? `Found ${found[found.length - 1].word}. ${left.length} left.` : ""}
      </p>
    </GameLayout>
  );
};

export default WordHunt;
