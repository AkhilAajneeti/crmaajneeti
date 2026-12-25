/**
 * Calling List — the queue engine.
 *
 * A pure module. Give it leads and the current time, get back an ordered
 * queue and the schedule for the next attempt. No fetching, no React, no clock
 * of its own — which is what makes it testable and what lets the UI recompute
 * the whole queue on every "Next" click without touching the network.
 *
 * Every rule here is traceable to a line in "Calling List: CRM feature spec"
 * (Alok Kumar Singh, 18 Dec 2026). Where the spec leaves a choice open, the
 * spec's own default — the first option in its "Decisions needed" list — is
 * used, and the comment says so.
 *
 * WHY CLIENT-SIDE IS CORRECT HERE
 * The spec's default is "each caller sees only leads assigned to them". If no
 * two callers are served the same lead, there is nothing to lock — the queue
 * is a deterministic ordering of one person's own rows. A shared pool would
 * need server-side locking; this does not.
 */

import { CLOSED_LEAD_STATUSES } from "utils/leadStatus";

// --- Settings ---------------------------------------------------------------
/**
 * Every number in the spec, in one place. The spec says "all numbers are
 * defaults; admin can change them without code". There is no shared store for
 * that yet — saving here would change one browser, not the team — so they
 * live as constants, and every screen reads them from here rather than
 * repeating them. The day a settings record exists, this object is the only
 * thing that has to come from it.
 */
export const DEFAULTS = {
  dailyTarget: 120,

  // Spec: "Calling hours: 10 AM to 7 PM, Monday to Saturday" (first option).
  workDays: [1, 2, 3, 4, 5, 6], // Mon..Sat, as Date#getDay()
  slots: [
    { key: "morning", label: "Morning", start: 10, end: 12 },
    { key: "afternoon", label: "Afternoon", start: 12, end: 15 },
    { key: "evening", label: "Evening", start: 15, end: 19 },
  ],
  minGapHours: 3,

  // Attempt ladder — spec: "6 / 7 / 7 / 2".
  round1Attempts: 6,
  round1Days: 7,
  breakDays: 7,
  round2Attempts: 2,
  whatsappAfterAttempt: 3,

  // The spec names "Not Interested - Not Reachable". That value is not in the
  // Lead's status list, and EspoCRM rejects an unknown enum value outright —
  // so the lead closes as "Not interested" and the reason goes in the note.
  // When the backend adds the value, change this one line.
  autoCloseStatus: "Not interested",
  autoCloseReason: "Not Reachable",

  backlogCutoffDays: 90,
  maxNextDateDays: 7,
  newLeadAlertMin: 5,
  missedPromiseGraceMin: 30,

  // Spec: "Stuck in Interested … suggest 6 follow-ups or 45 days."
  stuckDays: 45,
};

/** Total attempts on the ladder: round 1 plus round 2. */
export const ladderSize = (o = DEFAULTS) => o.round1Attempts + o.round2Attempts;
DEFAULTS.maxAttempts = ladderSize(DEFAULTS);

// --- Buckets, in priority order -------------------------------------------
export const BUCKET = {
  NEW: 1,
  PROMISE: 2,
  HOT_THIS_MONTH: 3,
  HOT_OLDER: 4,
  UNREACHED_THIS_MONTH: 5,
  UNREACHED_OLDER: 6,
};

export const BUCKET_META = {
  [BUCKET.NEW]: {
    key: "new",
    label: "New leads",
    hint: "Never called — call within 5-10 min",
    tone: "#E04A5F",
  },
  [BUCKET.PROMISE]: {
    key: "promise",
    label: "Promised callbacks",
    hint: "Customer named this time",
    tone: "#F59E0B",
  },
  [BUCKET.HOT_THIS_MONTH]: {
    key: "hotThisMonth",
    label: "Hot follow-ups",
    hint: "This month",
    tone: "#8B5CF6",
  },
  [BUCKET.HOT_OLDER]: {
    key: "hotOlder",
    label: "Hot follow-ups",
    hint: "Earlier months",
    tone: "#6366F1",
  },
  [BUCKET.UNREACHED_THIS_MONTH]: {
    key: "unreachedThisMonth",
    label: "Unreached",
    hint: "This month",
    tone: "#3B82F6",
  },
  [BUCKET.UNREACHED_OLDER]: {
    key: "unreachedOlder",
    label: "Unreached",
    hint: "Earlier months",
    tone: "#64748B",
  },
};

/**
 * Leads past the backlog cutoff. Deliberately NOT a member of BUCKET: the
 * ladder, team view and counts iterate BUCKET, and the spec keeps these out of
 * the daily priority order. They are only served after every real rung is
 * empty, as a tail, in their own colour so a caller knows the lead is old.
 */
export const BACKLOG_BUCKET = 7;
BUCKET_META[BACKLOG_BUCKET] = {
  key: "backlog",
  label: "Old lead",
  hint: `Older than ${DEFAULTS.backlogCutoffDays} days`,
  tone: "#0D9488",
};

// --- Status groups ---------------------------------------------------------
// Lowercased substring matching, like the rest of the app: reps type status
// values by hand and casing drifts ("Follow up" vs "Follow Up").
// Qualified and In Process are not named in the spec; the business placed
// them with the hot leads (decision, Dec 2026).
const HOT_STATUSES = ["proposal shared", "follow up", "interested", "qualified", "in process"];
const UNREACHED_STATUSES = [
  "call not picked",
  "call not connecting",
  "call later",
];
const NEW_STATUSES = ["new"];

const norm = (v) => String(v ?? "").toLowerCase().trim();

const matches = (status, list) => {
  const s = norm(status);
  if (!s) return false;
  return list.some((candidate) => s.includes(candidate));
};

/** "Interested" must not be confused with "Not interested". */
export const isHot = (status) => {
  const s = norm(status);
  if (s.includes("not interested")) return false;
  return matches(status, HOT_STATUSES);
};

export const isClosed = (status) => matches(status, CLOSED_LEAD_STATUSES);

/**
 * Statuses the attempt ladder runs on. The spec names Call Not Picked, Not
 * Connecting and Call Later (no fixed time). A New lead that does not answer
 * is about to become one of those, so it starts on the ladder too.
 */
export const isLadderStatus = (status) =>
  matches(status, UNREACHED_STATUSES) || matches(status, NEW_STATUSES);

// --- Date helpers ----------------------------------------------------------
// EspoCRM returns "YYYY-MM-DD HH:MM:SS" in UTC. `new Date("...")` treats that
// shape inconsistently across browsers, so normalise to ISO before parsing.
export const parseEspoDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const iso = String(value).trim().replace(" ", "T");
  const withZone = /[Z+]|-\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(withZone);
  return Number.isNaN(d.getTime()) ? null : d;
};

const DAY_MS = 86400000;

const startOfMonth = (now) =>
  new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

export const startOfLocalDay = (d) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

const addDays = (d, n) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const atHour = (day, hour) => {
  const d = startOfLocalDay(day);
  d.setMinutes(Math.round(hour * 60));
  return d;
};

const sameLocalDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const daysBetween = (a, b) => (a - b) / DAY_MS;

const roundUpTo = (d, minutes) => {
  const step = minutes * 60000;
  return new Date(Math.ceil(d.getTime() / step) * step);
};

// --- Time slots --------------------------------------------------------------
/** The calling slot a moment falls in, or null outside calling hours. */
export const slotOf = (date, options = {}) => {
  const o = { ...DEFAULTS, ...options };
  if (!date) return null;
  const h = date.getHours() + date.getMinutes() / 60;
  return o.slots.find((s) => h >= s.start && h < s.end) || null;
};

const isWorkDay = (d, o) => o.workDays.includes(d.getDay());

/**
 * The first open moment at or after `from`: a working day, inside a slot,
 * and — when `avoidKey` is given — not in that slot.
 */
export const firstOpenSlot = (from, avoidKey = null, options = {}) => {
  const o = { ...DEFAULTS, ...options };
  let day = startOfLocalDay(from);

  for (let i = 0; i < 30; i += 1) {
    if (isWorkDay(day, o)) {
      for (const slot of o.slots) {
        if (slot.key === avoidKey) continue;
        const start = atHour(day, slot.start);
        const end = atHour(day, slot.end);
        const t = roundUpTo(from > start ? from : start, 5);
        if (t < end) return { at: t, slot };
      }
    }
    day = addDays(day, 1);
  }

  return { at: new Date(from), slot: null };
};

/**
 * Next working day, in the slot AFTER the one this call was made in.
 *
 * The spec requires "no two attempts in a row in the same time slot" and "at
 * least 6 attempts" across "days 1-7". One attempt per working day, rotating
 * Morning → Afternoon → Evening, satisfies all three at once: six working
 * days always fit inside seven calendar days (a week holds one Sunday), the
 * slot changes every time, and the 3-hour minimum gap is met by construction.
 *
 * It also spreads the attempts across the times a person is likely to be
 * free. Three calls three hours apart on one day would satisfy the letter of
 * the spec, but someone in meetings all Monday would miss all three.
 */
const nextRotatingSlot = (now, o) => {
  const current = slotOf(now, o);
  const idx = current ? o.slots.findIndex((s) => s.key === current.key) : -1;
  const slot = o.slots[(idx + 1) % o.slots.length];

  let day = addDays(startOfLocalDay(now), 1);
  while (!isWorkDay(day, o)) day = addDays(day, 1);

  return { at: atHour(day, slot.start), slot };
};

// --- The attempt ladder ------------------------------------------------------
/**
 * What happens after THIS attempt, per the spec's "Attempt rule and
 * auto-close":
 *
 *   Round 1, days 1-7    6 attempts, rotating slots, ≥3 h apart.
 *                        One WhatsApp after attempt 3.
 *   Break, days 8-14     hidden from the queue.
 *   Round 2, days 15-21  2 more attempts, in different slots.
 *   Still not reached    status → Not Interested (Not Reachable), lead closes.
 *
 * The break needs no code of its own: the next call date is simply set to
 * day 15, and the queue already hides anything not yet due.
 *
 * `context.ladder === false` is a HOT lead that did not answer. The spec puts
 * those under "Stuck in Interested", not the ladder — so they get the same
 * slot rotation but no rounds and no auto-close.
 *
 * `context.roundStartedAt` is when attempt 1 was made. Without it (a lead
 * whose history predates this feature) the break is measured from now.
 *
 * The UI reads every field from here and re-derives none of them, so the
 * schedule shown to the caller and the one written to the lead are the same
 * value by construction.
 */
export const nextAttemptPlan = (
  attemptsSoFar = 0,
  now = new Date(),
  options = {},
  context = {},
) => {
  const o = { ...DEFAULTS, ...options };
  const total = ladderSize(o);
  const attemptNo = Math.max(0, Math.floor(attemptsSoFar)) + 1;
  const base = {
    attemptNo,
    total,
    whatsapp: attemptNo === o.whatsappAfterAttempt,
  };

  if (context.ladder === false) {
    return { ...base, phase: "followup", exhausted: false, ...nextRotatingSlot(now, o) };
  }

  if (attemptNo >= total) {
    return { ...base, phase: "closed", exhausted: true, at: null, slot: null };
  }

  if (attemptNo === o.round1Attempts) {
    const started =
      attemptNo === 1 ? now : parseEspoDate(context.roundStartedAt);

    // Round 2 opens on day 15. If round 1 ran long (a deep queue reached the
    // lead late), it still waits at least until tomorrow.
    const round2 = started
      ? addDays(startOfLocalDay(started), o.round1Days + o.breakDays)
      : addDays(startOfLocalDay(now), o.breakDays + 1);
    const tomorrow = addDays(startOfLocalDay(now), 1);
    const from = round2 > tomorrow ? round2 : tomorrow;

    return { ...base, phase: "break", exhausted: false, ...firstOpenSlot(from, null, o) };
  }

  return {
    ...base,
    phase: attemptNo < o.round1Attempts ? "round1" : "round2",
    exhausted: false,
    ...nextRotatingSlot(now, o),
  };
};

/** "Tue 23 Dec, 3:00 PM" */
export const describeAt = (date) =>
  date
    ? date.toLocaleString([], {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

// --- Lead predicates ---------------------------------------------------------
/**
 * A "promised callback" — bucket 2.
 *
 * The spec: "If Call Later has a fixed time from the customer, it becomes a
 * Promised callback". So the STATUS carries the promise and the time only
 * confirms it was a specific one. (The first version tested the time alone
 * and put 669 of 695 leads here, because this CRM writes a clock time on
 * almost every follow-up.)
 */
export const isPromisedCallback = (lead) => {
  if (!matches(lead?.status, ["call later"])) return false;

  const d = parseEspoDate(lead?.cNextContact);
  if (!d) return false;

  // Midnight UTC is what the system writes when only a date was picked.
  return d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0;
};

/** Spec: "not dialled within 30 min of its time is marked Missed". */
export const isMissedPromise = (lead, now = new Date(), options = {}) => {
  const o = { ...DEFAULTS, ...options };
  if (!isPromisedCallback(lead)) return false;
  const d = parseEspoDate(lead.cNextContact);
  return Boolean(d) && now - d > o.missedPromiseGraceMin * 60000;
};

/**
 * Spec: "Stuck in Interested … after 6 follow-ups or 45 days, forced to a
 * manager for a close/drop decision."
 *
 * The CRM keeps no record of WHEN a lead became Interested, so its age is
 * measured from creation. That flags slightly early, never late — the right
 * way round for a list whose job is to stop leads rotting.
 */
export const isStuck = (lead, now = new Date(), options = {}) => {
  const o = { ...DEFAULTS, ...options };
  if (!isHot(lead?.status)) return false;
  const created = parseEspoDate(lead?.createdAt);
  return Boolean(created) && daysBetween(now, created) > o.stuckDays;
};

/** Due = no scheduled time, or that time has arrived. */
export const isDue = (lead, now) => {
  const d = parseEspoDate(lead?.cNextContact);
  if (!d) return true;
  return d.getTime() <= now.getTime();
};

/**
 * Attempts on the current ladder.
 *
 * A real `cCallAttempts` column wins when it exists. Until then `_attempts`
 * carries a count derived from Call records — the unanswered calls since the
 * last time the customer picked up, because the spec says "if the customer
 * connects at any point, the ladder stops".
 */
const toCount = (v) => {
  // null / undefined / "" all mean "no value", and Number() turns the last
  // two into 0 — which would silently hide the fallback below.
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
};

export const attemptsOf = (lead) =>
  toCount(lead?.cCallAttempts) ?? toCount(lead?._attempts) ?? 0;

// --- Bucketing -------------------------------------------------------------
export const SKIP = {
  CLOSED: "closed",
  NOT_DUE: "notDue",
  BACKLOG: "backlog",
  OFF_GUIDELINE: "offGuideline",
};

/**
 * Which bucket a lead belongs to.
 *
 * Returns `{ bucket }` when queued, or `{ skip }` saying why not. Reporting
 * the reason is not optional: an empty queue with no explanation is
 * indistinguishable from a broken one.
 */
export const bucketOf = (lead, now, opts) => {
  const status = lead?.status;

  if (isClosed(status)) return { skip: SKIP.CLOSED };

  // Spec: "A lead appears only when it is due."
  if (!isDue(lead, now)) return { skip: SKIP.NOT_DUE };

  const created = parseEspoDate(lead?.createdAt);
  const ageDays = created ? daysBetween(now, created) : 0;

  // Spec: older than the cutoff → the Cleanup drive, not the daily queue.
  if (created && ageDays > opts.backlogCutoffDays) return { skip: SKIP.BACKLOG };

  // Spec decision: "This month" = the month the lead came in (first option).
  const createdThisMonth = created ? created >= startOfMonth(now) : false;

  // 1. Never called. A New lead with a date is still new — the date decides
  // WHEN, not whether. (Requiring no date silently dropped these.)
  if (matches(status, NEW_STATUSES)) return { bucket: BUCKET.NEW };

  // 2. Customer named a time and it has arrived.
  if (isPromisedCallback(lead)) return { bucket: BUCKET.PROMISE };

  // 3 / 4. Moving forward.
  if (isHot(status)) {
    return {
      bucket: createdThisMonth ? BUCKET.HOT_THIS_MONTH : BUCKET.HOT_OLDER,
    };
  }

  // 5 / 6. Tried, not reached.
  if (matches(status, UNREACHED_STATUSES)) {
    return {
      bucket: createdThisMonth
        ? BUCKET.UNREACHED_THIS_MONTH
        : BUCKET.UNREACHED_OLDER,
    };
  }

  // In Process, Qualified, Future Prospect, Webinar, Low Budget… The spec's
  // six buckets do not name these, so they are reported, never silently
  // dropped.
  return { skip: SKIP.OFF_GUIDELINE, status };
};

// --- Within-bucket ordering ------------------------------------------------
const time = (v) => parseEspoDate(v)?.getTime() ?? 0;

const proposalRank = (lead) =>
  norm(lead?.status).includes("proposal shared") ? 0 : 1;

const COMPARATORS = {
  // Newest first — a 2-minute-old lead beats a 2-hour-old one.
  [BUCKET.NEW]: (a, b) => time(b.createdAt) - time(a.createdAt),

  // Earliest promise first — the person waiting longest is called first.
  [BUCKET.PROMISE]: (a, b) => time(a.cNextContact) - time(b.cNextContact),

  // Proposal Shared first, then oldest due.
  [BUCKET.HOT_THIS_MONTH]: (a, b) => {
    const p = proposalRank(a) - proposalRank(b);
    if (p) return p;
    return time(a.cNextContact) - time(b.cNextContact);
  },

  // Proposal Shared first, then newest month first.
  [BUCKET.HOT_OLDER]: (a, b) => {
    const p = proposalRank(a) - proposalRank(b);
    if (p) return p;
    return time(b.createdAt) - time(a.createdAt);
  },

  // Fewest attempts first, then oldest contact — spread effort evenly.
  [BUCKET.UNREACHED_THIS_MONTH]: (a, b) => {
    const t = attemptsOf(a) - attemptsOf(b);
    if (t) return t;
    return time(a.modifiedAt) - time(b.modifiedAt);
  },
  [BUCKET.UNREACHED_OLDER]: (a, b) => {
    const t = attemptsOf(a) - attemptsOf(b);
    if (t) return t;
    return time(a.modifiedAt) - time(b.modifiedAt);
  },
};

// --- Why this lead? --------------------------------------------------------
const minutesSince = (value, now) => {
  const d = parseEspoDate(value);
  if (!d) return null;
  return Math.max(0, Math.round((now - d) / 60000));
};

const humanGap = (mins) => {
  if (mins == null) return "";
  if (mins < 60) return `${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hr`;
  return `${Math.round(h / 24)} d`;
};

/**
 * The tag on the lead card. The caller cannot choose their next lead, so the
 * queue owes them a reason for every one it hands over — in the spec's own
 * phrasing: "Promised callback 4:00 PM", "New lead, 2 min old".
 */
export const reasonFor = (lead, bucket, now, options = {}) => {
  switch (bucket) {
    case BUCKET.NEW:
      return `New lead, ${humanGap(minutesSince(lead.createdAt, now))} old`;
    case BUCKET.PROMISE: {
      const d = parseEspoDate(lead.cNextContact);
      const late = minutesSince(lead.cNextContact, now);
      const at = d
        ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : "";
      if (isMissedPromise(lead, now, options)) {
        return `Missed promise ${at} — ${humanGap(late)} late`;
      }
      return late > 0
        ? `Promised callback ${at} — ${humanGap(late)} late`
        : `Promised callback ${at}`;
    }
    case BUCKET.HOT_THIS_MONTH:
    case BUCKET.HOT_OLDER: {
      const overdue = minutesSince(lead.cNextContact, now);
      return overdue
        ? `${lead.status} — due ${humanGap(overdue)} ago`
        : `${lead.status} — due now`;
    }
    default: {
      const n = attemptsOf(lead);
      return n
        ? `${lead.status} — attempt ${n + 1} of ${ladderSize({ ...DEFAULTS, ...options })}`
        : lead.status || "Unreached";
    }
  }
};

// --- Public API ------------------------------------------------------------
/**
 * Build the ordered queue.
 *
 *   queue           ordered leads, each with `_bucket`, `_reason`, `_missed`
 *   counts          waiting per bucket (the ladder chart)
 *   backlog         leads past the cutoff — the Cleanup drive
 *   tail            the same backlog leads, decorated, to serve after `queue`
 *   skipped         why every other lead did not make it
 *   promisesToday   promised callbacks falling on today, due yet or not
 *   missedPromises  promised callbacks past the 30-minute grace
 *   newWaiting      new leads nobody has called within the alert time
 *   stuck           hot leads past the stuck threshold
 */
export const buildQueue = (leads = [], now = new Date(), options = {}) => {
  const opts = { ...DEFAULTS, ...options };

  const byBucket = new Map();
  const backlog = [];
  const stuck = [];
  let promisesToday = 0;

  const skipped = {
    [SKIP.CLOSED]: 0,
    [SKIP.NOT_DUE]: 0,
    [SKIP.BACKLOG]: 0,
    [SKIP.OFF_GUIDELINE]: 0,
  };
  const offGuidelineStatuses = {};

  for (const lead of leads) {
    if (!lead) continue;

    // Counted across the whole set, not just the due queue: a promise for
    // 5 PM today is "due today" at 11 AM even though it is not callable yet.
    if (!isClosed(lead.status) && isPromisedCallback(lead)) {
      const d = parseEspoDate(lead.cNextContact);
      if (d && sameLocalDay(d, now)) promisesToday += 1;
    }
    if (!isClosed(lead.status) && isStuck(lead, now, opts)) stuck.push(lead);

    const result = bucketOf(lead, now, opts) || {};

    if (result.skip) {
      skipped[result.skip] = (skipped[result.skip] || 0) + 1;
      if (result.skip === SKIP.BACKLOG) backlog.push(lead);
      if (result.skip === SKIP.OFF_GUIDELINE) {
        const key = result.status || "No status";
        offGuidelineStatuses[key] = (offGuidelineStatuses[key] || 0) + 1;
      }
      continue;
    }

    const { bucket } = result;
    if (!bucket) continue;

    if (!byBucket.has(bucket)) byBucket.set(bucket, []);
    byBucket.get(bucket).push(lead);
  }

  const queue = [];
  const counts = {};
  let missedPromises = 0;
  const newWaiting = [];

  for (const bucket of Object.values(BUCKET).sort((a, b) => a - b)) {
    const rows = byBucket.get(bucket) || [];
    rows.sort(COMPARATORS[bucket]);
    counts[bucket] = rows.length;

    for (const lead of rows) {
      const missed = bucket === BUCKET.PROMISE && isMissedPromise(lead, now, opts);
      if (missed) missedPromises += 1;

      if (
        bucket === BUCKET.NEW &&
        attemptsOf(lead) === 0 &&
        minutesSince(lead.createdAt, now) > opts.newLeadAlertMin
      ) {
        newWaiting.push(lead);
      }

      queue.push({
        ...lead,
        _bucket: bucket,
        _reason: reasonFor(lead, bucket, now, opts),
        _missed: missed,
      });
    }
  }

  // The tail: backlog leads, served only after the whole queue. Youngest first
  // — a 95-day-old lead is likelier to pick up than a 400-day-old one.
  const tail = [...backlog]
    .sort((a, b) => time(b.createdAt) - time(a.createdAt))
    .map((lead) => {
      const created = parseEspoDate(lead.createdAt);
      const age = created ? Math.floor(daysBetween(now, created)) : null;
      return {
        ...lead,
        _bucket: BACKLOG_BUCKET,
        _backlog: true,
        _reason: age
          ? `Old lead · came in ${age} days ago · called after today's queue`
          : "Old lead · called after today's queue",
        _missed: false,
      };
    });

  return {
    queue,
    tail,
    counts,
    backlog,
    skipped,
    offGuidelineStatuses,
    promisesToday,
    missedPromises,
    newWaiting,
    stuck,
    examined: leads.length,
    total: queue.length,
  };
};
