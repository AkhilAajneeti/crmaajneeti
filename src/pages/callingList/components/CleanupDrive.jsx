import React, { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "components/AppIcon";
import { getStatusTheme } from "utils/leadStatus";
import { useUsers } from "hooks/useUsers";
import { parseEspoDate } from "../utils/queueEngine";
import { CLEANUP_PAGE, fetchCleanupPage } from "../services/callingList.service";

/**
 * The Cleanup drive.
 *
 * Spec: "Leads older than the backlog cutoff stay out of the daily queue and
 * go to a separate Cleanup drive list that a manager opens on purpose."
 *
 * Split into two windows so there is somewhere to start:
 *   3–6 months  — still worth a revival call or a WhatsApp; opens by default
 *   6–12 months — mostly cold; quick triage
 *
 * Built to be cheap on the server: only the open tab loads, 50 leads at a
 * time, with the window, owner and search applied by the server. Pages stay
 * cached for five minutes, so switching tabs back and forth costs nothing.
 */
const WINDOWS = [
  {
    key: "q2",
    label: "3–6 months",
    fromDays: 90,
    toDays: 180,
    hint: "Still worth saving — a revival call or a WhatsApp. If it is alive, set a next call date and it is back in the queue.",
  },
  {
    key: "h2",
    label: "6–12 months",
    fromDays: 180,
    toDays: 365,
    hint: "Mostly cold. Revive the few that are worth it; close the rest.",
  },
  {
    // Not part of the daily queue: parked for later, so reviewed here
    // whatever their age.
    key: "fp",
    label: "Future Prospect",
    status: "Future Prospect",
    hint: "Parked for later. Check in from time to time — when one is ready, set a next call date and a hot status to bring it into the queue.",
  },
];
const ALL = "";

const ageDays = (lead, now) => {
  const d = parseEspoDate(lead?.createdAt);
  return d ? Math.floor((now - d) / 86400000) : null;
};

const shortDate = (value) => {
  const d = parseEspoDate(value);
  return d
    ? d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })
    : "—";
};

const monthKey = (value) => {
  const d = parseEspoDate(value);
  return d ? d.toLocaleDateString([], { month: "long", year: "numeric" }) : "Unknown";
};

/** Waits for typing to pause, so a search is one request, not one per key. */
const useDebounced = (value, ms) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};

const CleanupDrive = ({ onOpenLead }) => {
  const [tab, setTab] = useState(WINDOWS[0].key);
  const [owner, setOwner] = useState(ALL);
  const [typed, setTyped] = useState("");
  const search = useDebounced(typed.trim(), 400);
  const queryClient = useQueryClient();

  const win = WINDOWS.find((w) => w.key === tab);
  const now = useMemo(() => new Date(), []);

  // Already cached app-wide — no extra request for the owner list.
  const { data: usersData } = useUsers();
  const users = useMemo(
    () =>
      (usersData?.list || [])
        .filter((u) => u?.isActive !== false)
        .sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [usersData],
  );

  const keyFor = (w) => ["calling-cleanup", w.key, owner, search];

  const { data, isLoading, isError, isFetchingNextPage, fetchNextPage, hasNextPage, refetch } =
    useInfiniteQuery({
      queryKey: keyFor(win),
      queryFn: ({ pageParam }) =>
        fetchCleanupPage({
          fromDays: win.fromDays,
          toDays: win.toDays,
          status: win.status,
          ownerId: owner || null,
          search,
          offset: pageParam,
        }),
      initialPageParam: 0,
      getNextPageParam: (last, pages) => {
        const loaded = pages.reduce((n, p) => n + p.list.length, 0);
        return loaded < last.total ? loaded : undefined;
      },
      staleTime: 5 * 60 * 1000,
    });

  const leads = useMemo(() => (data?.pages || []).flatMap((p) => p.list), [data]);
  const total = data?.pages?.[0]?.total ?? null;

  // A tab's count is shown only once that tab has been loaded — counting the
  // other window up front would cost a request nobody asked for.
  const countFor = (w) => {
    if (w.key === tab) return total;
    return queryClient.getQueryData(keyFor(w))?.pages?.[0]?.total ?? null;
  };

  // Newest first, grouped by the month the lead came in.
  const groups = useMemo(() => {
    const out = [];
    for (const lead of leads) {
      const m = monthKey(lead.createdAt);
      if (!out.length || out[out.length - 1].month !== m) out.push({ month: m, leads: [] });
      out[out.length - 1].leads.push(lead);
    }
    return out;
  }, [leads]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Icon name="Archive" size={16} className="text-amber-500" />
          Cleanup drive
        </h2>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
          Leads kept out of the daily queue — open leads older than 90 days, and
          Future Prospects. Decide for each one: call it again, reassign it, or
          close it.
        </p>

        {/* Windows */}
        <div className="mt-4 flex rounded-xl bg-muted p-1" role="tablist">
          {WINDOWS.map((w) => {
            const n = countFor(w);
            const active = w.key === tab;
            return (
              <button
                key={w.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(w.key)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition-all ${
                  active
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {w.label}
                {n != null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                      active ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-background"
                    }`}
                  >
                    {n.toLocaleString("en-IN")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[12px] text-muted-foreground">{win.hint}</p>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Icon
              name="Search"
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Search name or phone"
              className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <select
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            aria-label="Filter by owner"
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value={ALL}>All owners</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-[11.5px] text-muted-foreground sm:px-5">
          <span>Newest first</span>
          {total != null && (
            <span className="tabular-nums">
              {leads.length.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-wrap items-center justify-center gap-3 px-5 py-8 text-sm text-destructive">
            <Icon name="AlertTriangle" size={16} />
            Could not load these leads.
            <button type="button" onClick={() => refetch()} className="font-semibold underline">
              Try again
            </button>
          </div>
        ) : leads.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
              <Icon name="CheckCircle2" size={22} />
            </span>
            <p className="text-sm font-medium text-foreground">
              {search || owner
                ? "No leads match."
                : win.status
                  ? `No ${win.label} leads right now.`
                  : `Nothing open from ${win.label} ago.`}
            </p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.month}>
              <h3 className="sticky top-0 z-[1] border-b border-border bg-muted/80 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur sm:px-5">
                {g.month} · <span className="tabular-nums">{g.leads.length}</span>
              </h3>
              <ul className="divide-y divide-border">
                {g.leads.map((lead) => {
                  const age = ageDays(lead, now);
                  const phone = String(lead.phoneNumber || "").replace(/\D/g, "");
                  return (
                    <li key={lead.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {lead.name || "Unnamed lead"}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${getStatusTheme(lead.status).pill}`}
                          >
                            {lead.status || "No status"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {lead.assignedUserName || "Unassigned"} · created{" "}
                          {shortDate(lead.createdAt)} · last touched {shortDate(lead.modifiedAt)}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 text-right text-[12px] font-semibold tabular-nums ${
                          age > 180 ? "text-destructive" : "text-amber-600 dark:text-amber-300"
                        }`}
                      >
                        {age ?? "—"}
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          days
                        </span>
                      </span>

                      {phone && (
                        <a
                          href={`tel:${phone}`}
                          aria-label={`Call ${lead.name || "lead"}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Icon name="Phone" size={15} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenLead?.(lead.id)}
                        className="shrink-0 rounded-lg border border-border px-2.5 py-2 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        Open
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}

        {hasNextPage && (
          <button
            type="button"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="w-full border-t border-border py-3 text-[12.5px] font-medium text-primary transition-colors hover:bg-muted disabled:opacity-60"
          >
            {isFetchingNextPage
              ? "Loading…"
              : `Show ${Math.min(CLEANUP_PAGE, (total || 0) - leads.length)} more`}
          </button>
        )}
      </div>
    </div>
  );
};

export default CleanupDrive;
