import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import Icon from "components/AppIcon";
import { fetchLeadsForAnalysis, MAX_LEADS } from "./leadAnalysis.service";
import { analyseLeads, STAGES, OTHER_STAGE } from "./leadAnalysis.utils";

/**
 * Lead Analysis — the drop-down panel on the Leads page.
 *
 * Self-contained on purpose: its own fetch, its own grouping, its own error
 * boundary. Nothing here reads or writes the table's state, so a failure in
 * the analysis can only ever break the analysis, never the Leads list.
 */

const fmt = (n) => Number(n || 0).toLocaleString("en-IN");
const STAGE_LIST = [...STAGES, OTHER_STAGE];
const SECTOR_COLORS = [
  "#6366F1", "#10B981", "#F59E0B", "#EC4899", "#06B6D4",
  "#8B5CF6", "#EF4444", "#84CC16", "#94A3B8",
];

// --- Error boundary --------------------------------------------------------
// Local, not the app-wide one: that one replaces the whole screen. Here a
// crash shows a small message inside the panel and the Leads page carries on.
class PanelBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Lead Analysis crashed:", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <Icon name="AlertTriangle" size={16} />
          Lead Analysis could not be shown. The Leads list below is not affected.
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Small pieces ------------------------------------------------------------
const Card = ({ icon, title, subtitle, right, children }) => (
  <section className="min-w-0 rounded-xl border border-border bg-background p-4">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Icon name={icon} size={15} className="text-primary" />
          {title}
        </h3>
        {subtitle && (
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {right}
    </div>
    {children}
  </section>
);

const Kpi = ({ label, value, sub, tone }) => (
  <div className="rounded-xl border border-border bg-background px-3.5 py-3">
    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </p>
    <p className="mt-1 text-xl font-bold tabular-nums" style={{ color: tone }}>
      {value}
    </p>
    {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
  </div>
);

const ShowMore = ({ shown, total, onToggle, expanded }) =>
  total > shown || expanded ? (
    <button
      type="button"
      onClick={onToggle}
      className="mt-2 text-[12px] font-medium text-primary hover:underline"
    >
      {expanded ? "Show less" : `Show all ${total}`}
    </button>
  ) : null;

/** One horizontal bar split into the seven stages. */
const StageBar = ({ stages, total, widthPct = 100 }) => (
  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
    <div className="flex h-full" style={{ width: `${widthPct}%` }}>
      {STAGE_LIST.map((s) =>
        stages[s.key] ? (
          <div
            key={s.key}
            title={`${s.label}: ${stages[s.key]}`}
            style={{
              width: `${(stages[s.key] / total) * 100}%`,
              backgroundColor: s.color,
            }}
          />
        ) : null,
      )}
    </div>
  </div>
);

const StageLegend = () => (
  <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1">
    {STAGES.map((s) => (
      <span key={s.key} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
        {s.label}
      </span>
    ))}
  </div>
);

// --- Sections ----------------------------------------------------------------
const Funnel = ({ funnel, total }) => {
  const max = Math.max(1, ...funnel.map((s) => s.count));
  return (
    <Card
      icon="Layers"
      title="Status funnel"
      subtitle="Every status folded into 7 stages — where are leads sitting?"
    >
      <div className="space-y-2.5">
        {funnel.map((s) => (
          <div key={s.key} title={s.hint}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="flex items-center gap-2 font-medium text-foreground">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className="tabular-nums text-muted-foreground">
                <strong className="text-foreground">{fmt(s.count)}</strong> · {s.share}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full rounded-full"
                style={{ backgroundColor: s.color }}
                initial={{ width: 0 }}
                animate={{ width: `${(s.count / max) * 100}%` }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              />
            </div>
            {s.breakdown.length > 1 && (
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {s.breakdown.map(([name, n]) => `${name} ${fmt(n)}`).join(" · ")}
              </p>
            )}
          </div>
        ))}
      </div>
      {total === 0 && (
        <p className="text-sm text-muted-foreground">No leads match these filters.</p>
      )}
    </Card>
  );
};

const UsersSection = ({ users }) => {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? users : users.slice(0, 8);
  const max = Math.max(1, ...users.map((u) => u.total));

  return (
    <Card
      icon="Users"
      title="Leads by user"
      subtitle="How each person's leads are moving. Conversion leaves junk out."
    >
      <StageLegend />
      <div className="space-y-3">
        {shown.map((u) => (
          <div key={u.key}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="min-w-0 truncate font-medium text-foreground">{u.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {fmt(u.total)} leads · <span className="text-emerald-600 dark:text-emerald-400">{u.hot} hot</span>
                {" · "}
                <strong className="text-foreground">{u.conversion}%</strong> conv.
              </span>
            </div>
            <StageBar stages={u.stages} total={u.total} widthPct={(u.total / max) * 100} />
          </div>
        ))}
      </div>
      <ShowMore
        shown={8}
        total={users.length}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
      />
    </Card>
  );
};

const SourceSection = ({ sources, campaigns, hasCampaign }) => {
  const [tab, setTab] = useState("source");
  const [expanded, setExpanded] = useState(false);
  const rows = tab === "source" ? sources : campaigns;
  const shown = expanded ? rows : rows.slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => r.total));

  const tabs = (
    <div className="flex rounded-lg border border-border p-0.5 text-[12px]">
      {[
        ["source", "Source"],
        ["campaign", "Campaign"],
      ].map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            setTab(id);
            setExpanded(false);
          }}
          className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
            tab === id
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <Card
      icon="Megaphone"
      title="Where leads come from"
      subtitle="Volume vs quality — a big source with low conversion is a cost, not a win."
      right={tabs}
    >
      {tab === "campaign" && !hasCampaign ? (
        <p className="text-sm text-muted-foreground">
          Campaign is not available on leads in this CRM.
        </p>
      ) : (
        <>
          <div className="mb-1.5 grid grid-cols-[1fr_auto_auto] gap-3 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>{tab === "source" ? "Source" : "Campaign"}</span>
            <span className="w-14 text-right">Hot+</span>
            <span className="w-14 text-right">Conv.</span>
          </div>
          <div className="space-y-2.5">
            {shown.map((r) => (
              <div key={r.key}>
                <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-3 text-[12.5px]">
                  <span className="min-w-0 truncate text-foreground">
                    <span className="font-medium">{r.label}</span>{" "}
                    <span className="tabular-nums text-muted-foreground">· {fmt(r.total)}</span>
                  </span>
                  <span className="w-14 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                    {r.hotRate}%
                  </span>
                  <span className="w-14 text-right font-semibold tabular-nums text-foreground">
                    {r.conversion}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${(r.total / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <ShowMore
            shown={8}
            total={rows.length}
            expanded={expanded}
            onToggle={() => setExpanded((v) => !v)}
          />
          <p className="mt-3 text-[11px] text-muted-foreground">
            Hot+ = hot or converted. Both rates leave junk leads out.
          </p>
        </>
      )}
    </Card>
  );
};

const SectorSection = ({ sectors, total }) => {
  const data = useMemo(() => {
    const top = sectors.slice(0, 8);
    const rest = sectors.slice(8);
    const restTotal = rest.reduce((s, r) => s + r.total, 0);
    const out = top.map((s) => ({ name: s.label, value: s.total, conversion: s.conversion }));
    if (restTotal) out.push({ name: `Others (${rest.length})`, value: restTotal, conversion: null });
    return out;
  }, [sectors]);

  return (
    <Card icon="Building2" title="Sector" subtitle="Which industries the leads are in">
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No leads to show.</p>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="h-44 w-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="58%"
                  outerRadius="95%"
                  paddingAngle={1.5}
                  stroke="none"
                >
                  {data.map((d, i) => (
                    <Cell key={d.name} fill={SECTOR_COLORS[i % SECTOR_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, name) => [`${fmt(v)} leads`, name]}
                  contentStyle={{
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="w-full min-w-0 space-y-1.5">
            {data.map((d, i) => (
              <li key={d.name} className="flex items-center gap-2 text-[12.5px]">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: SECTOR_COLORS[i % SECTOR_COLORS.length] }}
                />
                <span className="min-w-0 flex-1 truncate text-foreground">{d.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {fmt(d.value)} · {total ? Math.round((d.value / total) * 100) : 0}%
                  {d.conversion != null && (
                    <span className="ml-1.5 text-foreground">{d.conversion}% conv.</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};

const Skeleton = () => (
  <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-[74px] animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-56 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  </div>
);

// --- Body ----------------------------------------------------------------------
const AnalysisBody = ({ filters, onClose }) => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["lead-analysis", filters],
    queryFn: () => fetchLeadsForAnalysis(filters),
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });

  const result = useMemo(() => analyseLeads(data?.rows || []), [data]);
  const k = result.kpis;
  const activeFilters = Object.entries(filters || {}).filter(([, v]) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Icon name="ChartPie" size={18} className="text-primary" />
            Lead Analysis
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            {activeFilters
              ? `Following the ${activeFilters} filter${activeFilters > 1 ? "s" : ""} applied on the Leads page.`
              : "All leads you can see. Use the filters below to narrow it down."}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Refresh"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <Icon name="RefreshCw" size={15} className={isFetching ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Icon name="X" size={16} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton />
      ) : isError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <Icon name="AlertTriangle" size={16} />
          Could not load the analysis.
          <button type="button" onClick={() => refetch()} className="font-semibold underline">
            Try again
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {data?.capped && (
            <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              <Icon name="Info" size={14} />
              Showing the newest {fmt(MAX_LEADS)} of {fmt(data.total)} matching leads. Add a
              date filter for exact numbers.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label="Leads" value={fmt(k.total)} tone="var(--color-foreground)" />
            <Kpi label="Hot" value={fmt(k.hot)} sub={`${k.hotShare}% of leads`} tone="#10B981" />
            <Kpi
              label="Converted"
              value={fmt(k.converted)}
              sub={`${k.conversion}% conversion`}
              tone="#15803D"
            />
            <Kpi label="Not worked" value={fmt(k.untouched)} sub="Still New" tone="#3B82F6" />
            <Kpi label="Junk" value={fmt(k.junk)} sub={`${k.junkShare}% bad data`} tone="#64748B" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Funnel funnel={result.funnel} total={result.total} />
            <UsersSection users={result.users} />
            <SourceSection
              sources={result.sources}
              campaigns={result.campaigns}
              hasCampaign={data?.hasCampaign}
            />
            <SectorSection sectors={result.sectors} total={result.total} />
          </div>
        </div>
      )}
    </div>
  );
};

// --- Panel ---------------------------------------------------------------------
const LeadAnalysisPanel = ({ open, filters, onClose }) => {
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="lead-analysis"
          initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -8 }}
          animate={reduceMotion ? { opacity: 1 } : { height: "auto", opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0, y: -8 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          <div className="pb-6">
            <PanelBoundary>
              <AnalysisBody filters={filters} onClose={onClose} />
            </PanelBoundary>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default LeadAnalysisPanel;
