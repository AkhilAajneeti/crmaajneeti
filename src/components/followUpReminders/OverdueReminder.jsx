import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import ReminderToast, { ToastButton, ToastRow } from "components/reminders/ReminderToast";
import { fetchOverdueFollowUps } from "services/followUpReminders.service";
import { canReadField, isAdminUser } from "utils/permissions";
import { isClosedLeadStatus } from "utils/leadStatus";
import { localDay, parseEspoUtc } from "utils/espoDate";
import { onLeadSaved } from "utils/leadEvents";
import { notifyInBackground } from "utils/osNotify";
import { playChimeOnce } from "utils/softChime";

/**
 * "12 overdue follow-ups": the signed-in rep's leads whose next contact was
 * before today and is still open. One card for all of them, not one per lead
 * — a rep can have hundreds. Closed or used, it stays away until tomorrow; if
 * it only ran out of time, it shows again the next time the CRM is opened.
 * Never for admins.
 *
 * Today's follow-ups ring one by one at their time: see FollowUpReminders.
 */

const REFRESH_MS = 30 * 60 * 1000;

const answeredKey = (userId) => `overdue_answered:${userId}`;
const answeredToday = (userId) => {
  try {
    return (
      localStorage.getItem(answeredKey(userId)) === localDay() ||
      // Timed out: not again in this tab today.
      sessionStorage.getItem(answeredKey(userId)) === localDay()
    );
  } catch {
    return false;
  }
};

const daysLate = (due) => {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = Math.round((day(new Date()) - day(due)) / 86400000);
  return { text: n === 1 ? "1 day late" : `${n} days late`, tone: n < 3 ? "amber" : "rose" };
};

const getUserId = () => {
  try {
    return JSON.parse(localStorage.getItem("login_object") || "null")?.id || null;
  } catch {
    return null;
  }
};

const OverdueReminder = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Re-render on navigation, so it starts right after login.
  const { pathname } = useLocation();
  const signedIn = Boolean(localStorage.getItem("auth_token")) && pathname !== "/login";
  const userId = signedIn && !isAdminUser() ? getUserId() : null;
  const [, setAnswered] = useState(0); // bumped when the card is answered
  const rang = useRef("");

  const { data } = useQuery({
    queryKey: ["overdue-followups", userId],
    queryFn: () => fetchOverdueFollowUps(userId),
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
    // Also what brings the card up the next morning in a tab left open.
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: true,
    retry: 1,
  });

  useEffect(() => {
    if (!userId) return undefined;
    const offSaved = onLeadSaved(() =>
      queryClient.invalidateQueries({ queryKey: ["overdue-followups"] }),
    );
    // Answered in another tab: close it here too.
    const onStorage = (e) => e.key === answeredKey(userId) && setAnswered((n) => n + 1);
    window.addEventListener("storage", onStorage);
    return () => {
      offSaved();
      window.removeEventListener("storage", onStorage);
    };
  }, [userId, queryClient]);

  const page = data?.list || [];
  const leads = page.filter((l) => !isClosedLeadStatus(l.status) && parseEspoUtc(l.cNextContact));
  const total = Math.max(0, (Number(data?.total) || 0) - (page.length - leads.length));
  const visible = Boolean(userId) && total > 0 && !answeredToday(userId);
  const title = `${total} overdue follow-up${total === 1 ? "" : "s"}`;

  const answer = (path) => {
    try {
      localStorage.setItem(answeredKey(userId), localDay());
    } catch {
      // storage blocked: the card comes back on the next visit
    }
    setAnswered((n) => n + 1);
    if (path) navigate(path);
  };

  const timeOut = () => {
    try {
      sessionStorage.setItem(answeredKey(userId), localDay());
    } catch {
      // storage blocked: the card comes back on the next visit
    }
    setAnswered((n) => n + 1);
  };

  // Once a day, when it comes up.
  useEffect(() => {
    const today = `overdue:${userId}:${localDay()}`;
    if (!visible || rang.current === today) return;
    rang.current = today;
    playChimeOnce(today);
    notifyInBackground({
      title,
      body: leads.slice(0, 3).map((l) => l.name).join(", "),
      tag: today,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, userId]);

  return (
    <AnimatePresence>
      {visible && (
        <ReminderToast
          kind="overdue"
          icon="AlarmClock"
          title={title}
          summary={leads.slice(0, 3).map((l) => l.name).join(", ")}
          startOpen={total === 1}
          resetKey={userId}
          onClose={() => answer()}
          onTimeout={timeOut}
          actions={
            <ToastButton wide onClick={() => answer("/pipeline")}>
              {total > 1 ? `See all ${total}` : "Open pipeline"}
            </ToastButton>
          }
        >
          {leads.map((l) => (
            <ToastRow
              key={l.id}
              title={l.name || "Lead"}
              detail={[l.status, l.cProject].filter(Boolean).join(" \u2022 ")}
              chip={daysLate(parseEspoUtc(l.cNextContact))}
              phone={canReadField("Lead", "phoneNumber") ? l.phoneNumber : null}
              onOpen={() => answer(`/Lead/view/${l.id}`)}
            />
          ))}
        </ReminderToast>
      )}
    </AnimatePresence>
  );
};

export default OverdueReminder;
