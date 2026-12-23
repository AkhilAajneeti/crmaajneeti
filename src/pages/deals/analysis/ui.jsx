import React from "react";
import { motion } from "framer-motion";
import Icon from "components/AppIcon";

/**
 * Pieces shared by the always-visible KPI strip above the Leads filters and
 * the Lead Analysis drop-down. Kept apart from the drop-down so the strip does
 * not pull charts (recharts) into the Leads page bundle.
 */

export const fmt = (n) => Number(n || 0).toLocaleString("en-IN");
export const plural = (n, word) => `${fmt(n)} ${word}${Number(n) === 1 ? "" : "s"}`;

export const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" } },
};
export const stagger = { show: { transition: { staggerChildren: 0.06 } } };

// --- Error boundary --------------------------------------------------------
// Local, not the app-wide one: that one replaces the whole screen. Here a
// crash shows a small message inside the panel and the Leads page carries on.
export class PanelBoundary extends React.Component {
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

export const IconTile = ({ name, color, size = 16, box = "h-9 w-9" }) => (
  <span
    className={`flex ${box} shrink-0 items-center justify-center rounded-xl`}
    style={{ backgroundColor: `${color}1f`, color }}
  >
    <Icon name={name} size={size} />
  </span>
);

export const Kpi = ({ icon, label, value, sub, color, share }) => (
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

// `placeholders` reserves pulsing slots for insights still being worked out,
// so the row does not jump when they arrive.
export const Insights = ({ items, placeholders = 0 }) =>
  items.length || placeholders ? (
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
      {Array.from({ length: placeholders }).map((_, i) => (
        <div
          key={`ph-${i}`}
          className="flex items-start gap-3 rounded-2xl border border-border p-3.5"
        >
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-xl bg-muted" />
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-2.5 w-full animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </motion.div>
  ) : null;

