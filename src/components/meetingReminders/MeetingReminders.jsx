import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import ReminderToast, { ToastButton, ToastRow } from "components/reminders/ReminderToast";
import { fetchMeetingsForReminders } from "services/meeting.service";
import { fetchServerPopups, removeServerPopup } from "services/popupNotifications.service";
import { parseEspoUtc } from "utils/espoDate";
import { normaliseReminders } from "./reminderOptions";
import { playChimeOnce } from "utils/softChime";
import { askNotifyPermission, notifyInBackground } from "utils/osNotify";

/**
 * Meeting (and call) reminder pop-ups, app-wide: a card with the meeting, a
 * notification pop sound, and a "Got it" button.
 *
 * Two sources, never both at once (so nothing pops twice):
 *
 *   SERVER  EspoCRM's own reminder list, polled every 30 s. The server
 *           decides when a reminder is due; "Got it" dismisses it on the
 *           server (removePopupNotification), so EspoCRM's web app stops
 *           showing it too. Covers Calls as well as Meetings.
 *   CLIENT  Used only if that list is not reachable through the gateway:
 *           every 2 minutes it reads the user's Planned meetings for the
 *           next two days and sets a timer for each Popup reminder. After an
 *           outage the server list is tried again and takes over.
 *
 * - Stays until it is answered: a missed meeting costs more than a card on
 *   the screen. "Got it" (or the ✕) is remembered (localStorage) and closes
 *   the same card in every open tab.
 * - A reminder missed while the app was closed still shows if it is less
 *   than 15 minutes late and the meeting has not ended.
 * - While the CRM is in a background tab a Windows / macOS notification comes
 *   with it, if the user allowed those.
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

  // Asked here for the whole app: this component runs for everyone signed in.
  useEffect(() => (userId ? askNotifyPermission() : undefined), [userId]);

  // "in 10 min" has to keep counting while a card is held open.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active.length) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [active.length]);

  const openRef = useRef(null);
  const show = useCallback((item) => {
    if (readDone()[item.key] || shown.current.has(item.key)) return;
    shown.current.add(item.key);
    playChimeOnce(item.key);
    const label = item.entityType === "Call" ? "Call" : "Meeting";
    notifyInBackground({
      title: item.start ? headline(item.start, Date.now(), label) : `${label} reminder`,
      body: [item.name, timeOf(item.start), item.parentName && `with ${item.parentName}`]
        .filter(Boolean)
        .join(" • "),
      tag: item.key,
      onClick: () => openRef.current?.(item),
    });
    setActive((list) => [...list, item]);
  }, []);

  // SERVER: show whatever EspoCRM says is due now.
  useEffect(() => {
    if (mode !== "server") return;
    const seen = readDone();
    for (const r of server.data?.items || []) {
      // Already shown by the app itself while the server was down.
      const own = `${r.entityId}|`;
      const justSeen =
        [...shown.current].some((k) => k.startsWith(own)) ||
        Object.keys(seen).some((k) => k.startsWith(own) && Date.now() - seen[k] < GRACE_MS);
      if (justSeen) continue;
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

  openRef.current = open;

  const many = active.length > 1;
  const labelOf = (item) => (item.entityType === "Call" ? "Call" : "Meeting");
  const whenOf = (item) => (item.start ? headline(item.start, now, labelOf(item)) : "Reminder");
  const detail = (item) =>
    [
      // In a list there is only room for the start.
      `${timeOf(item.start)}${item.end && !many ? ` \u2013 ${timeOf(item.end)}` : ""}`,
      item.parentName && `with ${item.parentName}`,
    ]
      .filter(Boolean)
      .join(" \u2022 ");
  const [first] = active;

  return (
    <div aria-live="assertive">
      <AnimatePresence>
        {first && (
          <ReminderToast
            kind="meeting"
            icon="CalendarClock"
            title={many ? `${active.length} reminders` : whenOf(first)}
            summary={active.map((x) => x.name || labelOf(x)).join(", ")}
            startOpen={!many}
            resetKey={active.map((x) => x.key).join("|")}
            onClose={() => active.forEach(done)}
            autoClose={false}
            actions={
              many ? null : (
                <>
                  <ToastButton onClick={() => done(first)}>Got it</ToastButton>
                  <ToastButton onClick={() => open(first)}>Open</ToastButton>
                  {first.joinUrl && (
                    <ToastButton as="a" href={first.joinUrl} target="_blank" rel="noopener noreferrer">
                      Join
                    </ToastButton>
                  )}
                </>
              )
            }
          >
            {active.map((item) => (
              <ToastRow
                key={item.key}
                title={item.name || labelOf(item)}
                detail={detail(item)}
                chip={
                  many && item.start
                    ? { text: whenOf(item).replace(/^(Meeting|Call) /, ""), tone: "green" }
                    : null
                }
                onOpen={() => open(item)}
              >
                {many && <ToastButton onClick={() => done(item)}>Got it</ToastButton>}
              </ToastRow>
            ))}
          </ReminderToast>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MeetingReminders;
