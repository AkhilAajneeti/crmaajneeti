import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import Icon from "components/AppIcon";
import {
  BUCKET,
  BUCKET_META,
  DEFAULTS,
  buildQueue,
  parseEspoDate,
  startOfLocalDay,
} from "../utils/queueEngine";
import {
  fetchCalls,
  isSkipRow,
  summariseActivity,
} from "../services/callingList.service";

/**
 * Manager view — the spec's "one row per caller, for today / week / month".
 *
 * Each row carries the spec's metrics (dials vs target, connected, skips with
 * reasons, time to first call on new leads, missed promises) AND the shape of
 * that caller's queue. The two belong together: a low dial count means
 * something different when the queue behind it is empty than when it is full
 * of untouched new leads.
 *
 * Queue bars are drawn to ONE scale — the busiest caller — so they are
 * comparable down the column. Scaling each row to its own total would make
 * everyone look equally busy, which is the one thing this view must not do.
 */

const PERIODS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

const OVERDUE_BANDS = [
  { key: "today", label: "Due today", max: 1, tone: "#34D399" },
  { key: "week", label: "1-7 days", max: 7, tone: "#FBBF24" },
  { key: "month", label: "8-30 days", max: 30, tone: "#FB923C" },
  { key: "old", label: "30+ days", max: Infinity, tone: "#F87171" },
];

const UNASSIGNED = "Unassigned";

const periodStart = (id, now = new Date()) => {
  const today = startOfLocalDay(now);
  if (id === "today") return today;
  if (id === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  // Week starts Monday.
  const back = (today.getDay() + 6) % 7;
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
};

/** Calling days from `from` up to and including today — the target's multiplier. */
const workDaysSince = (from, now = new Date()) => {
  let n = 0;
  const end = startOfLocalDay(now);
  for (let d = new Date(from); d <= end; d.setDate(d.getDate() + 1)) {
    if (DEFAULTS.workDays.includes(d.getDay())) n += 1;
  }
  return n;
};

const duration = (ms) => {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const hr = min / 60;
  if (hr < 24) return `${hr < 10 ? hr.toFixed(1) : Math.round(hr)} hr`;
  return `${Math.round(hr / 24)} d`;
};

const Alert = ({ icon, tone, count, label, hint, children }) => (
  <div
    className={`rounded-2xl border p-4 ${
      count
        ? tone
        : "border-border bg-card"
    }`}
  >
    <div className="flex items-center gap-2">
      <Icon name={icon} size={15} className={count ? "" : "text-muted-foreground"} />
      <span className="text-2xl font-bold tabular-nums">{count}</span>
    </div>
    <p className={`mt-1 text-[12.5px] font-medium ${count ? "" : "text-foreground"}`}>
      {label}
    </p>
    <p className={`text-[11px] ${count ? "opacity-80" : "text-muted-foreground"}`}>
      {hint}
    </p>
    {children}
  </div>
);

const TeamQueueView = ({ leads = [], onOpenLead }) => {
  const reduceMotion = useReducedMotion();
  const [period, setPeriod] = useState("today");
  const [showStuck, setShowStuck] = useState(false);

  const since = useMemo(() => periodStart(period), [period]);

  const {
    data: calls = { rows: [], truncated: false },
    isLoading: callsLoading,
    isError: callsError,
  } = useQuery({
    queryKey: ["calling-team-calls", period, since.toISOString()],
    queryFn: () => fetchCalls({ since }),
    staleTime: 60 * 1000,
  });

  const model = useMemo(() => {
    const now = new Date();

    // --- Queue state, per lead owner ---------------------------------------
    const leadsByOwner = new Map();
    for (const lead of leads) {
      const key = lead?.assignedUserName || UNASSIGNED;
      if (!leadsByOwner.has(key)) leadsByOwner.set(key, []);
      leadsByOwner.get(key).push(lead);
    }

    const team = buildQueue(leads, now);

    // --- Activity, per caller ---------------------------------------------
    const rowsByCaller = new Map();
    for (const row of calls.rows) {
      const key = row?.assignedUserName || UNASSIGNED;
      if (!rowsByCaller.has(key)) rowsByCaller.set(key, []);
      rowsByCaller.get(key).push(row);
    }

    // --- Time to first call on new leads -----------------------------------
    // For leads created in the period: the gap from arrival to the first
    // dial. A lead nobody has dialled yet counts its wait SO FAR — leaving it
    // out would reward exactly the slowness this metric exists to catch.
    const firstCallAt = new Map();
    for (const row of calls.rows) {
      if (isSkipRow(row) || !row?.parentId) continue;
      const at = parseEspoDate(row.dateStart);
      const prev = firstCallAt.get(row.parentId);
      if (at && (!prev || at < prev)) firstCallAt.set(row.parentId, at);
    }

    const firstCall = new Map();
    for (const lead of leads) {
      const created = parseEspoDate(lead?.createdAt);
      if (!created || created < since) continue;
      const end = firstCallAt.get(lead.id) || now;
      const key = lead?.assignedUserName || UNASSIGNED;
      const acc = firstCall.get(key) || { sum: 0, n: 0 };
      acc.sum += Math.max(0, end - created);
      acc.n += 1;
      firstCall.set(key, acc);
    }

    // --- Rows ----------------------------------------------------------------
    const names = new Set([...leadsByOwner.keys(), ...rowsByCaller.keys()]);
    const target = DEFAULTS.dailyTarget * workDaysSince(since, now);

    const rows = [...names].map((name) => {
      const own = leadsByOwner.get(name) || [];
      const q = buildQueue(own, now);
      const activity = summariseActivity(rowsByCaller.get(name) || []);
      const fc = firstCall.get(name);
      const topSkip = Object.entries(activity.skipReasons).sort((a, b) => b[1] - a[1])[0];

      return {
        name,
        ...activity,
        target,
        topSkip,
        firstCallAvg: fc ? fc.sum / fc.n : null,
        firstCallN: fc?.n || 0,
        missed: q.missedPromises,
        counts: q.counts,
        queued: q.total,
      };
    });

    // Most work waiting first — the row a manager needs is the deepest queue.
    rows.sort((a, b) => b.queued - a.queued || b.dialled - a.dialled);

    // --- Overdue distribution -------------------------------------------------
    const bands = Object.fromEntries(OVERDUE_BANDS.map((b) => [b.key, 0]));
    for (const lead of leads) {
      const due = parseEspoDate(lead?.cNextContact);
      if (!due || due > now) continue;
      const days = (now - due) / 86400000;
      const band = OVERDUE_BANDS.find((b) => days <= b.max);
      if (band) bands[band.key] += 1;
    }

    return {
      rows,
      bands,
      target,
      newWaiting: team.newWaiting,
      missedPromises: team.missedPromises,
      stuck: team.stuck,
      totalQueued: team.total,
      counts: team.counts,
    };
  }, [leads, calls, since]);

  const maxQueued = Math.max(1, ...model.rows.map((r) => r.queued));
  const bandTotal = Math.max(
    1,
    OVERDUE_BANDS.reduce((sum, b) => sum + model.bands[b.key], 0),
  );

  if (!model.rows.length) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <Icon name="Users" size={26} className="mx-auto mb-3 text-muted-foreground" />
        <p className="font-medium text-foreground">No callers to show</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* --- What needs a manager right now --------------------------------- */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Alert
          icon="Zap"
          tone="border-destructive/30 bg-destructive/10 text-destructive"
          count={model.newWaiting.length}
          label={`New leads waiting over ${DEFAULTS.newLeadAlertMin} min`}
          hint="Spec target: first call within 5-10 min"
        />
        <Alert
          icon="AlarmClockOff"
          tone="border-amber-300/50 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
          count={model.missedPromises}
          label="Missed promises"
          hint={`Callback not dialled within ${DEFAULTS.missedPromiseGraceMin} min`}
        />
        <Alert
          icon="Hourglass"
          tone="border-violet-300/50 bg-violet-50 text-violet-800 dark:border-violet-500/25 dark:bg-violet-500/10 dark:text-violet-200"
          count={model.stuck.length}
          label={`Stuck in Interested · ${DEFAULTS.stuckDays}+ days`}
          hint="Needs your close / drop decision"
        >
          {model.stuck.length > 0 && (
            <button
              type="button"
              onClick={() => setShowStuck((v) => !v)}
              className="mt-2 text-[11.5px] font-semibold underline underline-offset-2"
            >
              {showStuck ? "Hide list" : "Review list"}
            </button>
          )}
        </Alert>
      </div>

      {showStuck && model.stuck.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <ul className="max-h-72 divide-y divide-border overflow-y-auto">
            {model.stuck
              .slice()
              .sort((a, b) => (parseEspoDate(a.createdAt) || 0) - (parseEspoDate(b.createdAt) || 0))
              .map((lead) => {
                const age = Math.round(
                  (Date.now() - (parseEspoDate(lead.createdAt)?.getTime() || Date.now())) / 86400000,
                );
                return (
                  <li key={lead.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-foreground">
                        {lead.name || "Unnamed lead"}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {lead.status} · {lead.assignedUserName || UNASSIGNED} · {age} days
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLead?.(lead.id)}
                      className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-muted"
                    >
                      Open
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      )}

      {/* --- Per-caller table ------------------------------------------------ */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold text-foreground">By caller</h3>
          <div className="flex rounded-full border border-border p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                aria-pressed={period === p.id}
                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                  period === p.id
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {callsError && (
          <p className="border-b border-border bg-destructive/5 px-5 py-2 text-[12px] text-destructive">
            Could not load call history — activity columns are empty, queue
            columns are still current.
          </p>
        )}
        {calls.truncated && (
          <p className="border-b border-border bg-amber-50 px-5 py-2 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            More calls than can be loaded at once — counts cover the most recent
            2,000. Pick a shorter period for exact numbers.
          </p>
        )}

        <ul className="divide-y divide-border">
          {model.rows.map((row) => {
            const pct = row.target ? Math.min(100, (row.dialled / row.target) * 100) : 0;
            const rate = row.dialled ? Math.round((row.connected / row.dialled) * 100) : null;

            return (
              <li key={row.name} className="px-4 py-4 sm:px-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {row.name}
                  </span>
                  <span className="text-[11.5px] text-muted-foreground">
                    <span className="font-semibold tabular-nums text-foreground">{row.queued}</span>{" "}
                    in queue
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
                  {/* Dials vs target */}
                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                      Dials vs target
                    </p>
                    <p className="text-[13px] font-semibold tabular-nums text-foreground">
                      {callsLoading ? "…" : row.dialled}
                      <span className="font-normal text-muted-foreground"> / {row.target || "—"}</span>
                    </p>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                      Connected
                    </p>
                    <p className="text-[13px] font-semibold tabular-nums text-foreground">
                      {callsLoading ? "…" : row.connected}
                      {rate != null && (
                        <span className="font-normal text-muted-foreground"> · {rate}%</span>
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                      Skips
                    </p>
                    <p
                      className={`text-[13px] font-semibold tabular-nums ${
                        row.skipped ? "text-amber-600 dark:text-amber-300" : "text-foreground"
                      }`}
                      title={Object.entries(row.skipReasons)
                        .map(([r, n]) => `${r}: ${n}`)
                        .join("\n")}
                    >
                      {callsLoading ? "…" : row.skipped}
                    </p>
                    {row.topSkip && (
                      <p className="truncate text-[10.5px] text-muted-foreground">
                        mostly {row.topSkip[0].toLowerCase()}
                      </p>
                    )}
                  </div>

                  <div>
                    <p
                      className="text-[10.5px] uppercase tracking-wide text-muted-foreground"
                      title="Average time from a lead arriving to its first dial. Leads not dialled yet count their wait so far."
                    >
                      1st call, new
                    </p>
                    <p className="text-[13px] font-semibold tabular-nums text-foreground">
                      {row.firstCallN ? duration(row.firstCallAvg) : "—"}
                    </p>
                    {row.firstCallN > 0 && (
                      <p className="text-[10.5px] text-muted-foreground">
                        {row.firstCallN} lead{row.firstCallN === 1 ? "" : "s"}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
                      Missed promises
                    </p>
                    <p
                      className={`text-[13px] font-semibold tabular-nums ${
                        row.missed ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {row.missed}
                    </p>
                  </div>
                </div>

                {/* Queue shape, one shared scale. */}
                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-muted">
                  {Object.values(BUCKET)
                    .sort((a, b) => a - b)
                    .map((bucket) => {
                      const n = row.counts[bucket] || 0;
                      if (!n) return null;
                      return (
                        <motion.div
                          key={bucket}
                          className="h-full"
                          style={{ backgroundColor: BUCKET_META[bucket].tone }}
                          initial={reduceMotion ? false : { width: 0 }}
                          animate={{ width: `${(n / maxQueued) * 100}%` }}
                          transition={{ duration: reduceMotion ? 0 : 0.5 }}
                          title={`${BUCKET_META[bucket].label} (${BUCKET_META[bucket].hint}): ${n}`}
                        />
                      );
                    })}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-border px-4 py-3 sm:px-5">
          {Object.values(BUCKET)
            .sort((a, b) => a - b)
            .map((bucket) => (
              <span
                key={bucket}
                className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: BUCKET_META[bucket].tone }}
                />
                {bucket}. {BUCKET_META[bucket].label}
                <span className="tabular-nums">({model.counts[bucket] || 0})</span>
              </span>
            ))}
        </div>
      </div>

      {/* --- How far behind ---------------------------------------------------- */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">How overdue the work is</h3>
          <span className="text-xs text-muted-foreground">
            <span className="font-semibold tabular-nums text-foreground">{bandTotal}</span>{" "}
            scheduled calls past due
          </span>
        </div>

        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
          {OVERDUE_BANDS.map((band) => {
            const pct = (model.bands[band.key] / bandTotal) * 100;
            if (!pct) return null;
            return (
              <motion.div
                key={band.key}
                className="h-full"
                style={{ backgroundColor: band.tone }}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.6 }}
                title={`${band.label}: ${model.bands[band.key]}`}
              />
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {OVERDUE_BANDS.map((band) => (
            <span key={band.key} className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: band.tone }}
              />
              {band.label}
              <span className="font-semibold tabular-nums text-foreground">
                {model.bands[band.key]}
              </span>
            </span>
          ))}
        </div>
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        Not shown yet: talk time (needs the dialer) and status moves to Proposal
        Shared / Converted / Not interested (needs the lead audit log on the
        backend).
      </p>
    </div>
  );
};

export default TeamQueueView;
