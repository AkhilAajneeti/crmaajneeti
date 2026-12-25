import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Icon from "components/AppIcon";
import { fetchMeetingsForReminders } from "services/meeting.service";
import { fetchServerPopups, removeServerPopup } from "services/popupNotifications.service";
import { parseEspoUtc } from "utils/espoDate";
import { normaliseReminders } from "./reminderOptions";

/**
 * Meeting (and call) reminder pop-ups, app-wide: a card with the meeting, a
 * soft chime, and a "Got it" button.
 *
 * Two sources, never both at once (so nothing pops twice):
 *
 *   SERVER  EspoCRM's own reminder list, polled every 30 s. The server
 *           decides when a reminder is due; "Got it" dismisses it on the
 *           server (removePopupNotification), so EspoCRM's web app stops
 *           showing it too. Covers Calls as well as Meetings.
 *   CLIENT  Used only if that list is not reachable through the gateway:
 *           every 2 minutes it reads the user's Planned meetings for the
 *           next two days and sets a timer for each Popup reminder.
 *
 * - Shown once. "Got it" is remembered (localStorage) and closes the same
 *   card in every open tab.
 * - A reminder missed while the app was closed still shows if it is less
 *   than 15 minutes late and the meeting has not ended.
 * - Works while the CRM is open in a tab; EspoCRM's own reminders (email,
 *   its web app) are unaffected.
 */
const POLL_MS = 2 * 60 * 1000;
const SERVER_POLL_MS = 30 * 1000;
const GRACE_MS = 15 * 60 * 1000;
const MAX_TIMER_MS = 2 * 86400000;
const DONE_KEY = "meeting_reminders_done_v1";

// --- remembered "Got it"s ----------------------------------------------------
const readDone = () => {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || "{}");
  } catch {
    return {};
  }
};
const markDone = (key) => {
  const done = readDone();
  done[key] = Date.now();
  // Forget entries older than 3 days so the list never grows.
  const cutoff = Date.now() - 3 * 86400000;
  Object.keys(done).forEach((k) => done[k] < cutoff && delete done[k]);
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    // storage blocked: closes for this tab only
  }
};

// --- soft chime ----------------------------------------------------------------
let audioCtx = null;
const getAudio = () => {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
};
// Browsers only allow sound after the user has interacted with the page, so
// the audio context is woken on the first click/key press.
if (typeof window !== "undefined") {
  const unlock = () => {
    const ctx = getAudio();
    ctx?.resume?.();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}
const playChime = () => {
  try {
    const ctx = getAudio();
    if (!ctx) return;
    ctx.resume?.();
    const t0 = ctx.currentTime + 0.02;
    // Two gentle bell-like notes (E5 → A5), quiet, with a slow fade.
    [
      [659.25, 0],
      [880, 0.22],
    ].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t0 + delay);
      gain.gain.linearRampToValueAtTime(0.12, t0 + delay + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 1.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 1.2);
    });
  } catch {
    // sound is a nicety; never let it break the reminder
  }
};

// --- formatting -------------------------------------------------------------
const timeOf = (d) =>
  d ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

const headline = (start, now, label = "Meeting") => {
  const diff = start - now;
  if (diff > 30 * 1000) {
    const mins = Math.ceil(diff / 60000); // 50 s away reads "in 1 min", not "now"
    if (mins >= 60) {
      const hrs = Math.round(mins / 60);
      return `${label} in ${hrs} hr${hrs === 1 ? "" : "s"}`;
    }
    return `${label} in ${mins} min`;
  }
  if (diff > -60 * 1000) return `${label} starting now`;
  return `${label} started ${Math.floor(-diff / 60000)} min ago`;
};

const getUserId = () => {
  try {
    return JSON.parse(localStorage.getItem("login_object") || "{}")?.id || null;
  } catch {
    return null;
  }
};

// --- one card -------------------------------------------------------------------
const ReminderCard = ({ item, onDone, onOpen }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  return (
    <motion.div
      layout
      role="alertdialog"
      aria-label={`Reminder: ${item.name}`}
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className="pointer-events-auto w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
    >
      <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-rose-500 to-primary" />
      <div className="p-4">
        <div className="flex items-start gap-3">
          <motion.span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300"
            animate={{ rotate: [0, -14, 12, -8, 6, 0] }}
            transition={{ duration: 0.9, repeat: 2, repeatDelay: 1.4 }}
          >
            <Icon name="BellRing" size={20} />
          </motion.span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-300">
              {item.start ? headline(item.start, now, item.entityType === "Call" ? "Call" : "Meeting") : "Reminder"}
            </p>
            <p className="mt-0.5 truncate text-[15px] font-semibold text-foreground" title={item.name}>
              {item.name || "Meeting"}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <Icon name={item.entityType === "Call" ? "Phone" : "Clock"} size={13} />
              {timeOf(item.start)}
              {item.end ? ` – ${timeOf(item.end)}` : ""}
              {item.parentName ? ` · with ${item.parentName}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          {item.joinUrl && (
            <a
              href={item.joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Icon name="Video" size={14} />
              Join
            </a>
          )}
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Icon name="ExternalLink" size={14} />
            Open
          </button>
          <button
            type="button"
            onClick={() => onDone(item)}
            autoFocus
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:brightness-110"
          >
            Got it
          </button>
        </div>
      </div>
    </motion.div>
  );
};

// --- watcher ---------------------------------------------------------------------
const MeetingReminders = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [active, setActive] = useState([]);
  const timers = useRef(new Map());
  // Keys on screen, kept outside state so the chime plays exactly once.
  const shown = useRef(new Set());

  // Re-checked on every navigation, so it starts right after login and stops
  // on logout without a reload.
  const signedIn = Boolean(localStorage.getItem("auth_token")) && location.pathname !== "/login";
  const userId = signedIn ? getUserId() : null;

  const queryClient = useQueryClient();
  const server = useQuery({
    queryKey: ["server-popups", userId],
    queryFn: fetchServerPopups,
    enabled: Boolean(userId),
    refetchInterval: SERVER_POLL_MS,
    refetchIntervalInBackground: true,
    staleTime: 15 * 1000,
    retry: 1,
  });
  // "server" once EspoCRM's list answers; "client" if it is not reachable.
  const mode = server.data?.supported
    ? "server"
    : server.isSuccess || server.isError
      ? "client"
      : "pending";

  const { data: meetings } = useQuery({
    queryKey: ["meeting-reminders", userId],
    queryFn: () => fetchMeetingsForReminders(userId),
    enabled: Boolean(userId) && mode === "client",
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    staleTime: 60 * 1000,
    retry: 1,
  });

  const show = useCallback((item) => {
    if (readDone()[item.key] || shown.current.has(item.key)) return;
    shown.current.add(item.key);
    playChime();
    setActive((list) => [...list, item]);
  }, []);

  // SERVER: show whatever EspoCRM says is due now.
  useEffect(() => {
    if (mode !== "server") return;
    for (const r of server.data?.items || []) {
      show({
        key: `srv:${r.reminderId}`,
        reminderId: r.reminderId,
        entityType: r.entityType,
        id: r.entityId,
        name: r.name,
        start: parseEspoUtc(r.dateStart),
        end: parseEspoUtc(r.dateEnd),
        parentName: r.parentName,
        joinUrl: r.joinUrl,
      });
    }
  }, [mode, server.data, show]);

  // CLIENT: (re)schedule a timer for every upcoming Popup reminder.
  useEffect(() => {
    const map = timers.current;
    map.forEach((t) => clearTimeout(t));
    map.clear();
    if (!userId || mode !== "client" || !Array.isArray(meetings)) return undefined;

    const now = Date.now();
    const done = readDone();
    for (const m of meetings) {
      const start = parseEspoUtc(m.dateStart);
      if (!start) continue;
      const end = parseEspoUtc(m.dateEnd);
      for (const r of normaliseReminders(m.reminders)) {
        if (r.type !== "Popup") continue;
        const key = `${m.id}|${m.dateStart}|${r.seconds}`;
        if (done[key]) continue;
        const fireAt = start.getTime() - r.seconds * 1000;
        const item = {
          key,
          entityType: "Meeting",
          id: m.id,
          name: m.name,
          start,
          end,
          parentName: m.parentName,
          joinUrl: m.joinUrl,
        };
        if (fireAt <= now) {
          const stillRelevant = now - fireAt <= GRACE_MS && (!end || end.getTime() > now);
          if (stillRelevant) show(item);
        } else if (fireAt - now <= MAX_TIMER_MS) {
          map.set(key, setTimeout(() => show(item), fireAt - now));
        }
      }
    }
    return () => {
      map.forEach((t) => clearTimeout(t));
      map.clear();
    };
  }, [meetings, userId, mode, show]);

  // "Got it" in another tab closes the card here too.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== DONE_KEY) return;
      const done = readDone();
      Object.keys(done).forEach((k) => shown.current.delete(k));
      setActive((list) => list.filter((x) => !done[x.key]));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Signed out: nothing left on screen.
  useEffect(() => {
    if (!userId) {
      shown.current.clear();
      setActive([]);
    }
  }, [userId]);

  const done = (item) => {
    markDone(item.key);
    shown.current.delete(item.key);
    setActive((list) => list.filter((x) => x.key !== item.key));
    // Server reminder: dismiss it there too, so EspoCRM stops showing it.
    if (item.reminderId) {
      removeServerPopup(item.reminderId)
        .catch(() => {})
        .finally(() => queryClient.invalidateQueries({ queryKey: ["server-popups"] }));
    }
  };
  const open = (item) => {
    done(item);
    // Calls have no deep link to a single record in this app yet.
    navigate(item.entityType === "Call" ? "/call" : `/Meeting/view/${item.id}`);
  };

  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed bottom-4 right-3 z-[1000] flex flex-col items-end gap-3 sm:right-5"
    >
      <AnimatePresence>
        {active.map((item) => (
          <ReminderCard key={item.key} item={item} onDone={done} onOpen={open} />
        ))}
      </AnimatePresence>
    </div>
  );
};

export default MeetingReminders;
