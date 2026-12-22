import React, { useMemo, useState } from "react";
import Icon from "components/AppIcon";
import { getStatusTheme } from "utils/leadStatus";
import { DEFAULTS, parseEspoDate } from "../utils/queueEngine";

/**
 * The Cleanup drive.
 *
 * Spec: "Leads older than the backlog cutoff stay out of the daily queue and
 * go to a separate Cleanup drive list that a manager opens on purpose."
 *
 * "On purpose" is the design brief. These leads are not work for today — they
 * are a decision waiting to be made, usually "close it". So this is a list to
 * triage, sorted by the question a manager is answering (what is oldest, and
 * whose is it), not a second queue to dial through.
 */
const PAGE = 50;
const ALL = "__all__";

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

const CleanupDrive = ({ backlog = [], onOpenLead }) => {
  const [owner, setOwner] = useState(ALL);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  const now = useMemo(() => new Date(), []);

  const owners = useMemo(() => {
    const tally = new Map();
    for (const lead of backlog) {
      const key = lead?.assignedUserName || "Unassigned";
      tally.set(key, (tally.get(key) || 0) + 1);
    }
    return [...tally.entries()].sort((a, b) => b[1] - a[1]);
  }, [backlog]);

  const byStatus = useMemo(() => {
    const tally = {};
    for (const lead of backlog) {
      const key = lead?.status || "No status";
      tally[key] = (tally[key] || 0) + 1;
    }
    return Object.entries(tally).sort((a, b) => b[1] - a[1]);
  }, [backlog]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return backlog
      .filter((l) => owner === ALL || (l?.assignedUserName || "Unassigned") === owner)
      .filter(
        (l) =>
          !q ||
          String(l?.name || "").toLowerCase().includes(q) ||
          String(l?.phoneNumber || "").includes(q),
      )
      .sort(
        (a, b) =>
          (parseEspoDate(a.createdAt)?.getTime() || 0) -
          (parseEspoDate(b.createdAt)?.getTime() || 0),
      );
  }, [backlog, owner, query]);

  if (!backlog.length) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
          <Icon name="CheckCircle2" size={26} />
        </span>
        <h2 className="text-lg font-semibold text-foreground">Nothing to clean up</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          No open leads are older than {DEFAULTS.backlogCutoffDays} days.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Icon name="Archive" size={16} className="text-amber-500" />
              Cleanup drive
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              <strong className="tabular-nums text-foreground">{backlog.length}</strong>{" "}
              open leads older than {DEFAULTS.backlogCutoffDays} days. Kept out of
              the daily queue — decide whether to call, reassign or close each one.
            </p>
          </div>
        </div>

        {/* What the backlog is made of. Usually one or two statuses dominate,
            and that tells the manager what kind of drive this is. */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {byStatus.slice(0, 8).map(([status, n]) => (
            <span
              key={status}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${getStatusTheme(status).pill}`}
            >
              {status} · <span className="tabular-nums">{n}</span>
            </span>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Icon
              name="Search"
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE);
              }}
              placeholder="Search name or phone"
              className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <select
            value={owner}
            onChange={(e) => {
              setOwner(e.target.value);
              setShown(PAGE);
            }}
            aria-label="Filter by owner"
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value={ALL}>All owners ({backlog.length})</option>
            {owners.map(([name, n]) => (
              <option key={name} value={name}>
                {name} ({n})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-[11.5px] text-muted-foreground sm:px-5">
          <span>Oldest first</span>
          <span className="tabular-nums">
            {Math.min(shown, rows.length)} of {rows.length}
          </span>
        </div>

        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            No leads match.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.slice(0, shown).map((lead) => {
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
        )}

        {rows.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="w-full border-t border-border py-3 text-[12.5px] font-medium text-primary transition-colors hover:bg-muted"
          >
            Show {Math.min(PAGE, rows.length - shown)} more
          </button>
        )}
      </div>
    </div>
  );
};

export default CleanupDrive;
