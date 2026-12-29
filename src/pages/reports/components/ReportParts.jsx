import React from "react";
import Icon from "components/AppIcon";
import MetricsCard from "./MetricsCard";
import { num } from "../utils/buildReport";

export const Section = ({ title, note, children }) => (
  <section className="mb-8">
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
    {children}
  </section>
);

export const Panel = ({ title, note, className = "", children }) => (
  <div className={`flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 sm:p-5 ${className}`}>
    <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
    {note && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{note}</p>}
    <div className="mt-4 flex-1">{children}</div>
  </div>
);

export const Empty = ({ children }) => (
  <p className="flex h-full min-h-[120px] items-center justify-center text-center text-sm text-muted-foreground">
    {children}
  </p>
);

export const Bones = ({ rows = 5 }) => (
  <div className="animate-pulse space-y-4" aria-hidden="true">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="h-5 rounded bg-muted" />
    ))}
  </div>
);

/**
 * The shared KPI card. With `onOpen` it is a button that shows those leads in
 * the table. `delta` is a count, compared with `versus`.
 */
export const Tile = ({ delta = null, versus, value, isLoading, onOpen, openLabel, ...card }) => {
  const shown = !isLoading && delta != null && versus;
  const inner = (
    <MetricsCard
      {...card}
      value={value == null ? "–" : value}
      isLoading={isLoading}
      change={shown ? (delta === 0 ? "Same" : `${delta > 0 ? "+" : "−"}${num(Math.abs(delta))}`) : undefined}
      changeType={shown ? (delta > 0 ? "positive" : delta < 0 ? "negative" : "neutral") : undefined}
      comparisonLabel={shown ? versus : undefined}
    />
  );
  if (!onOpen || isLoading || !value || value === "0") return <div className="h-full">{inner}</div>;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={openLabel}
      title={openLabel}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="h-full cursor-pointer rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {inner}
    </div>
  );
};

/**
 * Labelled bars on one scale. One colour: the label says which row it is, the
 * length says how much. Rows with `onOpen` show those leads in the table.
 */
export const BarList = ({ items, total, onOpen }) => {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const share = total ? Math.round((item.count / total) * 100) : 0;
        const open = onOpen && item.count > 0 && item.canOpen !== false;
        const Row = open ? "button" : "div";
        return (
          <li key={item.key}>
            <Row
              {...(open ? { type: "button", onClick: () => onOpen(item) } : {})}
              title={item.hint}
              className={`-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,8rem)_1fr_4.75rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm ${
                open ? "transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.05]" : ""
              } ${item.count ? "" : "opacity-55"}`}
            >
              <span className="flex min-w-0 items-center gap-2 text-foreground">
                {item.color && (
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.color }} />
                )}
                <span className="truncate">{item.label}</span>
              </span>
              <span className="h-2.5">
                {item.count > 0 && (
                  <span
                    className="block h-full rounded-r bg-primary"
                    style={{ width: `${Math.max(1.5, (item.count / max) * 100)}%` }}
                  />
                )}
              </span>
              <span className="text-right tabular-nums">
                <span className="font-semibold text-foreground">{num(item.count)}</span>
                <span className="ml-1.5 inline-block w-9 text-[12px] text-muted-foreground">
                  {item.count ? `${share}%` : ""}
                </span>
              </span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
};

/** Columns over time. Hover or focus a column for its exact time and count. */
export const ArrivalChart = ({ bars }) => {
  const peak = Math.max(...bars.map((b) => b.count));
  const top = Math.max(1, peak);
  // About six labels fit under the narrowest panel.
  const every = Math.ceil(bars.length / 6);
  const peakAt = bars.findIndex((b) => b.count === peak);

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-[160px] flex-1 items-stretch gap-[2px] border-b border-border pt-6">
        {bars.map((b, i) => (
          <div
            key={b.key}
            tabIndex={0}
            role="img"
            aria-label={`${b.label}: ${b.count}`}
            className="group relative flex min-w-0 flex-1 items-end justify-center focus:outline-none"
          >
            {/* The empty slot. Every one is the same height on purpose: uneven
                grey bars would read as leads that never came. */}
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 w-full max-w-[24px] -translate-x-1/2 rounded-t bg-black/[0.045] dark:bg-white/[0.06]"
            />
            <span
              className="relative w-full max-w-[24px] rounded-t bg-primary transition-opacity group-hover:opacity-75 group-focus-visible:opacity-75"
              style={{ height: b.count ? `max(3px, ${(b.count / top) * 100}%)` : 0 }}
            >
              {i === peakAt && peak > 0 && (
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[12px] font-semibold tabular-nums text-foreground">
                  {num(b.count)}
                </span>
              )}
            </span>
            <span
              className={`pointer-events-none absolute -top-5 z-10 hidden whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[12px] text-popover-foreground shadow-elevation-2 group-hover:block group-focus-visible:block ${
                i < bars.length / 3 ? "left-0" : i > (bars.length * 2) / 3 ? "right-0" : ""
              }`}
            >
              {b.label} <b className="ml-1 tabular-nums">{num(b.count)}</b>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px]" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.key} className="relative h-4 min-w-0 flex-1">
            {i % every === 0 && (
              <span
                className={`absolute whitespace-nowrap text-[11px] tabular-nums text-muted-foreground ${
                  i === 0 ? "left-0" : "left-1/2 -translate-x-1/2"
                }`}
              >
                {b.tick}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
};

export const Highlights = ({ items, onOpenStage }) =>
  items.length ? (
    <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-1">
      {items.map((h) => (
        <li key={h.key} className="flex gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-black/[0.04] text-primary dark:bg-white/[0.06]">
            <Icon name={h.icon} size={16} />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium text-foreground">{h.title}</p>
            <p className="mt-0.5 text-muted-foreground">
              {h.text}{" "}
              {h.stage && (
                <button
                  type="button"
                  onClick={() => onOpenStage(h.stage)}
                  className="font-medium text-primary hover:underline"
                >
                  Show them
                </button>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <Empty>Nothing needs attention in this period.</Empty>
  );
