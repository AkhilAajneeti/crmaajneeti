import React from "react";

/**
 * Cover art for the game cards, drawn inline: no image files to download.
 * Parts with `cover-*` classes move a little while the card is hovered or
 * focused (see the <style> in the page).
 */

const Cable = ({ d, on }) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    {on && <path d={d} stroke="#ffb52e" strokeWidth="22" opacity="0.16" />}
    <path d={d} stroke={on ? "#a8541a" : "#160b10"} strokeWidth="13" />
    <path d={d} stroke={on ? "#ffc556" : "#6b4e59"} strokeWidth="7" />
    {on && <path d={d} stroke="#fff3d1" strokeWidth="2" />}
  </g>
);

export const LightCover = () => (
  <svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
    <rect width="320" height="190" fill="#22131a" />
    {Array.from({ length: 15 }, (_, i) => (
      <rect
        key={i}
        x={3 + (i % 5) * 63}
        y={2 + Math.floor(i / 5) * 63}
        width="60"
        height="60"
        rx="9"
        fill="#33202a"
      />
    ))}
    <Cable d="M33 32H96V95" on={false} />
    <Cable d="M159 95V32H222" on />
    <Cable d="M159 95H222V158H285" on />
    <Cable d="M159 95V158H96" on />
    <g className="cover-turn" style={{ transformOrigin: "285px 63px" }}>
      <Cable d="M285 32V95" on={false} />
    </g>
    <Cable d="M33 158V95" on={false} />
    <circle cx="159" cy="95" r="21" fill="#ffc556" stroke="#a8541a" strokeWidth="3" />
    <path d="M162 80l-12 18h8l-3 12 13-18h-8z" fill="#6d1022" />
    <g stroke="#2b181e" strokeWidth="2" strokeLinejoin="round">
      <circle cx="222" cy="32" r="21" fill="#7a2a35" stroke="none" />
      <rect x="208" y="20" width="28" height="19" rx="3" fill="#fff4dc" />
      <rect x="212" y="24" width="20" height="11" rx="1" fill="#ffc556" stroke="none" />
      <path d="M222 39v5M216 45h12" stroke="#fff4dc" strokeWidth="3" />
      <circle cx="285" cy="158" r="21" fill="#7a2a35" stroke="none" />
      <path d="M276 160h18l6 11h-30z" fill="#ffc556" opacity="0.4" stroke="none" />
      <path d="M279 146h12l6 13h-24z" fill="#ffc556" />
      <path d="M285 159v11M278 171h14" stroke="#fff4dc" strokeWidth="3" />
      <circle cx="96" cy="158" r="21" fill="#7a2a35" stroke="none" />
      <path d="M85 152h20v9a7 7 0 0 1-7 7h-6a7 7 0 0 1-7-7z" fill="#fff4dc" />
      <path d="M105 154h3a4 4 0 0 1 0 8h-4M91 147c-2-3 2-4 0-7M98 147c-2-3 2-4 0-7" stroke="#fff4dc" fill="none" />
      <circle cx="33" cy="32" r="21" fill="#160b10" stroke="none" />
      <rect x="19" y="20" width="28" height="19" rx="3" fill="#8d7079" />
      <rect x="23" y="24" width="20" height="11" rx="1" fill="#4b343c" stroke="none" />
      <path d="M33 39v5M27 45h12" stroke="#8d7079" strokeWidth="3" />
    </g>
  </svg>
);

const PAGE = ["STEAMKORV", "PCLWNEUDI", "AHGTSYBEF", "OARIDFLAN", "LIMUPCOLH"];

export const WordCover = () => (
  <svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
    <rect width="320" height="190" fill="#1f6f66" />
    <g transform="rotate(-3 160 95)">
      <rect x="22" y="22" width="276" height="190" rx="6" fill="#174f49" />
      <rect x="18" y="16" width="276" height="190" rx="6" fill="#fffdf4" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M18 ${57 + i * 32}h276`} stroke="#cfe3ee" />
      ))}
      <g strokeWidth="25" strokeLinecap="round" style={{ mixBlendMode: "multiply" }}>
        <path d="M70 41H160" stroke="#ffe05c" />
        <path d="M70 73V169" stroke="#ffa3cd" />
        <path
          d="M250 73V169"
          stroke="#8fe9c2"
          pathLength="1"
          strokeDasharray="1"
          className="cover-mark"
        />
      </g>
      <g
        fontFamily="Inter, sans-serif"
        fontSize="19"
        fontWeight="700"
        textAnchor="middle"
        fill="#2c2430"
      >
        {PAGE.map((row, y) =>
          [...row].map((letter, x) => (
            <text key={`${x}-${y}`} x={40 + x * 30} y={48 + y * 32}>
              {letter}
            </text>
          )),
        )}
      </g>
    </g>
    {/* Highlighter pen */}
    <g className="cover-pen">
      <g transform="translate(262 92) rotate(28)">
        <path d="M-7 0h14l3 12h-20z" fill="#5fd3a2" />
        <path d="M-4-7l8-3v10h-8z" fill="#2fae7b" />
        <rect x="-11" y="12" width="22" height="74" rx="4" fill="#f4f7f6" />
        <rect x="-11" y="12" width="7" height="74" rx="3" fill="#d5dedb" />
        <rect x="-11" y="30" width="22" height="34" fill="#5fd3a2" />
        <rect x="-11" y="78" width="22" height="14" rx="4" fill="#2fae7b" />
      </g>
    </g>
  </svg>
);

const Storey = ({ x, y, w, wall, side, roof, name, dark = [] }) => {
  const windows = Math.floor((w - 6) / 15);
  const pad = (w - windows * 15 + 4) / 2;
  const plate = name.length * 6 + 14;
  // Windows that the name plate would cover are left out.
  const clear = (i) => {
    const left = pad + i * 15;
    return left + 11 < (w - plate) / 2 - 1 || left > (w + plate) / 2 + 1;
  };
  return (
    <g>
      <path d={`M${x + w} ${y}l11-6v27l-11 6z`} fill={side} />
      <path d={`M${x} ${y}l11-6h${w}l-11 6z`} fill={roof} />
      <rect x={x} y={y} width={w} height="27" fill={wall} />
      {Array.from({ length: windows }, (_, i) => i).filter(clear).map((i) => (
        <rect
          key={i}
          x={x + pad + i * 15}
          y={y + 7}
          width="11"
          height="13"
          fill={dark.includes(i) ? side : "#fff3cf"}
        />
      ))}
      <rect x={x + (w - plate) / 2} y={y + 6} width={plate} height="15" rx="3" fill="#fffaf0" />
      <text
        x={x + w / 2}
        y={y + 17}
        textAnchor="middle"
        fontSize="9.5"
        fontWeight="700"
        fill="#3a1a22"
        fontFamily="Inter, sans-serif"
      >
        {name}
      </text>
    </g>
  );
};

export const TowerCover = () => (
  <svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
    <defs>
      <linearGradient id="pt-tower-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#6cb8e8" />
        <stop offset="1" stopColor="#ffe9cf" />
      </linearGradient>
    </defs>
    <rect width="320" height="190" fill="url(#pt-tower-sky)" />
    <circle cx="262" cy="44" r="19" fill="#fff6d8" />
    <path
      d="M0 190v-62h24v-22h30v36h22v-54h32v66h26v-30h30v40h30v-58h28v32h30v-52h30v70h24v-34h14v68z"
      fill="#b9cfd8"
    />
    <g fill="#fff" opacity="0.85">
      <ellipse cx="56" cy="46" rx="30" ry="9" />
      <ellipse cx="48" cy="40" rx="15" ry="11" />
      <ellipse cx="68" cy="38" rx="13" ry="9" />
      <ellipse cx="286" cy="86" rx="24" ry="7" />
      <ellipse cx="280" cy="81" rx="12" ry="9" />
    </g>
    <Storey x={92} y={163} w={122} wall="#b8324f" side="#6b1d2e" roof="#dca0ae" name="Reception" dark={[0]} />
    <Storey x={92} y={136} w={122} wall="#e2873b" side="#834e22" roof="#efc09a" name="Sales" />
    <Storey x={98} y={109} w={116} wall="#2f9e8f" side="#1b5c53" roof="#93ccc4" name="Support" dark={[6]} />
    <Storey x={98} y={82} w={112} wall="#5a6acf" side="#343d78" roof="#abb3e6" name="IT" dark={[1]} />
    <g className="cover-swing">
      <path d="M176 0v20M120 40l56-20 48 20" fill="none" stroke="#32202e" strokeWidth="2" opacity="0.8" />
      <rect x="170" y="14" width="12" height="9" rx="2" fill="#ffb52e" />
      <Storey x={118} y={40} w={110} wall="#dba93a" side="#7f6222" roof="#ecd195" name="Marketing" />
    </g>
  </svg>
);
