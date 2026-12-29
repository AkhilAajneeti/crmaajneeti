import React, { useEffect, useRef, useState } from "react";
import { num } from "../utils/buildReport";

/**
 * Lead sources as glass bubbles. The liquid's height is the source's share of
 * all new leads; the count and the share are always written out too, because
 * two bubbles at 23% and 26% look the same.
 *
 * The movement is CSS transforms only (see .liquid-* in tailwind.css) and is
 * paused while off screen.
 */

// A colour belongs to the source, not to its rank, so a source keeps its
// colour when the period changes.
const COLORS = {
  facebook: "#3B6FD4",
  ivr: "#C2305A",
  "web site": "#D97706",
  call: "#0E8FA8",
  email: "#6D5BD0",
  campaign: "#B03A9B",
  partner: "#7A4FBF",
  "existing customer": "#2F7D53",
  "public relations": "#A98412",
};
const SPARE = ["#1F6F7A", "#8A6A2F", "#6B2D5C", "#4D7C2A"];
const NEUTRAL = "#7C8594"; // no source, or several folded together

const colorOf = (item) => {
  if (!item.value) return NEUTRAL;
  const name = String(item.value).trim().toLowerCase();
  if (COLORS[name]) return COLORS[name];
  const sum = [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
  return SPARE[sum % SPARE.length];
};

const isCalm = () =>
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Counts from the number last shown to the new one. */
const useCountUp = (target, run) => {
  const [shown, setShown] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    if (!run) return undefined;
    const from = last.current;
    if (isCalm() || from === target) {
      last.current = target;
      setShown(target);
      return undefined;
    }
    let frame;
    let start;
    const step = (now) => {
      start ??= now;
      const t = Math.min(1, (now - start) / 1100);
      last.current = Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      setShown(last.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, run]);
  return shown;
};

const Wave = ({ className }) => (
  <svg className={`liquid-wave ${className}`} viewBox="0 0 200 12" preserveAspectRatio="none">
    <path d="M0 6 Q25 0 50 6 T100 6 T150 6 T200 6 V12 H0 Z" fill="currentColor" />
  </svg>
);

const Gauge = ({ item, total, seen, onOpen }) => {
  const share = total ? (item.count / total) * 100 : 0;
  const shown = useCountUp(item.count, seen);
  const open = onOpen && item.canOpen !== false;
  const Tag = open ? "button" : "div";
  const percent = share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`;
  const label = `${item.label}: ${num(item.count)} leads, ${percent}`;

  return (
    <Tag
      {...(open
        ? { type: "button", onClick: () => onOpen(item), "aria-label": `${label}. Show these leads` }
        : { role: "img", "aria-label": label })}
      title={item.hint}
      className={`liquid-item flex w-full min-w-0 flex-col items-center rounded-xl p-1.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        open ? "is-open" : ""
      }`}
    >
      <span className="liquid-glass" style={{ color: colorOf(item) }}>
        {/* Below 5% the waves would sit under the rim and look empty. */}
        <span
          className="liquid-body"
          style={{ transform: `translateY(${seen ? 100 - Math.max(5, share) : 104}%)` }}
        >
          <Wave className="liquid-wave-back" />
          <Wave className="liquid-wave-front" />
          <span className="liquid-fill" />
          <i style={{ left: "24%", "--s": "5px", "--d": "4.2s", "--w": "0s" }} />
          <i style={{ left: "46%", "--s": "3px", "--d": "3.4s", "--w": "-1.6s" }} />
          <i style={{ left: "63%", "--s": "6px", "--d": "5.1s", "--w": "-2.7s" }} />
          <i style={{ left: "76%", "--s": "3px", "--d": "3.8s", "--w": "-.9s" }} />
        </span>
        <span className="liquid-shine" />
        <span className="liquid-number text-foreground">{num(shown)}</span>
      </span>
      <span className="mt-2 w-full truncate text-[13px] font-medium text-foreground">{item.label}</span>
      <span className="text-[12px] tabular-nums text-muted-foreground">{percent}</span>
    </Tag>
  );
};

const LiquidSources = ({ items, total, onOpen }) => {
  const ref = useRef(null);
  const [onScreen, setOnScreen] = useState(false);
  const [seen, setSeen] = useState(false); // filled once, on first sight

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setOnScreen(true);
      setSeen(true);
      return undefined;
    }
    const watch = new IntersectionObserver(([entry]) => {
      setOnScreen(entry.isIntersecting);
      if (entry.isIntersecting) setSeen(true);
    });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);

  return (
    <ul ref={ref} className={`flex h-full flex-wrap content-center justify-center gap-y-3 ${onScreen ? "" : "liquid-paused"}`}>
      {items.map((item) => (
        <li key={item.key} className="w-1/3">
          <Gauge item={item} total={total} seen={seen} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
};

export default LiquidSources;
