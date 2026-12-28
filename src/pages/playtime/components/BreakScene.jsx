import React, { useEffect, useRef, useState } from "react";

/**
 * Backdrop of the Playtime page: office supplies on their own break, out on a
 * hill. Their eyes follow the pointer, and a click makes one jump and say
 * something. In dark mode it is night and the moon is asleep.
 *
 * Kept cheap: only whole elements are animated (the browser moves those on the
 * GPU; animating shapes *inside* an SVG would repaint it every frame), and
 * blinking is a short timer. Behind a game (`calm`) just the clouds and the
 * eyes keep moving. With reduced motion nothing moves by itself.
 */

const STYLE = `
.bs { --sky1:#b9e6f2; --sky2:#def4f3; --sky3:#fff3d0; --hill1:#a9dc86; --hill2:#74c069; --hill3:#58a955; --cloud:#ffffff; --night:0; --day:1; }
[data-mode="dark"] .bs { --sky1:#10163a; --sky2:#2a2a5c; --sky3:#4b3a6b; --hill1:#2f5a55; --hill2:#23483f; --hill3:#1a3830; --cloud:#59598c; --night:1; --day:0; }
.bs-sky { background: linear-gradient(var(--sky1), var(--sky2) 55%, var(--sky3)); }
.bs-day { opacity: var(--day); } .bs-night { opacity: var(--night); }
.bs-pupil { transform: translate(var(--px, 0px), var(--py, 0px)); transition: transform 90ms linear; }
.bs-blink { transform-box: fill-box; transform-origin: center; }
.bs-shut .bs-blink { transform: scaleY(.08); }
@media (prefers-reduced-motion: no-preference) {
  .bs-rays { animation: bs-spin 70s linear infinite; }
  .bs-cloud { animation: bs-drift var(--t) linear var(--d) infinite; }
  [data-mode="dark"] .bs-star { animation: bs-twinkle 3s ease-in-out var(--d) infinite; }
  .bs-lively .bs-idle { transform-origin: 50% 100%; animation: bs-groove var(--t) ease-in-out var(--d) infinite; }
  .bs-lively .bs-plane { animation: bs-fly 24s linear 2s infinite both; }
  .bs-lively .bs-plane > * { animation: bs-loop 24s ease-in-out 2s infinite both; }
  .bs-jump { transform-origin: 50% 100%; animation: bs-jump 700ms cubic-bezier(.3,.7,.4,1); }
  .bs-say { transform-origin: 50% 100%; animation: bs-say 220ms cubic-bezier(.22,1,.36,1); }
}
@keyframes bs-spin { to { transform: rotate(360deg); } }
@keyframes bs-drift { from { transform: translateX(-240px); } to { transform: translateX(105vw); } }
@keyframes bs-twinkle { 50% { opacity: .25; } }
@keyframes bs-groove { 0%, 100% { transform: rotate(-3.500deg) scaleY(1); } 25% { transform: scaleY(.955); } 50% { transform: rotate(3.500deg) scaleY(1); } 75% { transform: scaleY(.955); } }
@keyframes bs-fly { from { transform: translateX(-90px); } 62%, to { transform: translateX(105vw); } }
@keyframes bs-loop { 0% { transform: translateY(30px) rotate(-8deg); } 16% { transform: translateY(-14px) rotate(6deg); } 26% { transform: translateY(24px) rotate(-10deg); } 30% { transform: translateY(-22px) rotate(-100deg); } 34% { transform: translateY(-44px) rotate(-190deg); } 38% { transform: translateY(-14px) rotate(-280deg); } 42% { transform: translateY(20px) rotate(-364deg); } 52% { transform: translateY(-10px) rotate(-352deg); } 62%, 100% { transform: translateY(26px) rotate(-368deg); } }
@keyframes bs-jump { 0% { transform: scale(1.12, .8); } 35% { transform: translateY(-46px) scale(.94, 1.08) rotate(-6deg); } 70% { transform: scale(1.1, .86); } 100% { transform: none; } }
@keyframes bs-say { from { scale: .5; opacity: 0; } }
`;

const INK = "#3b2230";

const Eye = ({ x, y, r = 8 }) => (
  <g className="bs-blink">
    <circle cx={x} cy={y} r={r} fill="#fff" stroke={INK} strokeWidth="2.5" />
    <circle className="bs-pupil" cx={x} cy={y} r={r * 0.5} fill={INK} />
  </g>
);

const Limbs = ({ d }) => (
  <path d={d} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
);

const outline = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round", strokeLinecap: "round" };

// Each stands with its feet at y = 128 in a 110 × 130 box.
const Chai = () => (
  <>
    <Limbs d="M42 104v22h-7M68 104v22h7M27 70L13 58M83 70l14-14" />
    <g fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round">
      <path d="M44 22c-6-7 6-10 0-18M64 22c-6-7 6-10 0-18" />
    </g>
    <path d="M24 32h62l-9 68q-1 6-7 6H40q-6 0-7-6z" fill="#fff3dc" {...outline} />
    <path d="M28 45h54l-7 52q-.5 4-5 4H40q-4.5 0-5-4z" fill="#d5823f" />
    <path d="M28 45h54l-1 8H29z" fill="#eba968" />
    <Eye x={44} y={66} />
    <Eye x={66} y={66} />
    <path d="M46 82q9 9 18 0" fill="none" {...outline} />
  </>
);

const Stapler = () => (
  <>
    <Limbs d="M36 112v14h-7M76 112v14h7" />
    <path d="M8 112q0-9 9-9h80q6 0 6 6v5H8z" fill="#8e1f38" {...outline} />
    <path d="M14 99h72v5H14z" fill="#c9ccd6" {...outline} />
    <path d="M10 92q-2-13 12-19l54-21q24-6 26 18v32H88V92z" fill="#e8425f" {...outline} />
    <path d="M26 79l50-19q12-3 17 3" fill="none" stroke="#ff93a6" strokeWidth="4" strokeLinecap="round" />
    <Eye x={48} y={58} r={10} />
    <Eye x={72} y={50} r={10} />
    <path d="M20 103l4 5 4-5 4 5 4-5 4 5 4-5" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
  </>
);

const Note = () => (
  <>
    <Limbs d="M42 106v20h-7M66 106v20h7M18 76L6 92M92 76l12-16" />
    <path d="M18 34h74v52L74 108H18z" fill="#ffd94f" {...outline} />
    <path d="M92 86H78q-4 0-4 4v18z" fill="#e8b52a" {...outline} />
    <path d="M36 28h38v13H36z" fill="#ff9fb8" opacity=".9" />
    <Eye x={42} y={60} />
    <Eye x={66} y={60} />
    <path d="M44 78h20" fill="none" {...outline} />
    <path d="M30 94h30" stroke="#b98a14" strokeWidth="3" strokeLinecap="round" />
  </>
);

const Laptop = () => (
  <>
    <Limbs d="M38 112v14h-7M72 112v14h7M16 72L4 60M94 72l12-12" />
    <rect x="15" y="34" width="80" height="62" rx="7" fill="#5a6685" {...outline} />
    <rect x="22" y="41" width="66" height="48" rx="3" fill="#a5ecff" />
    <path d="M6 98h98l-5 12q-1 3-4 3H15q-3 0-4-3z" fill="#c4cbdc" {...outline} />
    <Eye x={43} y={60} />
    <Eye x={67} y={60} />
    <ellipse cx="55" cy="79" rx="7" ry="5" fill="#b4304c" stroke={INK} strokeWidth="2.5" />
  </>
);

const Pencil = () => (
  <>
    <Limbs d="M48 108v18h-7M62 108v18h7M36 78L20 88M74 78l14-20" />
    <path d="M55 2L41 30h28z" fill="#a26bf0" {...outline} />
    <path d="M51 11l7 3M46 21l15 4" stroke="#ffe05c" strokeWidth="3" strokeLinecap="round" />
    <circle cx="55" cy="4" r="4.5" fill="#ffe05c" stroke={INK} strokeWidth="2" />
    <path d="M36 38q0-8 8-8h22q8 0 8 8v6H36z" fill="#ff9fb8" {...outline} />
    <path d="M36 44h38v44H36z" fill="#ffb63c" {...outline} />
    <path d="M36 88h38L58 112q-3 4-6 0z" fill="#f8dcb2" {...outline} />
    <path d="M50 109l5 6 5-6-2-4h-6z" fill={INK} />
    <Eye x={46} y={60} r={7} />
    <Eye x={64} y={60} r={7} />
    <path d="M47 74q8 10 16 0z" fill="#8e1f38" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
  </>
);

const Cactus = () => (
  <>
    <path d="M33 70H24q-9 0-9-10V50q0-6 6-6t6 6v7h6M77 62h6v-9q0-6 6-6t6 6v11q0 10-9 10h-9" fill="#4fb774" {...outline} />
    <path d="M33 98V44q0-22 22-22t22 22v54z" fill="#5fcb85" {...outline} />
    <path d="M42 36v52M68 36v52" stroke="#3b9a60" strokeWidth="2.5" strokeDasharray="3 8" strokeLinecap="round" />
    <path d="M29 50q-1-34 26-34t26 34" fill="none" stroke={INK} strokeWidth="4" />
    <rect x="24" y="46" width="11" height="19" rx="5" fill="#ff6f91" {...outline} />
    <rect x="75" y="46" width="11" height="19" rx="5" fill="#ff6f91" {...outline} />
    <Eye x={46} y={58} />
    <Eye x={64} y={58} />
    <path d="M48 75q7 6 14 0" fill="none" {...outline} />
    <path d="M27 96h56l-6 27q-1 4-5 4H38q-4 0-5-4z" fill="#d9683c" {...outline} />
    <path d="M24 93h62v10H24z" fill="#ee8152" {...outline} />
  </>
);

const CREW = [
  { id: "chai", name: "Chai", Art: Chai, lines: ["Ek aur cutting?", "Garam hoon, sambhal ke!", "Chai pe charcha?"] },
  { id: "stapler", name: "Stapler", Art: Stapler, wide: true, lines: ["Khat-khat. Break over? No!", "Pin khatam, mood on", "Mujhe wapas rakhna, please"] },
  { id: "note", name: "Sticky note", Art: Note, wide: true, lines: ["To do: kuch nahi", "Reminder: smile!", "Main yahin chipka hoon"] },
  { id: "laptop", name: "Laptop", Art: Laptop, lines: ["47 tabs khule hain... help", "99% updating since Monday", "Thoda sleep mode?"] },
  { id: "pencil", name: "Pencil", Art: Pencil, lines: ["Point ki baat: relax!", "Party kahan hai?", "Chhil gaya, par khush hoon"] },
  { id: "cactus", name: "Cactus", Art: Cactus, lines: ["Hug? Soch lo", "Aapki call important hai", "Paani pilaya kya?"] },
];

const Cloud = ({ top, size, time, delay, still }) => (
  <svg
    viewBox="0 0 160 80"
    className="bs-cloud absolute left-0"
    // `still` is where it rests when motion is reduced.
    style={{ top, width: size, "--t": `${time}s`, "--d": `${delay}s`, marginLeft: 0, transform: `translateX(${still})` }}
  >
    <path
      d="M34 70q-24 0-24-19 0-17 19-19 5-24 31-24 20 0 28 17 7-6 17-6 19 0 21 18 22 1 22 17 0 16-22 16z"
      fill="var(--cloud)"
    />
    <g fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity=".7">
      <path d="M57 45q5 4 10 0M87 45q5 4 10 0M73 55q4 3 8 0" />
    </g>
    <g fill="#ff9fb8" opacity=".55">
      <ellipse cx="54" cy="54" rx="6" ry="3.5" />
      <ellipse cx="100" cy="54" rx="6" ry="3.5" />
    </g>
  </svg>
);

const STARS = Array.from({ length: 34 }, (_, i) => ({
  left: `${(i * 37.7) % 100}%`,
  top: `${(i * 23.3) % 62}%`,
  size: 2 + (i % 3),
  delay: -(i % 7) * 0.45,
}));

const BreakScene = ({ calm = false }) => {
  const crewRef = useRef(null);
  const [talk, setTalk] = useState(null); // { id, line, n }

  // Eyes follow the pointer, at most once per frame.
  useEffect(() => {
    let raf = 0;
    let at = null;
    const look = () => {
      raf = 0;
      for (const el of crewRef.current?.children || []) {
        const box = el.getBoundingClientRect();
        const dx = at.x - (box.left + box.width / 2);
        const dy = at.y - (box.top + box.height / 2);
        const far = Math.hypot(dx, dy) || 1;
        const reach = Math.min(3.6, far / 14);
        el.style.setProperty("--px", `${((dx / far) * reach).toFixed(2)}px`);
        el.style.setProperty("--py", `${((dy / far) * reach).toFixed(2)}px`);
      }
    };
    const onMove = (e) => {
      at = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(look);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Now and then somebody blinks.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    let open = 0;
    const id = setInterval(() => {
      const all = crewRef.current?.children;
      if (document.hidden || !all?.length) return;
      const one = all[Math.floor(Math.random() * all.length)];
      one.classList.add("bs-shut");
      open = setTimeout(() => one.classList.remove("bs-shut"), 130);
    }, 1100);
    return () => {
      clearInterval(id);
      clearTimeout(open);
    };
  }, []);

  useEffect(() => {
    if (!talk) return undefined;
    const id = setTimeout(() => setTalk(null), 2600);
    return () => clearTimeout(id);
  }, [talk]);

  const poke = (member) =>
    setTalk((prev) => {
      const n = (prev?.n || 0) + 1;
      const others = member.lines.filter((l) => l !== prev?.line);
      return { id: member.id, n, line: others[Math.floor(Math.random() * others.length)] };
    });

  return (
    <div className={`bs fixed inset-0 z-0 overflow-hidden lg:left-[var(--sidebar-w)] ${calm ? "" : "bs-lively"}`}>
      <style>{STYLE}</style>
      <div className="bs-sky absolute inset-0" aria-hidden="true">
        <div className="bs-night absolute inset-0">
          {STARS.map((s) => (
            <span
              key={`${s.left}${s.top}`}
              className="bs-star absolute rounded-full bg-white"
              style={{ left: s.left, top: s.top, width: s.size, height: s.size, "--d": `${s.delay}s` }}
            />
          ))}
        </div>

        <Cloud top="13%" size={150} time={95} delay={-60} still="58vw" />
        <Cloud top="38%" size={105} time={70} delay={-14} still="8vw" />
        <Cloud top="58%" size={130} time={120} delay={-88} still="40vw" />

        {/* Sun in sunglasses by day, moon in a nightcap by night */}
        <div className={`bs-day absolute right-[3%] top-[4.2rem] w-28 sm:w-40 ${calm ? "hidden lg:block" : ""}`}>
          <svg viewBox="0 0 200 200" className="bs-rays block w-full" fill="#ffd34d">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M91 44l9-34 9 34z" transform={`rotate(${i * 30} 100 100)`} />
            ))}
          </svg>
          <svg viewBox="0 0 200 200" className="absolute inset-0 w-full">
          <circle cx="100" cy="100" r="50" fill="#ffc629" stroke="#f0a416" strokeWidth="4" />
          <path d="M56 86h88M60 86h34v9q0 13-15 13T60 95zM106 86h34v9q0 13-19 13t-15-13z" fill={INK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M68 92l7 9M114 92l7 9" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
          <path d="M80 121q22 17 42-2" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <g fill="#ff8f5a" opacity=".6">
            <circle cx="68" cy="118" r="7" />
            <circle cx="132" cy="118" r="7" />
          </g>
          </svg>
        </div>
        <svg
          viewBox="0 0 200 200"
          className={`bs-night absolute right-[3%] top-[4.2rem] w-28 sm:w-40 ${calm ? "hidden lg:block" : ""}`}
        >
          <circle cx="100" cy="106" r="50" fill="#fbeec0" />
          <g fill="#e8d69a">
            <circle cx="126" cy="128" r="8" />
            <circle cx="72" cy="136" r="5" />
          </g>
          <path d="M54 88q8-48 58-46 26 2 48 34-14-6-22 2l4 14q-46-22-88-4z" fill="#e8425f" />
          <path d="M50 94q46-24 96-2" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" />
          <circle cx="162" cy="80" r="9" fill="#fff" />
          <path d="M72 108q8 6 16 0M108 108q8 6 16 0M92 126q7 6 14 0" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </svg>

        <div className="bs-plane absolute left-0 top-[24%]" style={{ transform: "translateX(-90px)" }}>
          <svg viewBox="0 0 70 50" width="58">
            <path d="M4 6l62 18L24 32z" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M24 32l42-8-34 14-4 10z" fill="#ff9fb8" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
        </div>

        <svg viewBox="0 0 1200 180" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-36 w-full">
          <path d="M0 90Q160 10 380 66T780 50t420 30v110H0z" fill="var(--hill1)" />
          <path d="M0 126Q260 50 560 104t640-16v100H0z" fill="var(--hill2)" />
          <path d="M0 160q320-46 640-14t560-10v50H0z" fill="var(--hill3)" />
        </svg>
      </div>

      <div
        ref={crewRef}
        className="absolute inset-x-0 bottom-3 mx-auto flex max-w-5xl items-end justify-around px-3 sm:bottom-5"
      >
        {CREW.map((member, i) => {
          const talking = talk?.id === member.id;
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => poke(member)}
              aria-label={`${member.name}, say something`}
              className={`relative w-[21%] max-w-[6.2rem] rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-white ${
                member.wide ? "hidden sm:block" : "block"
              }`}
              style={{ marginBottom: [10, 0, 16, 4, 12, 2][i] }}
            >
              {talking && (
                <span
                  key={talk.n}
                  role="status"
                  // The two at the ends open inwards, so a phone never cuts them off.
                  className={`bs-say absolute bottom-[calc(100%-0.6rem)] z-10 w-max max-w-[13rem] rounded-xl bg-white px-3 py-1.5 text-[13px] font-bold leading-snug text-[#3b2230] shadow-md after:absolute after:top-full after:border-[6px] after:border-transparent after:border-t-white sm:max-w-none ${
                    i === 0
                      ? "left-0 after:left-8"
                      : i === CREW.length - 1
                        ? "right-0 after:right-8"
                        : "left-1/2 -translate-x-1/2 after:left-1/2 after:-ml-1.5"
                  }`}
                >
                  {talk.line}
                </span>
              )}
              <span key={talking ? `jump-${talk.n}` : "still"} className={`block ${talking ? "bs-jump" : ""}`}>
                <svg
                  viewBox="0 0 110 130"
                  className="bs-idle block w-full overflow-visible"
                  aria-hidden="true"
                  style={{ "--t": `${2.2 + (i % 4) * 0.35}s`, "--d": `${-i * 0.6}s` }}
                >
                  <member.Art />
                </svg>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default BreakScene;
