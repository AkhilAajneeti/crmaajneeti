/**
 * Calling List — data access.
 *
 * WHY A WIDE FETCH RATHER THAN A SERVER-SIDE QUEUE
 * The spec's priority order spans six buckets with different sort keys, and
 * EspoCRM's REST filters cannot express "order by bucket, then by a different
 * field per bucket" in one call. So: pull the open leads once, rank them in
 * the browser, and recompute locally on every Next.
 *
 * WHERE THE HISTORY COMES FROM
 * Every disposition and every skip writes one Call row. Those rows are the
 * record this feature reads back for attempt counts, today's progress and the
 * manager's per-caller numbers — so none of it lives in a browser, and none
 * of it needs a new column to start working.
 */

import { API_BASE_URL } from "utils/apiConfig";
import { handleAuthError } from "utils/authError";
import { CLOSED_LEAD_STATUSES } from "utils/leadStatus";

// Only the fields the queue and the lead card read.
// Fields that may not exist on every install. If the server rejects the
// select because of one, the queue retries without them — a missing campaign
// name is a blank on a card, a failed fetch is no queue at all.
const OPTIONAL_FIELDS = ["campaignName", "cCallAttempts"];

const SELECT_FIELDS = [
  "id",
  "name",
  "status",
  "phoneNumber",
  "emailAddress",
  "source",
  "campaignName",
  "createdAt",
  "modifiedAt",
  "cNextContact",
  "cProject",
  "cSector",
  "cCallAttempts",
  "assignedUserId",
  "assignedUserName",
  "description",
];
const SELECT = SELECT_FIELDS.join(",");
const SELECT_SAFE = SELECT_FIELDS.filter((f) => !OPTIONAL_FIELDS.includes(f)).join(",");

const PAGE_SIZE = 200;
const MAX_PAGES = 5; // 1000 open leads is far beyond a day's calling
const CALL_MAX_PAGES = 10; // 2000 Call rows — see fetchCalls

const authHeaders = () => ({
  "Content-Type": "application/json",
  token: localStorage.getItem("auth_token"),
});

/** EspoCRM stores UTC as "YYYY-MM-DD HH:MM:SS". */
export const toEspoUtc = (date) =>
  new Date(date).toISOString().slice(0, 19).replace("T", " ");

// --- Where-clause builder ----------------------------------------------------
const where = (clauses) =>
  clauses
    .map(({ type, attribute, value }, i) => {
      const head = `whereGroup[${i}][type]=${type}&whereGroup[${i}][attribute]=${attribute}`;
      if (Array.isArray(value)) {
        return (
          head +
          value
            .map((v, j) => `&whereGroup[${i}][value][${j}]=${encodeURIComponent(v)}`)
            .join("")
        );
      }
      return `${head}&whereGroup[${i}][value]=${encodeURIComponent(value)}`;
    })
    .join("&");

/**
 * Fetch every page of a list endpoint in parallel once page 1 reports the
 * total. Returns the rows and whether the cap cut the list short.
 */
const fetchAllPages = async (entity, query, maxPages) => {
  const page = async (offset) => {
    const res = await fetch(
      `${API_BASE_URL}/${entity}?maxSize=${PAGE_SIZE}&offset=${offset}&${query}`,
      { method: "GET", headers: authHeaders() },
    );
    if (!res.ok) {
      handleAuthError(res);
      const err = new Error(`Could not load ${entity}.`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  const first = await page(0);
  const rows = first?.list || [];
  const total = first?.total || rows.length;

  const pages = Math.min(Math.ceil(total / PAGE_SIZE), maxPages);
  if (pages <= 1) return { rows, truncated: total > rows.length };

  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, i) =>
      page((i + 1) * PAGE_SIZE).then((r) => r?.list || []),
    ),
  );

  const all = rows.concat(...rest);
  return { rows: all, truncated: total > all.length };
};

// --- Leads -------------------------------------------------------------------
/**
 * Every open lead, optionally for one caller.
 *
 * `assignedUserId` is optional: a manager's own assigned count is usually
 * zero while they oversee every lead, so "mine" alone left the queue empty
 * for exactly the people most likely to open it first. EspoCRM's ACL still
 * decides what comes back, so null can never widen what a user may see.
 *
 * Closed statuses are excluded by the SERVER, not after download.
 */
export const fetchCallableLeads = async (assignedUserId = null) => {
  const clauses = [];
  if (assignedUserId) {
    clauses.push({ type: "equals", attribute: "assignedUserId", value: assignedUserId });
  }
  clauses.push({
    type: "notIn",
    attribute: "status",
    value: ["Converted", "Dead", "Duplicate", "Invalid", "Not interested", "Z Old Leads"],
  });

  const query = (select) =>
    `orderBy=createdAt&order=desc&select=${encodeURIComponent(select)}&` +
    where(clauses);

  try {
    const { rows } = await fetchAllPages("Lead", query(SELECT), MAX_PAGES);
    return rows;
  } catch (err) {
    if (err?.status !== 400) throw err;
    const { rows } = await fetchAllPages("Lead", query(SELECT_SAFE), MAX_PAGES);
    return rows;
  }
};

// --- Saving a call -----------------------------------------------------------
const putLead = async (leadId, payload) => {
  const res = await fetch(`${API_BASE_URL}/Lead/${leadId}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  return { ok: res.ok, text, res };
};

/**
 * Save a disposition: status, next call time, note, attempt counter.
 *
 * `cCallAttempts` is a field this feature WANTS but may not have yet. If the
 * column is missing EspoCRM rejects the whole write — losing the status and
 * the next date over a counter that is only a convenience. So the counter is
 * dropped and the real work retried. The count itself is not lost: it is
 * derived from Call rows, which are written either way.
 */
export const saveDisposition = async (leadId, payload) => {
  let out = await putLead(leadId, payload);

  if (!out.ok && "cCallAttempts" in payload && /cCallAttempts/i.test(out.text || "")) {
    const { cCallAttempts, ...rest } = payload;
    out = await putLead(leadId, rest);
  }

  if (!out.ok) {
    handleAuthError(out.res);
    throw new Error(out.text || "Could not save this call.");
  }

  return out.text ? JSON.parse(out.text) : null;
};

// The Call row's name tells a skip apart from a real attempt. That prefix is a
// contract between logCall and every reader below — change one, change all.
const OUTCOME_LABEL = {
  connected: "Connected",
  no_answer: "No answer",
  skipped: "Skipped",
};
const SKIP_PREFIX = `${OUTCOME_LABEL.skipped} — `;

export const isSkipRow = (row) => String(row?.name || "").startsWith(SKIP_PREFIX);

/** Spec: "Skips are counted per caller" — and the reason must survive. */
export const skipReasonOf = (row) => {
  const text = String(row?.description || "");
  const m = text.match(/^Skipped:\s*([^—\n]+)/);
  return (m ? m[1] : "Other").trim();
};

/**
 * One Call row per call or skip. Best-effort for the disposition — the status
 * update matters more — but it is the source of every count on this screen.
 */
export const logCall = async ({ leadId, leadName, outcome, note, userId }) => {
  const res = await fetch(`${API_BASE_URL}/Call`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      name: `${OUTCOME_LABEL[outcome] || OUTCOME_LABEL.no_answer} — ${leadName || "Lead"}`,
      status: outcome === "connected" ? "Held" : "Not Held",
      direction: "Outbound",
      dateStart: toEspoUtc(new Date()),
      parentType: "Lead",
      parentId: leadId,
      description: note || "",
      assignedUserId: userId || null,
    }),
  });

  // Throws on failure so a caller can tell the person — a skip or call that
  // silently fails to save is a gap in the record nobody knows about.
  if (!res.ok) {
    handleAuthError(res);
    const err = new Error(`Could not log the call (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return res.json().catch(() => ({}));
};

// --- Reading calls back -------------------------------------------------------
const CALL_SELECT = "id,name,status,dateStart,parentId,assignedUserId,assignedUserName,description";

/**
 * Finished calls on leads: Held or Not Held, newest first.
 *
 * Capped at 2000 rows. For one caller that is weeks of work; for a whole
 * team over a month it may not be, and `truncated` says so rather than
 * letting a short count pass as a complete one. A `cCallAttempts` column on
 * the Lead is the real fix for the attempt half of this.
 */
export const fetchCalls = async ({ assignedUserId = null, since = null } = {}) => {
  const clauses = [
    { type: "equals", attribute: "parentType", value: "Lead" },
    { type: "in", attribute: "status", value: ["Held", "Not Held"] },
  ];
  if (assignedUserId) {
    clauses.push({ type: "equals", attribute: "assignedUserId", value: assignedUserId });
  }
  if (since) {
    clauses.push({ type: "greaterThanOrEquals", attribute: "dateStart", value: toEspoUtc(since) });
  }

  const query =
    `orderBy=dateStart&order=desc&select=${encodeURIComponent(CALL_SELECT)}&` +
    where(clauses);

  return fetchAllPages("Call", query, CALL_MAX_PAGES);
};

/**
 * Where each lead is on the attempt ladder.
 *
 * Spec: "If the customer connects at any point, the ladder stops." So only
 * the unanswered calls SINCE the last connected one count, and the oldest of
 * those is when the current round began. Skips are not attempts — nobody
 * dialled.
 *
 * @param rows Call rows, newest first.
 * @returns {{ [leadId]: { attempts: number, roundStartedAt: string|null } }}
 */
export const summariseAttempts = (rows = []) => {
  const out = {};
  const stopped = new Set();

  for (const row of rows) {
    const id = row?.parentId;
    if (!id || isSkipRow(row)) continue;
    if (!out[id]) out[id] = { attempts: 0, roundStartedAt: null };
    if (stopped.has(id)) continue;

    if (row.status === "Held") {
      stopped.add(id);
      continue;
    }

    out[id].attempts += 1;
    out[id].roundStartedAt = row.dateStart; // newest-first, so this ends oldest
  }

  return out;
};

/**
 * Attempt state for the queue. The ladder spans 21 days, so 30 days of calls
 * is all it can ever need. Failure is swallowed: a missing count costs one
 * number on a card, a thrown error would cost the caller their queue.
 */
export const fetchAttemptState = async (assignedUserId = null) => {
  try {
    const since = new Date(Date.now() - 30 * 86400000);
    const { rows } = await fetchCalls({ assignedUserId, since });
    return summariseAttempts(rows);
  } catch {
    return {};
  }
};

/**
 * One caller's numbers for a period, from their Call rows. Replaces counters
 * that used to live in localStorage — those were per browser, so a manager
 * could never see them and a cleared cache erased a day's work.
 */
export const summariseActivity = (rows = []) => {
  const out = { dialled: 0, connected: 0, skipped: 0, skipReasons: {} };
  for (const row of rows) {
    if (isSkipRow(row)) {
      out.skipped += 1;
      const reason = skipReasonOf(row);
      out.skipReasons[reason] = (out.skipReasons[reason] || 0) + 1;
      continue;
    }
    out.dialled += 1;
    if (row.status === "Held") out.connected += 1;
  }
  return out;
};

export const fetchMyActivityToday = async (userId) => {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  const { rows } = await fetchCalls({ assignedUserId: userId, since });
  return summariseActivity(rows);
};

// --- The last three notes -----------------------------------------------------
/**
 * EspoCRM's stream is where a lead's history lives: posts, status changes,
 * and the Call rows this feature creates. The Lead's own `description` holds
 * one note, overwritten on every save — which is why "the last three notes"
 * cannot come from the record.
 */
const describeStreamNote = (n) => {
  if (n?.post) return String(n.post).trim();

  const d = n?.data || {};
  switch (n?.type) {
    case "Create":
      return "Lead created.";
    case "CreateRelated":
      return d.entityName
        ? `${d.entityType === "Call" ? "Call logged" : "Related record"}: ${d.entityName}`
        : "Related record created.";
    case "Status":
      return `Status changed to ${d.value || "—"}.`;
    case "Update": {
      const fields = Array.isArray(d.fields) ? d.fields : [];
      return fields.length ? `Updated ${fields.join(", ")}.` : "Record updated.";
    }
    case "EmailReceived":
      return `Email received${d.emailName ? `: ${d.emailName}` : ""}.`;
    case "EmailSent":
      return `Email sent${d.emailName ? `: ${d.emailName}` : ""}.`;
    case "Assign":
      return "Lead reassigned.";
    case "Relate":
      return "Linked to another record.";
    default:
      return String(d.value || "").trim();
  }
};

/**
 * The last three NOTES — what people actually wrote.
 *
 * Posts come first: call notes and Quick Notes both land as Posts, and they
 * are the answer to "what did the customer say last time". Every call also
 * leaves a "Call logged" line in the stream, which says a call happened but
 * not what was said — those are dropped, or three of them would fill every
 * slot. Other events (status changes, creation) fill in only when there are
 * fewer than three posts.
 */
export const fetchLeadNotes = async (leadId, limit = 3) => {
  if (!leadId) return [];

  try {
    const res = await fetch(
      `${API_BASE_URL}/Lead/${leadId}/stream?maxSize=25&offset=0`,
      { method: "GET", headers: authHeaders() },
    );

    if (!res.ok) {
      handleAuthError(res);
      return [];
    }

    const json = await res.json();
    const rows = (json?.list || []).filter(
      (n) => !(n?.type === "CreateRelated" && n?.data?.entityType === "Call"),
    );

    const toNote = (n) => ({
      id: n.id,
      at: n.createdAt,
      by: n.createdByName || "",
      text: describeStreamNote(n),
      isPost: Boolean(n?.post),
    });

    const posts = rows.filter((n) => n?.post).map(toNote);
    const events = rows.filter((n) => !n?.post).map(toNote).filter((n) => n.text);

    const picked = posts.slice(0, limit);
    if (picked.length < limit) picked.push(...events.slice(0, limit - picked.length));

    // Newest first, whichever kind they are.
    return picked.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  } catch {
    return [];
  }
};

export { CLOSED_LEAD_STATUSES };
