import React, { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import Icon from "components/AppIcon";
import { getInitials } from "utils/followUpUrgency";

/**
 * The one card all reminder pop-ups use (follow-ups, overdue, meetings).
 *
 * Closes itself after 5 seconds, counted down in the footer and by the green
 * line. The count waits while the pointer is on the card and while the CRM is
 * in a background tab, so a card is never gone before it could be read; "Click
 * to stop" or opening the drop-down stops it for good. With `autoClose` off
 * (meetings) there is no countdown: it waits for an answer.
 *
 *   summary   one line shown while the drop-down is closed
 *   startOpen whether the drop-down begins open (one item: yes, several: no)
 *   resetKey  the items on the card, joined with "|": a new one restarts the count
 *   onClose   the ✕;  onTimeout  the 5 seconds ran out
 */
const CLOSE_MS = 5000;
const TICK_MS = 100;

const ReminderToast = ({
  kind,
  icon,
  title,
  summary,
  startOpen = true,
  autoClose = true,
  resetKey,
  actions,
  onClose,
  onTimeout,
  children,
}) => {
  const [open, setOpen] = useState(startOpen);
  const [stopped, setStopped] = useState(!autoClose);
  const [hovering, setHovering] = useState(false);
  const [left, setLeft] = useState(CLOSE_MS);
  const bodyId = useId();

  // Something was added: count again. Items leaving (one was opened or
  // answered) must not shut the drop-down the user is working in.
  const seen = useRef(null);
  useEffect(() => {
    const keys = String(resetKey).split("|");
    const added = keys.some((k) => !seen.current?.includes(k));
    seen.current = keys;
    if (!added) return;
    setLeft(CLOSE_MS);
    if (!stopped || !autoClose) setOpen(startOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  useEffect(() => {
    if (stopped || hovering) return undefined;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const passed = Math.min(now - last, 1000);
      last = now;
      // Background tabs: time does not count.
      if (!document.hidden) setLeft((ms) => Math.max(0, ms - passed));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [stopped, hovering]);

  useEffect(() => {
    if (left === 0 && !stopped) onTimeout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, stopped]);

  const seconds = Math.max(1, Math.ceil(left / 1000));

  return (
    <motion.section
      data-reminder={kind}
      aria-label={title}
      initial={{ opacity: 0, y: -16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      className="pointer-events-auto w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_12px_40px_-8px_rgba(15,40,30,0.28)]"
    >
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#2fb96b] text-[#23a05a] dark:text-[#4fd68a]">
          <Icon name={icon} size={15} strokeWidth={2.5} />
        </span>
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="truncate text-base font-bold leading-6 text-foreground">{title}</h2>
          {!open && summary && (
            <p className="truncate text-[13px] text-muted-foreground">{summary}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setStopped(true);
          }}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={open ? "Hide details" : "Show details"}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Icon
            name="ChevronDown"
            size={20}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-ml-2 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Icon name="X" size={20} />
        </button>
      </div>

      {/* 0fr → 1fr animates to the content's own height. */}
      <div
        id={bodyId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
          open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="max-h-[42vh] space-y-0.5 overflow-y-auto px-2">{children}</div>
          <div className="flex flex-wrap gap-2 px-4 pb-4 pt-2 empty:pb-1">{actions}</div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setStopped(true)}
        disabled={stopped}
        className="block w-full bg-black/[0.035] px-4 py-2 text-left text-[13px] text-muted-foreground dark:bg-white/[0.04]"
      >
        {stopped ? (
          autoClose ? "Stays open until you close it." : "Stays open until you answer it."
        ) : (
          <>
            This message will close in <b className="tabular-nums">{seconds}</b>{" "}
            {seconds === 1 ? "second" : "seconds"}.{" "}
            <span className="font-semibold text-foreground">Click to stop.</span>
          </>
        )}
      </button>
      {!stopped && (
        <div className="h-1.5 bg-black/[0.035] dark:bg-white/[0.04]" aria-hidden="true">
          <div
            className="h-full origin-left bg-[#2fb96b] transition-transform ease-linear"
            style={{ transform: `scaleX(${left / CLOSE_MS})`, transitionDuration: `${TICK_MS}ms` }}
          />
        </div>
      )}
    </motion.section>
  );
};

/** The outlined button of the design; `wide` is the green one under a list. */
export const ToastButton = ({ as: Tag = "button", wide = false, ...props }) => (
  <Tag
    {...(Tag === "button" ? { type: "button" } : {})}
    className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold transition-colors ${
      wide
        ? "w-full bg-[#2fb96b]/[0.13] text-[#177a42] hover:bg-[#2fb96b]/[0.22] dark:text-[#6fe0a0]"
        : "border border-border bg-card text-foreground shadow-sm hover:bg-muted"
    }`}
    {...props}
  />
);

const AVATARS = [
  "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
  "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
  "bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300",
];
// The same person always gets the same colour.
const avatarFor = (name) =>
  AVATARS[[...String(name)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATARS.length];

const CHIPS = {
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
  rose: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
};

/**
 * One lead or meeting. The row opens it.
 *   detail  the quiet second line;  chip { text, tone: green | amber | rose }
 *   phone   adds a call button;     children  anything else at the end
 */
export const ToastRow = ({ title, detail, chip, phone, onOpen, children }) => {
  const digits = String(phone ?? "").replace(/[^\d+]/g, "");
  return (
    <div className="flex items-center gap-1 rounded-xl pr-1.5 transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
      <button
        type="button"
        onClick={onOpen}
        title={`Open ${title}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pl-2 text-left"
      >
        <span
          aria-hidden="true"
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ${avatarFor(title)}`}
        >
          {getInitials(title)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-5 text-foreground">{title}</span>
          {detail && (
            <span className="block truncate text-xs leading-4 text-muted-foreground">{detail}</span>
          )}
        </span>
        {chip && (
          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIPS[chip.tone]}`}
          >
            {chip.text}
          </span>
        )}
      </button>
      {digits && (
        <a
          href={`tel:${digits}`}
          aria-label={`Call ${title}`}
          title={`Call ${phone}`}
          className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#2fb96b] text-white transition-transform hover:scale-105 active:scale-95"
        >
          <Icon name="Phone" size={14} strokeWidth={2.5} />
        </a>
      )}
      {children}
    </div>
  );
};

export default ReminderToast;
