import React from "react";
import Icon from "components/AppIcon";

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

// "Today, 3:00 PM" / "Tomorrow, 11:30 AM" / "Dec 28, 11:30 AM"
export const meetingWhen = (start) => {
  if (!start) return "";
  const time = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (sameDay(start, today)) return `Today, ${time}`;
  if (sameDay(start, tomorrow)) return `Tomorrow, ${time}`;
  const date = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${date}, ${time}`;
};

/**
 * "Meeting scheduled · Tomorrow, 11:30 AM · Asha   [View]" for a lead's next
 * planned meeting. Renders nothing when there is none.
 *   meetings  – from useUpcomingMeetings (soonest first)
 *   onOpen(id) – opens that meeting; omit to hide the button
 */
const UpcomingMeetingChip = ({ meetings, onOpen, className = "" }) => {
  if (!meetings?.length) return null;
  const next = meetings[0];
  const more = meetings.length - 1;
  const live = next._start && next._start.getTime() <= Date.now();

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200 ${className}`}
    >
      <Icon name="CalendarCheck" size={16} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold leading-tight">
          {live ? "Meeting in progress" : "Meeting scheduled"}
          {more > 0 && (
            <span className="ml-1.5 font-medium opacity-75">+{more} more</span>
          )}
        </p>
        <p className="truncate text-[11.5px] opacity-80">
          {[meetingWhen(next._start), next.assignedUserName].filter(Boolean).join(" · ")}
        </p>
      </div>
      {onOpen && (
        <button
          type="button"
          onClick={() => onOpen(next.id)}
          className="shrink-0 rounded-lg border border-violet-300 bg-white/70 px-2.5 py-1 text-[11.5px] font-semibold hover:bg-white dark:border-violet-500/40 dark:bg-transparent dark:hover:bg-violet-500/20"
        >
          View
        </button>
      )}
    </div>
  );
};

export default UpcomingMeetingChip;
