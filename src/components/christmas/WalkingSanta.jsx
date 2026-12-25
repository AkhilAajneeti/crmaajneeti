import React, { useEffect } from "react";

/**
 * A small Santa walking along the snow at the bottom of the top header —
 * left to right, legs and arm swinging, sack on his back — then a pause and
 * round again. Drawn in SVG, animated with CSS only.
 *
 * Sits behind the header's buttons (same layer as the snow canvas), takes no
 * clicks, and is not rendered at all for anyone who asks for reduced motion.
 */
const STYLE_ID = "xmas-santa-keyframes";
const ensureStyles = () => {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = STYLE_ID;
  el.textContent = `
    @keyframes xmas-santa-walk {
      0%   { transform: translateX(-60px); }
      78%  { transform: translateX(calc(100vw + 20px)); }
      100% { transform: translateX(calc(100vw + 20px)); }
    }
    @keyframes xmas-santa-bob {
      0%, 100% { transform: translateY(0); }
      50%      { transform: translateY(-1.5px); }
    }
    @keyframes xmas-santa-leg {
      0%, 100% { transform: rotate(24deg); }
      50%      { transform: rotate(-24deg); }
    }
    @keyframes xmas-santa-arm {
      0%, 100% { transform: rotate(-28deg); }
      50%      { transform: rotate(22deg); }
    }
    .xmas-santa-limb { transform-box: fill-box; transform-origin: 50% 0%; }
  `;
  document.head.appendChild(el);
};

const STEP = "0.62s ease-in-out infinite";

const Santa = () => (
  <svg viewBox="0 0 44 50" width="38" height="43" aria-hidden="true" style={{ animation: `xmas-santa-bob ${STEP}`, overflow: "visible" }}>
    {/* back leg */}
    <g className="xmas-santa-limb" style={{ animation: `xmas-santa-leg ${STEP}`, animationDelay: "-0.31s" }}>
      <rect x="19" y="36" width="4.5" height="8" rx="1.5" fill="#7f1d1d" />
      <rect x="18.5" y="42.5" width="7" height="4" rx="2" fill="#1f2937" />
    </g>

    {/* sack */}
    <path d="M4 20 C 2 30, 6 38, 13 37 C 18 36, 17 25, 14 19 C 11 15, 6 15, 4 20 Z" fill="#a16207" />
    <path d="M11 16 C 12 14, 15 14, 16 16" stroke="#713f12" strokeWidth="1.6" fill="none" strokeLinecap="round" />

    {/* coat */}
    <path d="M14 24 C 14 18, 19 16, 23 16 C 28 16, 32 19, 32 25 L 33 37 C 28 39, 18 39, 13 37 Z" fill="#dc2626" />
    <path d="M13 35 C 18 37.5, 28 37.5, 33 35 L 33.5 38 C 28 40.5, 18 40.5, 12.5 38 Z" fill="#ffffff" />
    <rect x="13.6" y="28" width="19.2" height="3" fill="#111827" />
    <rect x="21" y="27.4" width="4.4" height="4.2" rx="0.8" fill="none" stroke="#facc15" strokeWidth="1.2" />

    {/* front leg */}
    <g className="xmas-santa-limb" style={{ animation: `xmas-santa-leg ${STEP}` }}>
      <rect x="23" y="36" width="4.5" height="8" rx="1.5" fill="#991b1b" />
      <rect x="23" y="42.5" width="7" height="4" rx="2" fill="#111827" />
    </g>

    {/* head: face, beard, hat */}
    <circle cx="27" cy="11" r="5" fill="#f8c9a5" />
    <path d="M22 11 C 22 19, 26 22, 29 21 C 32 20, 33 15, 32 11 C 30 13.5, 24 13.5, 22 11 Z" fill="#ffffff" />
    <circle cx="29.3" cy="10" r="0.9" fill="#1f2937" />
    <circle cx="31.4" cy="12.3" r="1.2" fill="#f87171" />
    <path d="M21.5 8 C 22 3, 27 1, 31 3 C 30 5, 26 6, 21.5 8 Z" fill="#dc2626" />
    <path d="M22 4.6 C 19 4, 16 6, 15.5 9" stroke="#dc2626" strokeWidth="3" fill="none" strokeLinecap="round" />
    <circle cx="15.3" cy="9.6" r="2.2" fill="#ffffff" />
    <rect x="21" y="6.5" width="11" height="3" rx="1.5" fill="#ffffff" />

    {/* swinging arm with mitten */}
    <g className="xmas-santa-limb" style={{ animation: `xmas-santa-arm ${STEP}` }}>
      <rect x="26" y="19" width="4.5" height="10" rx="2.2" fill="#b91c1c" />
      <circle cx="28.2" cy="29.5" r="2.4" fill="#166534" />
    </g>
  </svg>
);

const WalkingSanta = () => {
  useEffect(() => {
    ensureStyles();
  }, []);

  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return null;
  }

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 select-none overflow-hidden">
      <div
        className="absolute -bottom-px left-0"
        // One crossing takes ~32s, then a short rest off-screen before the
        // next. Starts part-way so he is in view soon after the page loads.
        style={{ animation: "xmas-santa-walk 42s linear infinite", animationDelay: "-6s" }}
      >
        <Santa />
      </div>
    </div>
  );
};

export default WalkingSanta;
