import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Icon from "components/AppIcon";
import { LEAD_STATUS_OPTIONS } from "utils/leadStatus";
import { fetchLeadCounts, fetchLeadsForAnalysis, MAX_LEADS } from "./leadAnalysis.service";
import { analyseLeads, buildInsights, statusValuesOf } from "./leadAnalysis.utils";
import { Insights, Kpi, PanelBoundary, fmt, stagger } from "./ui";
import CardRowSnow from "components/CardSnow";

/**
 * KPI cards + insights, always shown above the Leads filters.
 *
 * Two sources, on purpose:
 *  - The five KPI numbers and the "lost or junk" / "never worked" insights
 *    are EXACT server counts (one tiny maxSize=1 request each) over every
 *    lead matching the filters — 13,000 leads cost the same as 13.
 *  - "Best source" and "Top performer" need the leads themselves, grouped.
 *    Those come from the newest 2,000 (the same cached dataset the Lead
 *    Analysis drop-down uses), fetched only after the counts are in, so the
 *    table and the numbers are never waiting on it.
 */

// Exact status values per stage, derived from the CRM's status list so a new
// status lands in the right card without anyone editing this file.
const STAGE_STATUSES = {
  hot: statusValuesOf("hot", LEAD_STATUS_OPTIONS),
  converted: statusValuesOf("converted", LEAD_STATUS_OPTIONS),
  new: statusValuesOf("new", LEAD_STATUS_OPTIONS),
  junk: statusValuesOf("junk", LEAD_STATUS_OPTIONS),
  lost: statusValuesOf("lost", LEAD_STATUS_OPTIONS),
};

const share = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

const KpiSkeleton = () => (
  <div className="h-[132px] animate-pulse rounded-2xl border border-border bg-muted/60" />
);

const StripBody = ({ filters }) => {
  const counts = useQuery({
    queryKey: ["lead-kpi-counts", filters],
    queryFn: () => fetchLeadCounts(filters, STAGE_STATUSES),
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });

  // Same key + function as the drop-down: opening Lead Analysis afterwards
  // reuses this data instead of downloading it again.
  const sample = useQuery({
    queryKey: ["lead-analysis", filters],
    queryFn: () => fetchLeadsForAnalysis(filters),
    staleTime: 2 * 60 * 1000,
    retry: 1,
    enabled: !counts.isLoading,
  });

  const c = counts.data;
  const insights = useMemo(() => {
    if (!c) return [];
    const result = analyseLeads(sample.data?.rows || []);
    return buildInsights(result, { exact: c });
  }, [c, sample.data]);

  if (counts.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        <Icon name="AlertTriangle" size={16} />
        Lead numbers could not load.
        <button type="button" onClick={() => counts.refetch()} className="font-semibold underline">
          Try again
        </button>
      </div>
    );
  }

  const workable = c ? c.total - c.junk : 0;
  const waitingOnSample = Boolean(c) && sample.isLoading;

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-3">
      <motion.div variants={stagger} className="relative grid grid-cols-2 gap-3 lg:grid-cols-5">
        {/* Winter only: snow falls onto the cards and slowly settles on
            their top edges, like the header's. */}
        <CardRowSnow active={Boolean(c)} />
        {!c ? (
          Array.from({ length: 5 }).map((_, i) => <KpiSkeleton key={i} />)
        ) : (
          <>
            <Kpi icon="Users" label="Leads" value={fmt(c.total)} sub="Matching your filters" color="#6366F1" />
            <Kpi
              icon="Flame"
              label="Hot"
              value={fmt(c.hot)}
              sub={`${share(c.hot, c.total)}% of leads`}
              color="#10B981"
              share={share(c.hot, c.total)}
            />
            <Kpi
              icon="CheckCircle2"
              label="Converted"
              value={fmt(c.converted)}
              sub={`${share(c.converted, workable)}% conversion`}
              color="#15803D"
              share={share(c.converted, workable)}
            />
            <Kpi
              icon="Inbox"
              label="Not worked"
              value={fmt(c.new)}
              sub="Still New"
              color="#3B82F6"
              share={share(c.new, c.total)}
            />
            <Kpi
              icon="Trash2"
              label="Junk"
              value={fmt(c.junk)}
              sub={`${share(c.junk, c.total)}% bad data`}
              color="#64748B"
              share={share(c.junk, c.total)}
            />
          </>
        )}
      </motion.div>

      {c && (
        <Insights
          items={insights}
          placeholders={waitingOnSample ? Math.max(0, 4 - insights.length) : 0}
        />
      )}

      {sample.data?.capped && (
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
          <Icon name="Info" size={12} />
          Cards are exact for all {fmt(c?.total)} leads. Best source and top performer are
          read from the newest {fmt(MAX_LEADS)}.
        </p>
      )}
    </motion.div>
  );
};

const LeadInsightsStrip = ({ filters }) => (
  <div className="mb-6">
    <PanelBoundary>
      <StripBody filters={filters} />
    </PanelBoundary>
  </div>
);

export default LeadInsightsStrip;
