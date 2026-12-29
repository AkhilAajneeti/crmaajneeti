/**
 * The report's period, worked out from the filter bar's date choice.
 *
 * One period drives everything on the page: the numbers, the charts and the
 * leads table. Days are the user's own calendar days; `range` is the same
 * period as the UTC strings EspoCRM stores.
 *
 * `prev` is what the numbers are compared with. A period still in progress is
 * compared with the same stretch of the one before — today at 11 AM against
 * yesterday up to 11 AM — because half a day against a full one always looks
 * like a bad day.
 */
import { toEspoUtc, localDay } from "utils/espoDate";

const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monthStart = (d, n = 0) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));

// "YYYY-MM-DD" from a date input, read as a LOCAL day.
const parseDay = (v) => {
  const [y, m, d] = String(v || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

const dayText = (d, opts = {}) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...opts });

const spanText = (from, to) => {
  const last = addDays(to, -1);
  if (localDay(from) === localDay(last)) {
    return dayText(from, { weekday: "short", year: "numeric" });
  }
  const sameMonth =
    from.getMonth() === last.getMonth() && from.getFullYear() === last.getFullYear();
  const start = sameMonth ? String(from.getDate()) : dayText(from);
  return `${start} – ${dayText(last, { year: "numeric" })}`;
};

/** A period still running, up to today: "1 – 29 Dec 2026", not "1 – 31". */
export const spanSoFar = ({ from }, now) => spanText(from, addDays(now, 1));

/** The quick buttons, as the filter-bar values they stand for. */
export const presetFilters = (id, now = new Date()) => {
  const today = sod(now);
  const none = { closeDateFrom: "", closeDateTo: "" };
  switch (id) {
    case "yesterday":
      return { ...none, dateType: "on", closeDateFrom: localDay(addDays(today, -1)) };
    case "week":
      return {
        dateType: "between",
        closeDateFrom: localDay(mondayOf(today)),
        closeDateTo: localDay(today),
      };
    case "month":
      return { ...none, dateType: "currentMonth" };
    default:
      return { ...none, dateType: "today" };
  }
};

export const PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

/** Bounds for the filter bar's date choice, or null when it has no start. */
const boundsOf = (filters, now) => {
  const today = sod(now);
  const tomorrow = addDays(today, 1);
  const a = parseDay(filters.closeDateFrom);
  const b = parseDay(filters.closeDateTo);

  switch (filters.dateType) {
    case "today":
      return { id: "today", title: "Today's report", from: today, to: tomorrow, versus: "yesterday" };
    case "lastSevenDays":
      return { title: "Last 7 days", from: addDays(today, -6), to: tomorrow };
    case "currentMonth":
      return {
        id: "month",
        title: "This month",
        from: monthStart(now),
        to: monthStart(now, 1),
        prevFrom: monthStart(now, -1),
        versus: "last month",
      };
    case "lastMonth":
      return {
        title: "Last month",
        from: monthStart(now, -1),
        to: monthStart(now),
        prevFrom: monthStart(now, -2),
        versus: "the month before",
      };
    case "on": {
      if (!a) return null;
      if (localDay(a) === localDay(addDays(today, -1))) {
        return { id: "yesterday", title: "Yesterday's report", from: a, to: today, versus: "the day before" };
      }
      if (localDay(a) === localDay(today)) return boundsOf({ dateType: "today" }, now);
      return { title: "Day report", from: a, to: addDays(a, 1), versus: "the day before" };
    }
    case "after":
      return a && addDays(a, 1) < tomorrow
        ? { title: "Report", from: addDays(a, 1), to: tomorrow, noPrev: true }
        : null;
    case "between": {
      if (!a || !b) return null;
      const [from, last] = a <= b ? [a, b] : [b, a];
      // On a Monday "this week" is one day; it is still the week, not "today".
      if (localDay(from) === localDay(mondayOf(today)) && localDay(last) === localDay(today)) {
        return {
          id: "week",
          title: "This week",
          from,
          to: tomorrow,
          prevFrom: addDays(from, -7),
          versus: "last week",
        };
      }
      return { title: "Report", from, to: addDays(last, 1) };
    }
    default:
      return null;
  }
};

const DAY = 86400000;

export const getPeriod = (filters = {}, now = new Date()) => {
  const p = boundsOf(filters, now);
  if (!p) return null;

  const { from, to } = p;
  const days = Math.max(1, Math.round((to - from) / DAY));
  const inProgress = now >= from && now < to;

  let prev = null;
  if (!p.noPrev && from <= now) {
    const prevFrom = p.prevFrom || addDays(from, -days);
    const elapsed = new Date(prevFrom.getTime() + (now - from));
    // Never past this period's own start: 31 March has no match in February.
    const prevTo = inProgress && elapsed < from ? elapsed : from;
    const versus = p.versus || (days === 1 ? "the day before" : `the ${days} days before`);
    prev = { from: prevFrom, to: prevTo, label: inProgress && p.versus ? `${versus}, same ${days === 1 && p.id !== "week" ? "time" : "days"}` : versus };
  }

  return {
    id: p.id || null,
    title: p.title,
    dates: spanText(from, to),
    from,
    to,
    days,
    inProgress,
    prev,
    range: { from: toEspoUtc(from), to: toEspoUtc(to) },
  };
};
