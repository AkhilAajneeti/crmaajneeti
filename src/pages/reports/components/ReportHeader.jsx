import React from "react";
import Icon from "components/AppIcon";
import Select from "components/ui/Select";
import { FestiveRule } from "components/FestiveOrnament";
import { useUsers } from "hooks/useUsers";
import { PRESETS } from "../utils/reportPeriod";

const clock = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Title, period, person, and the two things you do with a report. */
const ReportHeader = ({
  period,
  assignUser,
  onPreset,
  onPerson,
  onShare,
  canShare,
  onRefresh,
  isFetching,
  updatedAt,
}) => {
  const { data: usersData } = useUsers();
  const people = [
    { value: "", label: "Everyone" },
    ...(usersData?.list || []).map((u) => ({ value: u.id, label: u.name })),
  ];

  return (
    <div className="mb-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-2xl font-bold text-foreground sm:text-3xl">
            {period?.title || "Reports"}
            <FestiveRule />
          </h1>
          <p className="mt-1.5 text-muted-foreground">
            {period?.dates || "Choose a day, week or month to see the summary"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isFetching}
            title="Load the latest numbers"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
          >
            <Icon name="RefreshCw" size={15} className={isFetching ? "animate-spin" : ""} />
            <span className="whitespace-nowrap tabular-nums">
              <span className="hidden sm:inline">Updated </span>
              {updatedAt ? clock(updatedAt) : "…"}
            </span>
          </button>
          <button
            type="button"
            onClick={onShare}
            disabled={!canShare}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#1F7A4D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#19633E] disabled:opacity-50 sm:flex-none"
          >
            <Icon name="MessageCircle" size={16} />
            Share on WhatsApp
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div
          role="group"
          aria-label="Report period"
          className="grid grid-cols-4 rounded-xl border border-border bg-card p-1 sm:inline-grid"
        >
          {PRESETS.map((p) => {
            const active = period?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPreset(p.id)}
                className={`whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-medium transition-colors sm:px-4 sm:text-sm ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="sm:w-56">
          <Select
            placeholder="Everyone"
            options={people}
            value={assignUser || ""}
            onChange={onPerson}
            searchable
          />
        </div>
      </div>
    </div>
  );
};

export default ReportHeader;
