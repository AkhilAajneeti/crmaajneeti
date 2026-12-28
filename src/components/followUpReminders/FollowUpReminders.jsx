import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import ReminderToast, { ToastButton, ToastRow } from "components/reminders/ReminderToast";
import { fetchTodayFollowUps } from "services/followUpReminders.service";
import { canReadField, isAdminUser } from "utils/permissions";
import { localDay, parseEspoUtc } from "utils/espoDate";
import { playChime } from "utils/softChime";
import { onLeadSaved } from "utils/leadEvents";
import { notifyInBackground } from "utils/osNotify";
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
  const [activeReminders, setActiveReminders] = useState([]);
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

    notifyInBackground({
      title: many ? `${items.length} follow-ups due now` : "Follow-up reminder",
      body: many
        ? previewNames(items)
        : `${first.name} • ${formatTime(first.time)}${first.project ? ` • ${first.project}` : ""}`,
      tag: first.key,
      // Several: the list in the page is where to choose from.
      onClick: many ? undefined : () => openLead(first.id),
    });

    setActiveReminders((prev) => [
      ...prev,
      ...items.filter((r) => !prev.some((p) => p.key === r.key)),
    ]);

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

  const many = activeReminders.length > 1;
  const [first] = activeReminders;
  const clear = () => setActiveReminders([]);

  return (
    <AnimatePresence>
      {enabled && first && (
        <ReminderToast
          kind="followup"
          icon="Phone"
          title={many ? `${activeReminders.length} follow-ups due` : "Follow-up due"}
          summary={previewNames(activeReminders)}
          startOpen={!many}
          resetKey={activeReminders.map((r) => r.key).join("|")}
          onClose={clear}
          onTimeout={clear}
          actions={
            many ? null : (
              <ToastButton wide onClick={() => handleView(first)}>
                Open lead
              </ToastButton>
            )
          }
        >
          {activeReminders.map((r) => (
            <ToastRow
              key={r.key}
              title={r.name}
              detail={[r.lead.status, r.project].filter(Boolean).join(" \u2022 ")}
              chip={{ text: formatTime(r.time), tone: "green" }}
              phone={canReadField("Lead", "phoneNumber") ? r.lead.phoneNumber : null}
              onOpen={() => handleView(r)}
            />
          ))}
        </ReminderToast>
      )}
    </AnimatePresence>
  );
};

export default FollowUpReminders;
