/**
 * Lead Analysis — data fetch.
 *
 * Why its own fetch and not the table's rows: the table holds one page (20–50
 * leads). Charts drawn from that describe a page, not the business. This asks
 * the server for every lead matching the SAME filters the table uses, only the
 * handful of fields the charts need, and groups them in the browser.
 *
 * The where-clause builder below mirrors `fetchNewLeads` in
 * services/leads.service.js on purpose, rather than refactoring that function
 * to share it: the Leads table is live and working, and this feature must not
 * be able to change how it filters. If a filter is added there, add it here.
 */
import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";

const PAGE_SIZE = 200;
// Newest 2,000 matching leads at most. Past this the panel says it is showing
// a recent sample, so a number is never mistaken for company-wide.
export const MAX_LEADS = 2000;

const BASE_FIELDS = [
  "id",
  "status",
  "source",
  "cSector",
  "assignedUserId",
  "assignedUserName",
  "createdAt",
];
// Not every Lead layout has a campaign link. If the server rejects these, the
// fetch retries without them and the Campaign tab says so.
const OPTIONAL_FIELDS = ["campaignId", "campaignName"];

const DATE_TYPES_NO_VALUE = [
  "today",
  "lastSevenDays",
  "currentMonth",
  "lastMonth",
  "nextMonth",
  "currentQuarter",
  "lastQuarter",
  "currentYear",
  "lastYear",
  "past",
  "future",
  "ever",
  "isEmpty",
];

const dateClause = (type, attribute, from, to, xDays) => {
  if (!type) return null;
  if (DATE_TYPES_NO_VALUE.includes(type)) {
    return { type, attribute, dateTime: true };
  }
  if (["on", "before", "after"].includes(type)) {
    return from ? { type, attribute, value: from, dateTime: true } : null;
  }
  if (type === "between") {
    return from && to
      ? { type, attribute, value: [from, to], dateTime: true }
      : null;
  }
  if (["lastXDays", "afterXDays"].includes(type)) {
    return xDays ? { type, attribute, value: xDays, dateTime: true } : null;
  }
  return null;
};

/** The Leads page filters → EspoCRM where-clauses (same rules as the table). */
export const buildLeadWhere = (filters = {}) => {
  const where = [];

  // Exact UTC bounds, sent by the Reports page. The Leads page never sets it.
  if (filters.createdRange) {
    where.push(
      { type: "greaterThanOrEquals", attribute: "createdAt", value: filters.createdRange.from },
      { type: "lessThan", attribute: "createdAt", value: filters.createdRange.to },
    );
  }

  const created = dateClause(
    filters.dateType,
    "createdAt",
    filters.closeDateFrom,
    filters.closeDateTo,
    filters.xDays,
  );
  if (created) where.push(created);

  const next = dateClause(
    filters.nextContactType,
    "cNextContact",
    filters.nextContactFrom,
    filters.nextContactTo,
    filters.nextContactXDays,
  );
  if (next) where.push(next);

  if (filters.search) {
    where.push({ type: "like", attribute: "name", value: `%${filters.search}%` });
  }

  if (Array.isArray(filters.status)) {
    if (filters.status.length) {
      where.push({ type: "in", attribute: "status", value: filters.status });
    }
  } else if (filters.status) {
    where.push({ type: "equals", attribute: "status", value: filters.status });
  }

  if (filters.source) {
    where.push({ type: "equals", attribute: "source", value: filters.source });
  }

  if (Array.isArray(filters.sector)) {
    if (filters.sector.length) {
      where.push({ type: "in", attribute: "cSector", value: filters.sector });
    }
  } else if (filters.sector) {
    where.push({ type: "equals", attribute: "cSector", value: filters.sector });
  }

  if (filters.assignUser) {
    where.push({
      type: "equals",
      attribute: "assignedUserId",
      value: filters.assignUser,
    });
  }

  return where;
};

const toQuery = (where) =>
  where
    .map((f, i) => {
      let q = `whereGroup[${i}][type]=${encodeURIComponent(f.type)}`;
      q += `&whereGroup[${i}][attribute]=${encodeURIComponent(f.attribute || "createdAt")}`;
      if (Array.isArray(f.value)) {
        f.value.forEach((v) => {
          q += `&whereGroup[${i}][value][]=${encodeURIComponent(v)}`;
        });
      } else if (f.value !== undefined && f.value !== "") {
        q += `&whereGroup[${i}][value]=${encodeURIComponent(f.value)}`;
      }
      if (f.dateTime) q += `&whereGroup[${i}][dateTime]=true`;
      return q;
    })
    .join("&");

const getPage = async (query, select, offset) => {
  const token = localStorage.getItem("auth_token");
  const url =
    `${API_BASE_URL}/Lead?select=${select.join(",")}` +
    `&maxSize=${PAGE_SIZE}&offset=${offset}&orderBy=createdAt&order=desc` +
    (query ? `&${query}` : "");

  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", token },
  });

  if (!res.ok) {
    handleAuthError(res);
    const err = new Error(`Lead analysis request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.json();
};

const fetchWith = async (query, select) => {
  const first = await getPage(query, select, 0);
  const total = Number(first?.total) || 0;
  const rows = [...(first?.list || [])];

  const wanted = Math.min(total, MAX_LEADS);
  const offsets = [];
  for (let off = PAGE_SIZE; off < wanted; off += PAGE_SIZE) offsets.push(off);

  // Remaining pages in parallel — at most 9 more requests.
  const pages = await Promise.all(offsets.map((off) => getPage(query, select, off)));
  pages.forEach((p) => rows.push(...(p?.list || [])));

  return { rows: rows.slice(0, MAX_LEADS), total, capped: total > MAX_LEADS };
};

/**
 * Every lead matching the page filters (newest MAX_LEADS), slim fields only.
 * Returns { rows, total, capped, hasCampaign }.
 */
export const fetchLeadsForAnalysis = async (filters) => {
  const query = toQuery(buildLeadWhere(filters));
  try {
    const out = await fetchWith(query, [...BASE_FIELDS, ...OPTIONAL_FIELDS]);
    return { ...out, hasCampaign: true };
  } catch (err) {
    // 400 = the server does not know one of the optional fields.
    if (err?.status !== 400) throw err;
    const out = await fetchWith(query, BASE_FIELDS);
    return { ...out, hasCampaign: false };
  }
};

// --- Exact counts ------------------------------------------------------------
/**
 * How many leads match `where`, asked of the server directly (maxSize=1, so
 * only the `total` comes back — no lead data). Exact over every matching
 * lead, however many there are, unlike the 2,000-lead sample above.
 */
const countWhere = async (where) => {
  const token = localStorage.getItem("auth_token");
  const query = toQuery(where);
  const url = `${API_BASE_URL}/Lead?select=id&maxSize=1&offset=0${query ? `&${query}` : ""}`;
  const res = await fetch(url, { headers: { "Content-Type": "application/json", token } });
  if (!res.ok) {
    handleAuthError(res);
    const err = new Error(`Lead count failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return Number(data?.total) || 0;
};

/**
 * Exact KPI counts for the Leads page filters, one small request per number,
 * in parallel. `stageStatuses` maps a name to the exact status values in it.
 * The page's own status filter (if any) is ANDed with each stage, so "Hot"
 * under a status filter means hot leads among the filtered ones.
 */
export const fetchLeadCounts = async (filters, stageStatuses) => {
  const base = buildLeadWhere(filters);
  const names = Object.keys(stageStatuses);
  const [total, ...rest] = await Promise.all([
    countWhere(base),
    ...names.map((name) =>
      stageStatuses[name].length
        ? countWhere([...base, { type: "in", attribute: "status", value: stageStatuses[name] }])
        : Promise.resolve(0),
    ),
  ]);
  return Object.fromEntries([["total", total], ...names.map((n, i) => [n, rest[i]])]);
};
