import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import Icon from "components/AppIcon";
import { fetchLeadsForAnalysis, MAX_LEADS } from "./leadAnalysis.service";
import {
  analyseLeads,
  buildInsights,
  stageOf,
  STAGES,
  OTHER_STAGE,
} from "./leadAnalysis.utils";

/**
 * Lead Analysis — the drop-down panel on the Leads page.
 *
 * Self-contained on purpose: its own fetch, its own grouping, its own error
 * boundary. Nothing here reads or writes the table's state, so a failure in
 * the analysis can only ever break the analysis, never the Leads list.
 */

const fmt = (n) => Number(n || 0).toLocaleString("en-IN");
const plural = (n, word) => `${fmt(n)} ${word}${Number(n) === 1 ? "" : "s"}`;
const STAGE_LIST = [...STAGES, OTHER_STAGE];
const STAGE_ICON = {
  new: "Inbox",
  trying: "PhoneOff",
  working: "Hourglass",
  hot: "Flame",
  converted: "CheckCircle2",
  lost: "TrendingDown",
  junk: "Trash2",
  other: "CircleDashed",
};
const SECTOR_COLORS = [
  "#6366F1", "#10B981", "#F59E0B", "#EC4899", "#06B6D4",
  "#8B5CF6", "#EF4444", "#84CC16", "#94A3B8",
];
const AVATAR_COLORS = ["#6366F1", "#EC4899", "#F59E0B", "#10B981", "#06B6D4", "#8B5CF6", "#EF4444"];

const sourceIcon = (label) => {
  const s = String(label || "").toLowerCase();
  if (s.includes("facebook") || s === "fb") return "Facebook";
  if (s.includes("instagram")) return "Instagram";
  if (s.includes("linkedin")) return "Linkedin";
  if (s.includes("youtube")) return "Youtube";
  if (s.includes("google")) return "Search";
  if (s.includes("whatsapp")) return "MessageCircle";
  if (s.includes("ivr") || s.includes("call") || s.includes("phone")) return "PhoneIncoming";
  if (s.includes("web") || s.includes("site")) return "Globe";
  if (s.includes("mail")) return "Mail";
  if (s.includes("campaign")) return "Megaphone";
  if (s.includes("refer") || s.includes("partner")) return "UserPlus";
  if (s.includes("form")) return "FileText";
  return "Link";
};

const initials = (name) =>
  String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

const colorFor = (key) => {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

// Conversion colour: green when it is actually converting, amber when it is
// barely moving, muted at zero.
const convTone = (v) =>
  v >= 2
    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
    : v > 0
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      : "bg-muted text-muted-foreground";

const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" } },
};
const stagger = { show: { transition: { staggerChildren: 0.06 } } };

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

// --- Building blocks -----------------------------------------------------------
const IconTile = ({ name, color, size = 16, box = "h-9 w-9" }) => (
  <span
    className={`flex ${box} shrink-0 items-center justify-center rounded-xl`}
    style={{ backgroundColor: `${color}1f`, color }}
  >
    <Icon name={name} size={size} />
  </span>
);

const Card = ({ icon, color = "var(--color-primary)", title, subtitle, right, children }) => (
  <motion.section
    variants={fadeUp}
    className="min-w-0 rounded-2xl border border-border bg-background/70 p-4 shadow-sm sm:p-5"
  >
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <IconTile name={icon} color={color} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
          {subtitle && (
            <p className="text-[12px] leading-snug text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {right}
    </div>
    {children}
  </motion.section>
);

const Pill = ({ className = "", children, title }) => (
  <span
    title={title}
    className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${className}`}
  >
    {children}
  </span>
);

const Kpi = ({ icon, label, value, sub, color, share }) => (
  <motion.div
    variants={fadeUp}
    className="relative overflow-hidden rounded-2xl border border-border bg-background/70 p-4 shadow-sm"
  >
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-60 blur-2xl"
      style={{ backgroundColor: `${color}33` }}
    />
    <div className="relative flex items-center justify-between gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <IconTile name={icon} color={color} size={14} box="h-7 w-7" />
    </div>
    <p className="relative mt-2 text-2xl font-bold tabular-nums text-foreground">{value}</p>
    {sub && <p className="relative mt-0.5 text-[11.5px] text-muted-foreground">{sub}</p>}
    {share != null && (
      <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(100, share)}%` }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        />
      </div>
    )}
  </motion.div>
);

const ShowMore = ({ shown, total, onToggle, expanded }) =>
  total > shown || expanded ? (
    <button
      type="button"
      onClick={onToggle}
      className="mt-3 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-primary transition-colors hover:bg-primary/10"
    >
      {expanded ? "Show less" : `Show all ${total}`}
      <Icon name="ChevronDown" size={13} className={expanded ? "rotate-180" : ""} />
    </button>
  ) : null;

/** One bar split into stages, with hairline gaps so small slices stay visible. */
const StageBar = ({ stages, total, widthPct = 100, height = "h-2.5", titles = true }) => (
  <div className={`${height} w-full rounded-full bg-muted/70`}>
    <motion.div
      className="flex h-full gap-[2px]"
      initial={{ width: 0 }}
      animate={{ width: `${widthPct}%` }}
      transition={{ duration: 0.6, ease: "easeOut" }}
    >
      {STAGE_LIST.map((s) =>
        stages[s.key] ? (
          <div
            key={s.key}
            title={titles ? `${s.label}: ${fmt(stages[s.key])}` : undefined}
            className="h-full rounded-full first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${(stages[s.key] / total) * 100}%`,
              minWidth: 3,
              backgroundColor: s.color,
            }}
          />
        ) : null,
      )}
    </motion.div>
  </div>
);

const StageLegend = () => (
  <div className="mb-4 flex flex-wrap gap-1.5">
    {STAGES.map((s) => (
      <span
        key={s.key}
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground"
      >
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
        {s.label}
      </span>
    ))}
  </div>
);

// --- Sections ----------------------------------------------------------------
const Insights = ({ items }) =>
  items.length ? (
    <motion.div variants={stagger} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((it) => (
        <motion.div
          key={it.key}
          variants={fadeUp}
          className="flex items-start gap-3 rounded-2xl border p-3.5"
          style={{ borderColor: `${it.tone}40`, backgroundColor: `${it.tone}0d` }}
        >
          <IconTile name={it.icon} color={it.tone} size={15} box="h-8 w-8" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-foreground" title={it.title}>
              {it.title}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{it.text}</p>
          </div>
        </motion.div>
      ))}
    </motion.div>
  ) : null;

const Funnel = ({ funnel, stages, total }) => {
  const max = Math.max(1, ...funnel.map((s) => s.count));
  return (
    <Card
      icon="Layers"
      color="#6366F1"
      title="Status funnel"
      subtitle="Every status folded into 7 stages — where are leads sitting?"
    >
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">No leads match these filters.</p>
      ) : (
        <>
          <StageBar stages={stages} total={total} height="h-3.5" />
          <div className="mt-5 space-y-3.5">
            {funnel.map((s) => (
              <div key={s.key} title={s.hint} className="flex items-start gap-3">
                <IconTile name={STAGE_ICON[s.key]} color={s.color} size={14} box="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{s.label}</span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-[13px] font-bold tabular-nums text-foreground">
                        {fmt(s.count)}
                      </span>
                      <Pill className="bg-muted text-muted-foreground">{s.share}%</Pill>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted/70">
                    <motion.div
                      className="h-full rounded-full"
                      style={{
                        background: `linear-gradient(90deg, ${s.color}b3, ${s.color})`,
                      }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(s.count / max) * 100}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                    />
                  </div>
                  {s.breakdown.length > 0 && (s.breakdown.length > 1 || s.key === "other") && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {s.breakdown.map(([name, n]) => (
                        <span
                          key={name}
                          className="rounded-md bg-muted/70 px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
                        >
                          {name} <strong className="text-foreground">{fmt(n)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
};

/**
 * The per-user breakdown shown on hover: every stage, and under each stage the
 * exact statuses that make it up.
 *
 * Rendered in a portal with fixed positioning — the user list scrolls, and
 * anything positioned inside a scroll box gets clipped by it. It opens below
 * the row and flips above when there is no room.
 */
const UserHoverCard = ({ user, anchor }) => {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!ref.current || !anchor) return;
    const { width, height } = ref.current.getBoundingClientRect();
    const gap = 8;
    const margin = 12;
    let left = anchor.left + 44;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    let top = anchor.bottom + gap;
    if (top + height > window.innerHeight - margin) {
      top = Math.max(margin, anchor.top - height - gap);
    }
    setPos({ left, top });
  }, [anchor, user]);

  const byStage = STAGE_LIST.map((s) => ({
    ...s,
    count: user.stages[s.key] || 0,
    statuses: user.statuses.filter(([name]) => stageOf(name).key === s.key),
  })).filter((s) => s.key !== "other" || s.count > 0);

  return createPortal(
    <motion.div
      ref={ref}
      role="tooltip"
      initial={{ opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14 }}
      className="pointer-events-none fixed z-[1000] w-[290px] rounded-2xl border border-border bg-card p-4 shadow-2xl"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
            style={{ backgroundColor: colorFor(user.key) }}
          >
            {initials(user.label)}
          </span>
          <span className="truncate text-[14px] font-semibold text-foreground">{user.label}</span>
        </div>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-primary">
          {plural(user.total, "lead")}
        </span>
      </div>

      <div className="space-y-1.5">
        {byStage.map((s) => (
          <div key={s.key}>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-2 text-foreground">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className={`font-bold tabular-nums ${s.count ? "text-foreground" : "text-muted-foreground"}`}>
                {fmt(s.count)}
              </span>
            </div>
            {s.statuses.length > 0 && (s.statuses.length > 1 || s.statuses[0][0] !== s.label) && (
              <div className="ml-[5px] mt-1 space-y-0.5 border-l border-border pl-3.5">
                {s.statuses.map(([name, n]) => (
                  <div key={name} className="flex justify-between gap-2 text-[11.5px] text-muted-foreground">
                    <span className="truncate">{name}</span>
                    <span className="tabular-nums">{fmt(n)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-[11.5px]">
        <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
          <Icon name="Flame" size={12} />
          {fmt(user.hot)} hot
        </span>
        <span className="text-muted-foreground">
          Conversion <strong className="text-foreground">{user.conversion}%</strong>
        </span>
      </div>
    </motion.div>,
    document.body,
  );
};

const UsersSection = ({ users }) => {
  const max = Math.max(1, ...users.map((u) => u.total));
  // Every user is listed; past ~8 rows the list scrolls inside the card so a
  // big team does not stretch the panel (and the card beside it) down.
  const scrolls = users.length > 8;
  const [hover, setHover] = useState(null); // { user, anchor }

  const show = (user, el) => {
    const r = el.getBoundingClientRect();
    setHover({ user, anchor: { left: r.left, top: r.top, bottom: r.bottom } });
  };
  const hide = () => setHover(null);

  // A fixed card would stay put while the row it describes scrolls away.
  useEffect(() => {
    if (!hover) return undefined;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [hover]);

  return (
    <Card
      icon="Users"
      color="#EC4899"
      title="Leads by user"
      subtitle="How each person's leads are moving. Conversion leaves junk out."
      right={
        <Pill className="bg-muted text-muted-foreground">{plural(users.length, "user")}</Pill>
      }
    >
      <StageLegend />
      <div
        className={
          scrolls
            ? "-mr-2 max-h-[560px] space-y-3 overflow-y-auto overscroll-contain pr-2"
            : "space-y-3"
        }
      >
        {users.map((u, i) => (
          <div
            key={u.key}
            tabIndex={0}
            onMouseEnter={(e) => show(u, e.currentTarget)}
            onMouseLeave={hide}
            onFocus={(e) => show(u, e.currentTarget)}
            onBlur={hide}
            className={`cursor-default rounded-xl p-2 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary/40 ${
              hover?.user.key === u.key ? "bg-muted/50" : ""
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="w-4 shrink-0 text-center text-[11px] font-semibold tabular-nums text-muted-foreground">
                {i + 1}
              </span>
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: colorFor(u.key) }}
              >
                {initials(u.label)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate text-[13px] font-semibold text-foreground">
                    {u.label}
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {plural(u.total, "lead")}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Pill className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <Icon name="Flame" size={11} />
                      {u.hot}
                    </Pill>
                    <Pill className={convTone(u.conversion)} title="Conversion">
                      {u.conversion}%
                    </Pill>
                  </span>
                </div>
                <div className="mt-1.5">
                  <StageBar
                    stages={u.stages}
                    total={u.total}
                    widthPct={(u.total / max) * 100}
                    titles={false}
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {scrolls && (
        <p className="mt-2 flex items-center justify-center gap-1 border-t border-border pt-2 text-[11px] text-muted-foreground">
          <Icon name="ChevronDown" size={12} />
          Scroll to see all {users.length} users
        </p>
      )}
      {hover && <UserHoverCard user={hover.user} anchor={hover.anchor} />}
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
    <div className="flex rounded-xl bg-muted p-1 text-[12px]">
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
          className={`rounded-lg px-3 py-1 font-semibold transition-all ${
            tab === id
              ? "bg-card text-foreground shadow-sm"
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
      color="#F59E0B"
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
          <div className="space-y-2">
            {shown.map((r) => (
              <div
                key={r.key}
                className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-muted/50"
              >
                <IconTile
                  name={tab === "source" ? sourceIcon(r.label) : "Megaphone"}
                  color="#6366F1"
                  size={14}
                  box="h-8 w-8"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="min-w-0 truncate text-[13px] font-semibold capitalize text-foreground">
                      {r.label}
                      <span className="ml-1.5 font-normal normal-case text-muted-foreground">
                        {plural(r.total, "lead")}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Pill
                        className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        title="Hot or converted"
                      >
                        <Icon name="Flame" size={11} />
                        {r.hotRate}%
                      </Pill>
                      <Pill className={convTone(r.conversion)} title="Conversion">
                        {r.conversion}% conv.
                      </Pill>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted/70">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-indigo-600"
                      initial={{ width: 0 }}
                      animate={{ width: `${(r.total / max) * 100}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                    />
                  </div>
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
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Icon name="Info" size={12} />
            Flame = hot or converted. Both rates leave junk leads out.
          </p>
        </>
      )}
    </Card>
  );
};

const SectorSection = ({ sectors, total }) => {
  const [active, setActive] = useState(null);
  const data = useMemo(() => {
    const top = sectors.slice(0, 8);
    const rest = sectors.slice(8);
    const restTotal = rest.reduce((s, r) => s + r.total, 0);
    const out = top.map((s) => ({ name: s.label, value: s.total, conversion: s.conversion }));
    if (restTotal) out.push({ name: `Others (${rest.length})`, value: restTotal, conversion: null });
    return out;
  }, [sectors]);

  const focus = active != null ? data[active] : null;

  return (
    <Card icon="Building2" color="#06B6D4" title="Sector" subtitle="Which industries the leads are in">
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No leads to show.</p>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          <div className="relative h-48 w-48 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="64%"
                  outerRadius="98%"
                  paddingAngle={2}
                  cornerRadius={4}
                  stroke="none"
                  onMouseEnter={(_, i) => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                >
                  {data.map((d, i) => (
                    <Cell
                      key={d.name}
                      fill={SECTOR_COLORS[i % SECTOR_COLORS.length]}
                      opacity={active == null || active === i ? 1 : 0.35}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, name) => [plural(v, "lead"), name]}
                  contentStyle={{
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl font-bold tabular-nums text-foreground">
                {fmt(focus ? focus.value : total)}
              </span>
              <span className="max-w-[6.5rem] truncate text-[11px] text-muted-foreground">
                {focus ? focus.name : "leads"}
              </span>
            </div>
          </div>
          <ul className="w-full min-w-0 space-y-1">
            {data.map((d, i) => {
              const color = SECTOR_COLORS[i % SECTOR_COLORS.length];
              const share = total ? Math.round((d.value / total) * 100) : 0;
              return (
                <li
                  key={d.name}
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  className={`rounded-lg px-2 py-1.5 transition-colors ${
                    active === i ? "bg-muted/70" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">{d.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {fmt(d.value)} · {share}%
                    </span>
                    {d.conversion != null && (
                      <Pill className={convTone(d.conversion)}>{d.conversion}%</Pill>
                    )}
                  </div>
                  <div className="ml-[18px] mt-1 h-1 overflow-hidden rounded-full bg-muted/70">
                    <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: color }} />
                  </div>
                </li>
              );
            })}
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
        <div key={i} className="h-[112px] animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-64 animate-pulse rounded-2xl bg-muted" />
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
  const insights = useMemo(() => buildInsights(result), [result]);
  const k = result.kpis;
  const activeFilters = Object.entries(filters || {}).filter(([, v]) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      {/* Soft brand wash behind the header */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary/10 to-transparent"
      />

      <div className="relative p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="linearbg-1 flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md">
              <Icon name="ChartPie" size={20} />
            </span>
            <div>
              <h2 className="text-lg font-bold text-foreground sm:text-xl">Lead Analysis</h2>
              <p className="text-[12.5px] text-muted-foreground">
                {activeFilters
                  ? `Following the ${activeFilters} filter${activeFilters > 1 ? "s" : ""} applied on the Leads page.`
                  : "All leads you can see. Use the filters below to narrow it down."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {data?.capped && (
              <span className="hidden items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50 px-3 py-1 text-[11.5px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 md:inline-flex">
                <Icon name="Info" size={12} />
                Newest {fmt(MAX_LEADS)} of {fmt(data.total)}
              </span>
            )}
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              title="Refresh"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background/70 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              <Icon name="RefreshCw" size={15} className={isFetching ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background/70 text-muted-foreground transition-colors hover:text-foreground"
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
          <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
            {data?.capped && (
              <motion.p
                variants={fadeUp}
                className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200 md:hidden"
              >
                <Icon name="Info" size={14} />
                Newest {fmt(MAX_LEADS)} of {fmt(data.total)} leads analysed.
              </motion.p>
            )}

            <motion.div variants={stagger} className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi
                icon="Users"
                label="Leads"
                value={fmt(data?.capped ? data.total : k.total)}
                sub={data?.capped ? `Newest ${fmt(k.total)} analysed` : "Matching your filters"}
                color="#6366F1"
              />
              <Kpi icon="Flame" label="Hot" value={fmt(k.hot)} sub={`${k.hotShare}% of leads`} color="#10B981" share={k.hotShare} />
              <Kpi
                icon="CheckCircle2"
                label="Converted"
                value={fmt(k.converted)}
                sub={`${k.conversion}% conversion`}
                color="#15803D"
                share={k.conversion}
              />
              <Kpi
                icon="Inbox"
                label="Not worked"
                value={fmt(k.untouched)}
                sub="Still New"
                color="#3B82F6"
                share={k.total ? (k.untouched / k.total) * 100 : 0}
              />
              <Kpi icon="Trash2" label="Junk" value={fmt(k.junk)} sub={`${k.junkShare}% bad data`} color="#64748B" share={k.junkShare} />
            </motion.div>

            <Insights items={insights} />

            <motion.div variants={stagger} className="grid gap-4 lg:grid-cols-2">
              <Funnel funnel={result.funnel} stages={result.stages} total={result.total} />
              <UsersSection users={result.users} />
              <SourceSection
                sources={result.sources}
                campaigns={result.campaigns}
                hasCampaign={data?.hasCampaign}
              />
              <SectorSection sectors={result.sectors} total={result.total} />
            </motion.div>
          </motion.div>
        )}
      </div>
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
