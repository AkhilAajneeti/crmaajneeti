import React, { useEffect, useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import Icon from "components/AppIcon";

/**
 * Re-fetches what the Leads page shows — the list, the KPI cards and the
 * Lead Analysis data — without reloading the app. Filters, page and sort stay
 * as they are.
 *
 * The page never refreshes on its own (no timer, no refetch on tab focus), so
 * leads added by IVR / Facebook or changed by someone else only appear after
 * a click. This is that click, minus the cost of a full browser reload.
 */
const LEAD_QUERIES = [["leads"], ["lead-kpi-counts"], ["lead-analysis"]];

export const timeAgo = (ts, now = Date.now()) => {
  if (!ts) return null;
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} hr${h === 1 ? "" : "s"} ago`;
};

/** "Updated 3 min ago" — re-renders every 30 s so the age stays honest. */
export const UpdatedAgo = ({ at, className = "" }) => {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);
  const label = timeAgo(at);
  if (!label) return null;
  return <span className={className}>Updated {label}</span>;
};

// `bare` drops the button's own frame so it can sit inside a joined toolbar.
const FRAMED = "h-10 w-10 rounded-md border border-input bg-background";
const BARE = "h-full w-10 border-r border-input";

const RefreshLeadsButton = ({ bare = false }) => {
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: ["leads"] }) > 0;

  const refresh = () => {
    if (fetching) return;
    // Only the queries on screen refetch now; the rest are marked stale and
    // refetch when they are next shown.
    LEAD_QUERIES.forEach((queryKey) =>
      queryClient.invalidateQueries({ queryKey, exact: false }),
    );
  };

  return (
    <button
      type="button"
      onClick={refresh}
      disabled={fetching}
      title="Refresh leads"
      aria-label={fetching ? "Refreshing leads" : "Refresh leads"}
      className={`flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-wait disabled:opacity-70 ${bare ? BARE : FRAMED}`}
    >
      <Icon name="RefreshCw" size={16} className={fetching ? "animate-spin" : ""} />
    </button>
  );
};

export default RefreshLeadsButton;
