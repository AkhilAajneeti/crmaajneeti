import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "components/AppIcon";
import { fetchTodayFollowUps } from "services/followUpReminders.service";
import { isAdminUser } from "utils/permissions";
import { parseEspoUtc } from "utils/espoDate";
import { playChime } from "utils/softChime";
import { onLeadSaved } from "utils/leadEvents";
import { isClosedLeadStatus } from "utils/leadStatus";

/**
 * Follow-up reminders: a popup, on whatever page the rep is on, when one of
 * their leads' next-contact time arrives. Ported from the B2B CRM.
 *
 *  - Only for the lead's assignee, and never for admins.
 *  - Same leads as the dashboard's "Due today" follow-ups: next contact
 *    today (local day), any status except closed ones (Dead, Converted…).
 *  - One small request every 5 minutes for today's follow-ups; one timer to
 *    the nearest; a 30 s check and a tab-return check as a safety net for
 *    throttled background tabs.
 *  - Follow-ups already past today show on load as well.
 *  - Each follow-up time fires once, across reloads and tabs (localStorage).
 *    A lead rescheduled to later today fires again at its new time.
 *
 * A closed tab cannot fire — the known limit of a browser app.
 */

const SETTIMEOUT_MAX = 2 ** 31 - 1;
// The stack opens briefly when a reminder lands, so it is noticed.
const AUTO_EXPAND_MS = 3 * 1000;
// Then clears itself; paused while the pointer is over it, and while the CRM
// tab is in the background, so it is never gone before it could be seen.
const AUTO_DISMISS_MS = 10 * 1000;

const isToday = (date) => {
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
};

const formatTime = (date) =>
  date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });


const previewNames = (items) =>
  items.length <= 3
    ? items.map((r) => r.name).join(", ")
    : `${items.slice(0, 3).map((r) => r.name).join(", ")} +${items.length - 3} more`;

/* --- fired-set persistence (per local day, shared across tabs) --- */
const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const firedKey = () => `followup_fired_${localDay()}`;

const loadFired = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(firedKey())) || []);
  } catch {
    return new Set();
  }
};

const persistFired = (set) => {
  try {
    localStorage.setItem(firedKey(), JSON.stringify([...set]));
  } catch {
    /* storage full / disabled - dedup degrades to per-session */
  }
};

// Sound: the app-wide notification pop (utils/softChime).

const FollowUpReminders = () => {
  const navigate = useNavigate();
  // Re-render on navigation so the query starts right after login.
  const location = useLocation();
  const onLoginPage = location.pathname === "/login";
  const token = localStorage.getItem("auth_token");
  let me = null;
  try {
    me = JSON.parse(localStorage.getItem("login_object") || "null");
  } catch {
    me = null;
  }
  const userId = me?.id;
  // Admins get no follow-up reminders: no request, no timers, nothing shown.
  const admin = isAdminUser();
  const enabled = Boolean(token && userId && !onLoginPage && !admin);

  const timerRef = useRef(null);
  const firedRef = useRef(loadFired());
  const autoExpandTimerRef = useRef(null);
  const autoDismissTimerRef = useRef(null);
  const [hovering, setHovering] = useState(false);
  const [activeReminders, setActiveReminders] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [tabHidden, setTabHidden] = useState(() => document.hidden);
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ["today-followups", userId],
    queryFn: () => fetchTodayFollowUps(userId),
    enabled,
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000, // picks up reschedules and new follow-ups
    refetchOnWindowFocus: true,
    retry: 1,
  });

  // A saved lead may have moved its follow-up: read them again at once rather
  // than ring at the old time until the next 5-minute check.
  useEffect(() => {
    if (!enabled) return undefined;
    return onLeadSaved(() =>
      queryClient.invalidateQueries({ queryKey: ["today-followups"] }),
    );
  }, [enabled, queryClient]);

  useEffect(() => {
    const onChange = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // Today's follow-ups, as the dashboard's "Due today" panel counts them:
  // next contact today, status not closed. Soonest first.
  const reminders = useMemo(() => {
    if (!enabled) return [];
    return (data?.list || [])
      .map((lead) => {
        const time = parseEspoUtc(lead.cNextContact);
        return {
          id: lead.id,
          // One key per lead AND time, so a reschedule fires again.
          key: `${lead.id}|${lead.cNextContact}`,
          name: lead.name || "Lead",
          project: lead.cProject || "",
          time,
          lead,
        };
      })
      .filter((r) => r.time && isToday(r.time) && !isClosedLeadStatus(r.lead.status))
      .sort((a, b) => a.time - b.time);
  }, [data, enabled]);

  // Ask for OS-notification permission on the first interaction (sound
  // unlocks itself in utils/softChime).
  useEffect(() => {
    if (!enabled) return undefined;
    const onFirstGesture = () => {
      if ("Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
    };
    window.addEventListener("pointerdown", onFirstGesture);
    window.addEventListener("keydown", onFirstGesture);
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
    };
  }, [enabled]);

  // Keep dedup state in sync when another tab fires a reminder.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === firedKey()) firedRef.current = loadFired();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const markFired = (key) => {
    // A new day starts a new set.
    firedRef.current = loadFired();
    firedRef.current.add(key);
    persistFired(firedRef.current);
  };

  const openLead = (id) => navigate(`/Lead/view/${id}`);

  // One sound for the lot, one row for each lead.
  const addReminders = (items) => {
    playChime();
    const [first] = items;
    const many = items.length > 1;

    // OS notification while the CRM tab is in the background.
    if (
      "Notification" in window &&
      Notification.permission === "granted" &&
      document.hidden
    ) {
      try {
        const n = new Notification(
          many ? `${items.length} follow-ups due now` : "Follow-up reminder",
          {
            body: many
              ? previewNames(items)
              : `${first.name} • ${formatTime(first.time)}${first.project ? ` • ${first.project}` : ""}`,
            tag: first.key,
            requireInteraction: true,
          },
        );
        n.onclick = () => {
          window.focus();
          // Several: the list in the page is where to choose from.
          if (!many) openLead(first.id);
          n.close();
        };
      } catch {
        /* ignore */
      }
    }

    setActiveReminders((prev) => [
      ...prev,
      ...items.filter((r) => !prev.some((p) => p.key === r.key)),
    ]);

    setExpanded(true);
    if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
    autoExpandTimerRef.current = setTimeout(() => setExpanded(false), AUTO_EXPAND_MS);
  };

  const handleView = (reminder) => {
    openLead(reminder.id);
    setActiveReminders((prev) => prev.filter((r) => r.key !== reminder.key));
  };

  // Scheduler: one precise timer to the nearest follow-up, plus a 30 s check
  // and a tab-return check, because background tabs throttle timers.
  useEffect(() => {
    if (!enabled) return undefined;

    const fireDue = () => {
      // Another tab may have shown some of these a moment ago.
      firedRef.current = loadFired();
      const now = Date.now();
      const due = reminders.filter(
        (r) => r.time.getTime() <= now && !firedRef.current.has(r.key),
      );
      if (!due.length) return;
      due.forEach((r) => markFired(r.key));
      addReminders(due);
    };

    const scheduleNext = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const ts = Date.now();
      const next = reminders.find(
        (r) => r.time.getTime() > ts && !firedRef.current.has(r.key),
      );
      if (!next) return;
      const delay = Math.min(Math.max(next.time.getTime() - ts, 0), SETTIMEOUT_MAX);
      timerRef.current = setTimeout(() => {
        fireDue();
        scheduleNext();
      }, delay);
    };

    fireDue(); // anything already due on load / after a data change
    scheduleNext();

    const poll = setInterval(fireDue, 30 * 1000);
    const onVisible = () => {
      if (!document.hidden) {
        fireDue();
        scheduleNext();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders, enabled]);

  useEffect(() => {
    return () => {
      if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
    };
  }, []);

  // Self-dismiss. Must stay above the early return below (hook order).
  const reminderIds = activeReminders.map((r) => r.key).join("|");
  useEffect(() => {
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    if (!activeReminders.length || hovering || tabHidden) return undefined;

    autoDismissTimerRef.current = setTimeout(() => {
      setActiveReminders([]);
      setExpanded(false);
    }, AUTO_DISMISS_MS);

    return () => {
      if (autoDismissTimerRef.current) {
        clearTimeout(autoDismissTimerRef.current);
        autoDismissTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderIds, hovering, tabHidden]);

  if (!enabled || activeReminders.length === 0) return null;

  const total = activeReminders.length;

  const cancelAutoCollapse = () => {
    if (autoExpandTimerRef.current) {
      clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = null;
    }
  };

  const dismissAll = () => {
    cancelAutoCollapse();
    setActiveReminders([]);
    setExpanded(false);
  };

  return (
    <div
      // Placed by the stack in Routes.jsx (top right, under the header).
      className="relative w-[92vw] max-w-sm pointer-events-auto"
      onMouseEnter={() => {
        cancelAutoCollapse();
        setHovering(true);
      }}
      onMouseLeave={() => setHovering(false)}
      // Touch fires no mouseleave, so a tap only stops the auto-collapse.
      onPointerDown={cancelAutoCollapse}
    >
      {expanded ? (
        <div className="bg-card rounded-2xl shadow-[0_18px_50px_-12px_rgba(249,115,22,0.30)] border border-orange-200/80 overflow-hidden">
          <div className="flex items-center gap-2.5 px-4 py-2.5 bg-orange-50/90 border-b border-orange-100 dark:bg-orange-500/10 dark:border-orange-500/20">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-100 text-orange-500 dark:bg-orange-500/20 dark:text-orange-400">
              <Icon name="Phone" size={16} strokeWidth={2.5} />
            </span>
            <p className="flex-1 text-[15px] font-bold text-orange-900 dark:text-orange-300">
              {total} follow-up{total > 1 ? "s" : ""} pending
            </p>
            <button
              type="button"
              onClick={dismissAll}
              className="grid h-7 w-7 place-items-center rounded-full text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:text-red-300"
              aria-label="Dismiss all reminders"
              title="Dismiss all"
            >
              <Icon name="X" size={18} strokeWidth={2} />
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-border">
            {activeReminders.map((r) => (
              <div key={r.key} className="flex items-center gap-3 p-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-50 to-orange-100 text-orange-500 dark:from-orange-500/10 dark:to-orange-500/20 dark:text-orange-400">
                  <Icon name="Phone" size={19} strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  {/* The name opens the lead. */}
                  <button
                    type="button"
                    onClick={() => handleView(r)}
                    title={`Open ${r.name}`}
                    className="block max-w-full truncate rounded text-left text-base font-extrabold tracking-tight text-foreground underline-offset-2 transition-colors hover:text-orange-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-1"
                  >
                    {r.name}
                  </button>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {formatTime(r.time)}
                    {r.project ? ` \u2022 ${r.project}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="relative group/deck">
          <button
            type="button"
            onClick={() => {
              cancelAutoCollapse();
              setExpanded(true);
            }}
            className="relative w-full text-left group focus:outline-none"
            aria-label={`Expand ${total} pending follow-up reminders`}
          >
            {total > 2 && (
              <div className="absolute inset-x-3 top-3 -bottom-3 bg-orange-50 rounded-xl border border-orange-200 shadow dark:bg-orange-500/10" />
            )}
            {total > 1 && (
              <div className="absolute inset-x-1.5 top-1.5 -bottom-1.5 bg-card rounded-xl border border-orange-200 shadow" />
            )}

            <div className="relative flex items-center gap-3 rounded-2xl border border-orange-200/70 bg-card p-3.5 shadow-[0_12px_30px_-14px_rgba(249,115,22,0.38)] transition group-hover:shadow-[0_18px_44px_-14px_rgba(249,115,22,0.5)] group-active:scale-[0.99]">
              <div className="relative h-11 w-11 shrink-0">
                <div className="absolute inset-0 rounded-full bg-orange-100/60 dark:bg-orange-500/10" />
                <div className="absolute inset-[5px] rounded-full bg-orange-100 dark:bg-orange-500/20" />
                <div className="relative grid h-full w-full place-items-center">
                  <Icon
                    name="Phone"
                    size={18}
                    strokeWidth={2.5}
                    className="text-orange-500 dark:text-orange-400"
                  />
                </div>
                <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-orange-500 ring-2 ring-card" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold tracking-tight text-foreground">
                  {total === 1 ? "Follow-up reminder" : `${total} follow-ups pending`}
                </p>
                <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                  {previewNames(activeReminders)}
                </p>
              </div>

              {total > 1 && (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-500 text-sm font-bold text-white">
                  {total}
                </span>
              )}
              <Icon
                name="ChevronRight"
                size={18}
                strokeWidth={2.5}
                className="shrink-0 text-muted-foreground"
              />
            </div>
          </button>

          {/* Dismiss all — always visible. */}
          <button
            type="button"
            onClick={dismissAll}
            className="absolute -top-2 -right-2 z-10 grid h-7 w-7 place-items-center rounded-full border border-orange-200 bg-card text-gray-400 shadow-md transition-colors hover:text-red-600 dark:hover:text-red-300 hover:border-red-200 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
            aria-label={`Dismiss ${total} pending follow-up reminder${total > 1 ? "s" : ""}`}
            title="Dismiss all"
          >
            <span className="text-sm leading-none">✕</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default FollowUpReminders;
