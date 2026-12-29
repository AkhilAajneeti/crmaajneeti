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
import { announceLeadSaved } from "utils/leadEvents";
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
const CALL_MAX_PAGES = 10; // 2000 call posts — see fetchCalls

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

// --- Cleanup drive -------------------------------------------------------------
const CLOSED_FOR_QUEUE = ["Converted", "Dead", "Duplicate", "Invalid", "Not interested", "Z Old Leads"];
export const CLEANUP_PAGE = 50;

/**
 * One page of open leads created between `fromDays` and `toDays` ago — a
 * Cleanup drive window such as 90–180 days.
 *
 * Deliberately small and on demand: one request of CLEANUP_PAGE leads, the
 * window, owner and search all applied by the SERVER. The drive used to be
 * carved out of the queue's full download, which both missed older leads
 * (that download stops at 1000) and loaded everything to show fifty.
 *
 * Returns { list, total } — total is the size of the whole window.
 */
export const fetchCleanupPage = async ({
  fromDays = null,
  toDays = null,
  status = null,
  ownerId = null,
  search = "",
  offset = 0,
}) => {
  const now = Date.now();
  const clauses = [{ type: "notIn", attribute: "status", value: CLOSED_FOR_QUEUE }];
  // A status list (e.g. Future Prospect) is shown whatever its age; an age
  // window (e.g. 90–180 days) covers every open status.
  if (status) clauses.push({ type: "equals", attribute: "status", value: status });
  if (toDays != null) {
    clauses.push({ type: "greaterThanOrEquals", attribute: "createdAt", value: toEspoUtc(new Date(now - toDays * 86400000)) });
  }
  if (fromDays != null) {
    clauses.push({ type: "lessThan", attribute: "createdAt", value: toEspoUtc(new Date(now - fromDays * 86400000)) });
  }
  if (ownerId) clauses.push({ type: "equals", attribute: "assignedUserId", value: ownerId });

  const q = String(search || "").trim();
  if (q) {
    // Digits search the phone number, anything else the name.
    const digits = q.replace(/[^\d]/g, "");
    clauses.push(
      digits.length >= 4 && digits.length === q.replace(/[\s+-]/g, "").length
        ? { type: "like", attribute: "phoneNumber", value: `%${digits}%` }
        : { type: "like", attribute: "name", value: `%${q}%` },
    );
  }

  const get = async (select) => {
    const res = await fetch(
      `${API_BASE_URL}/Lead?maxSize=${CLEANUP_PAGE}&offset=${offset}` +
        `&orderBy=createdAt&order=desc&select=${encodeURIComponent(select)}&${where(clauses)}`,
      { method: "GET", headers: authHeaders() },
    );
    if (!res.ok) {
      handleAuthError(res);
      const err = new Error("Could not load the Cleanup drive.");
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return { list: data?.list || [], total: Number(data?.total) || 0 };
  };

  try {
    return await get(SELECT);
  } catch (err) {
    if (err?.status !== 400) throw err;
    return get(SELECT_SAFE);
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
  if (res.ok) announceLeadSaved();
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
// --- The call log, read from the lead stream ---------------------------------
/**
 * Calls are not recorded as EspoCRM Call records in this CRM — those are not
 * used here. Every save and skip on this screen instead writes a Post to the
 * lead's stream whose first line is the record:
 *
 *   Call · Connected · Interested        (+ the note on the next line)
 *   Call · No answer · Call Not Picked
 *   Call · Skipped · Wrong number        (+ the "Other" text, if any)
 *
 * This reads those posts back and turns each into the same row shape the
 * counters, the Team view and the attempt ladder already understand, so none
 * of them had to change.
 */
const CALL_POST_PREFIX = "Call · ";
const CALL_POST_LINE = /^Call · (Connected|No answer|Skipped) · (.*)$/;
const POST_SELECT = "id,post,createdAt,createdById,createdByName,parentId,parentType,type";

/** One stream post → a call-log row, or null if it is not a call post. */
export const callRowFromPost = (note) => {
  const text = String(note?.post || "");
  const [first, ...rest] = text.split("\n");
  const m = CALL_POST_LINE.exec(first.trim());
  if (!m) return null;

  const [, label, detail] = m;
  const body = rest.join(" ").trim();
  const skipped = label === "Skipped";

  return {
    id: note.id,
    name: `${label} — Lead`,
    status: label === "Connected" ? "Held" : "Not Held",
    dateStart: note.createdAt,
    parentId: note.parentId,
    assignedUserId: note.createdById,
    assignedUserName: note.createdByName,
    // Skips keep the "Skipped: reason — note" form skipReasonOf() parses.
    description: skipped ? `Skipped: ${detail}${body ? ` — ${body}` : ""}` : body,
  };
};

/**
 * Call-log rows on leads, newest first, optionally for one caller and since a
 * moment. Capped at 2000 posts; `truncated` says when that cut anything off.
 */
export const fetchCalls = async ({ assignedUserId = null, since = null, until = null } = {}) => {
  const base = [
    { type: "equals", attribute: "type", value: "Post" },
    { type: "equals", attribute: "parentType", value: "Lead" },
  ];
  if (assignedUserId) {
    base.push({ type: "equals", attribute: "createdById", value: assignedUserId });
  }
  if (since) {
    base.push({ type: "greaterThanOrEquals", attribute: "createdAt", value: toEspoUtc(since) });
  }
  if (until) {
    base.push({ type: "lessThan", attribute: "createdAt", value: toEspoUtc(until) });
  }
  const prefix = { type: "like", attribute: "post", value: `${CALL_POST_PREFIX}%` };
  const query = (clauses) =>
    `orderBy=createdAt&order=desc&select=${encodeURIComponent(POST_SELECT)}&` + where(clauses);

  let result;
  try {
    // Ask the server for call posts only…
    result = await fetchAllPages("Note", query([...base, prefix]), CALL_MAX_PAGES);
  } catch (err) {
    // …and if it will not filter on the post text, take every post in range
    // and keep the call posts here instead.
    if (err?.status !== 400) throw err;
    result = await fetchAllPages("Note", query(base), CALL_MAX_PAGES);
  }

  return {
    rows: result.rows.map(callRowFromPost).filter(Boolean),
    truncated: result.truncated,
  };
};

/**
 * How many calls were dialled and connected between two moments, asked as two
 * counts (maxSize=1) so a comparison never downloads the calls themselves.
 */
export const countCalls = async ({ assignedUserId = null, since, until }) => {
  const count = async (label) => {
    const clauses = [
      { type: "equals", attribute: "type", value: "Post" },
      { type: "equals", attribute: "parentType", value: "Lead" },
      { type: "greaterThanOrEquals", attribute: "createdAt", value: toEspoUtc(since) },
      { type: "lessThan", attribute: "createdAt", value: toEspoUtc(until) },
      { type: "like", attribute: "post", value: `${CALL_POST_PREFIX}${label} · %` },
    ];
    if (assignedUserId) {
      clauses.push({ type: "equals", attribute: "createdById", value: assignedUserId });
    }
    const res = await fetch(
      `${API_BASE_URL}/Note?maxSize=1&offset=0&select=id&${where(clauses)}`,
      { method: "GET", headers: authHeaders() },
    );
    if (!res.ok) {
      handleAuthError(res);
      throw new Error(`Could not count calls (${res.status})`);
    }
    return Number((await res.json())?.total) || 0;
  };
  const [connected, noAnswer] = await Promise.all([
    count(OUTCOME_LABEL.connected),
    count(OUTCOME_LABEL.no_answer),
  ]);
  return { dialled: connected + noAnswer, connected };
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
 * Attempt state for the queue. The ladder spans 21 days, so 30 days of call
 * posts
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
