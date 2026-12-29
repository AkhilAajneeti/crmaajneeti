/**
 * The numbers above the Reports table. Each part is its own small request, so
 * one that fails or is not allowed leaves a gap instead of an empty page.
 * EspoCRM's ACL decides what comes back: a sales person sees their own scope.
 */
import { API_BASE_URL } from "utils/apiConfig";
import { handleAuthError } from "utils/authError";
import { toEspoUtc } from "utils/espoDate";
import { isClosedLeadStatus } from "utils/leadStatus";
import { CLOSED_FOR_QUEUE } from "services/followUpReminders.service";
import { countCalls, fetchCalls } from "pages/callingList/services/callingList.service";
import {
  fetchLeadCounts,
  fetchLeadsForAnalysis,
} from "pages/deals/analysis/leadAnalysis.service";

const PAGE_SIZE = 200;
const MAX_PAGES = 5; // 1,000 rows; `total` stays exact past that

const toQuery = (where) =>
  where
    .map(({ type, attribute, value }, i) => {
      const head = `whereGroup[${i}][type]=${type}&whereGroup[${i}][attribute]=${attribute}`;
      return Array.isArray(value)
        ? head + value.map((v) => `&whereGroup[${i}][value][]=${encodeURIComponent(v)}`).join("")
        : `${head}&whereGroup[${i}][value]=${encodeURIComponent(value)}`;
    })
    .join("&");

const fetchRows = async (entity, { select, orderBy, where }) => {
  const page = async (offset) => {
    const res = await fetch(
      `${API_BASE_URL}/${entity}?maxSize=${PAGE_SIZE}&offset=${offset}` +
        `&orderBy=${orderBy}&order=desc&select=${encodeURIComponent(select)}&${toQuery(where)}`,
      {
        headers: {
          "Content-Type": "application/json",
          token: localStorage.getItem("auth_token"),
        },
      },
    );
    if (!res.ok) {
      handleAuthError(res);
      throw new Error(`Could not load ${entity} (${res.status})`);
    }
    return res.json();
  };

  const first = await page(0);
  const rows = first?.list || [];
  const total = Number(first?.total) || rows.length;
  const pages = Math.min(Math.ceil(total / PAGE_SIZE), MAX_PAGES);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => page((i + 1) * PAGE_SIZE)),
  );
  rest.forEach((p) => rows.push(...(p?.list || [])));
  return { rows, total, truncated: total > rows.length };
};

const rangeOf = ({ from, to }) => ({ from: toEspoUtc(from), to: toEspoUtc(to) });

// A comparison is a bonus: if it cannot be read, the number stands alone.
const orNull = (promise) => promise.catch(() => null);

/**
 * Leads that came in during the period, and how many came in the one before.
 * `statusGroups` ({ name: [statuses] }) is only used past the download limit:
 * the server then counts each group, so a busy month still gets exact numbers.
 */
export const fetchPeriodLeads = async (period, { assignUser, source, sector }, statusGroups) => {
  const filters = { assignUser, source, sector };
  const [now, before] = await Promise.all([
    fetchLeadsForAnalysis({ ...filters, createdRange: rangeOf(period) }),
    period.prev
      ? orNull(fetchLeadCounts({ ...filters, createdRange: rangeOf(period.prev) }, {}))
      : null,
  ]);
  const exact = now.capped
    ? await orNull(fetchLeadCounts({ ...filters, createdRange: rangeOf(period) }, statusGroups))
    : null;
  // `period` travels with the rows: while the next period loads, these are still
  // drawn against the days they belong to.
  return { ...now, exact, period, prevTotal: before ? before.total : null };
};

/** Calls logged in the Calling List during the period, by whoever made them. */
export const fetchPeriodCalls = async (period, { assignUser }) => {
  const who = { assignedUserId: assignUser || null };
  const [now, prev] = await Promise.all([
    fetchCalls({ ...who, since: period.from, until: period.to }),
    period.prev
      ? orNull(countCalls({ ...who, since: period.prev.from, until: period.prev.to }))
      : null,
  ]);
  return { ...now, prev };
};

/** Meetings taking place during the period (by meeting date, not booking date). */
export const fetchPeriodMeetings = (period, { assignUser }) => {
  const { from, to } = rangeOf(period);
  const where = [
    { type: "greaterThanOrEquals", attribute: "dateStart", value: from },
    { type: "lessThan", attribute: "dateStart", value: to },
  ];
  if (assignUser) where.push({ type: "equals", attribute: "assignedUserId", value: assignUser });
  return fetchRows("Meeting", {
    select: "id,status,dateStart,assignedUserId,assignedUserName",
    orderBy: "dateStart",
    where,
  });
};

/** Open leads whose next contact is due today or already past — as of now. */
export const fetchPendingFollowUps = async ({ assignUser }) => {
  const end = new Date();
  end.setHours(24, 0, 0, 0);
  const where = [
    { type: "lessThan", attribute: "cNextContact", value: toEspoUtc(end) },
    { type: "notIn", attribute: "status", value: CLOSED_FOR_QUEUE },
  ];
  if (assignUser) where.push({ type: "equals", attribute: "assignedUserId", value: assignUser });
  const out = await fetchRows("Lead", {
    select: "id,status,cNextContact,assignedUserId,assignedUserName",
    orderBy: "cNextContact",
    where,
  });
  return { ...out, rows: out.rows.filter((r) => r.cNextContact && !isClosedLeadStatus(r.status)) };
};
