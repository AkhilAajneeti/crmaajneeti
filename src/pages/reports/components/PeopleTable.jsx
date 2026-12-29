import React, { useState } from "react";
import Icon from "components/AppIcon";
import { getInitials } from "utils/followUpUrgency";
import { num, pct } from "../utils/buildReport";
import { Bones, Empty } from "./ReportParts";

const FIRST = 8;

const Num = ({ value, strong }) => (
  <span className={value ? (strong ? "font-semibold text-foreground" : "text-foreground") : "text-muted-foreground"}>
    {value == null ? "–" : num(value)}
  </span>
);

/** One row per person. Clicking a name shows the whole report for them. */
const PeopleTable = ({ people, calls, meetings, followUps, leadsCapped, isLoading, assignUser, onPerson }) => {
  const [showAll, setShowAll] = useState(false);
  if (isLoading) return <Bones rows={6} />;
  if (!people.length) return <Empty>No leads, calls or meetings in this period.</Empty>;

  const maxCalls = Math.max(1, ...people.map((p) => p.calls));
  const pending = followUps && !followUps.truncated;
  const rows = showAll ? people : people.slice(0, FIRST);
  const th = "whitespace-nowrap px-2 pb-2 text-right text-[12px] font-medium text-muted-foreground";
  const td = "px-2 py-2.5 text-right tabular-nums";

  return (
    <>
      <div className="-mx-4 overflow-x-auto sm:-mx-5">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="sticky left-0 z-10 bg-card pb-2 pl-4 pr-3 text-left text-[12px] font-medium text-muted-foreground sm:pl-5">
                Name
              </th>
              <th className={th}>New leads</th>
              <th className={th}>Hot</th>
              <th className={th}>Converted</th>
              <th className={`${th} w-[30%] !text-left`}>
                <span className="inline-flex items-center gap-3">
                  Calls
                  <span className="inline-flex items-center gap-1 font-normal">
                    <span className="h-2 w-2 rounded-sm bg-primary" /> connected
                  </span>
                </span>
              </th>
              <th className={th}>Meetings</th>
              <th className={th}>Follow-ups</th>
              <th className={`${th} pr-4 sm:pr-5`}>Overdue</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id || "none"} className="border-b border-border last:border-0">
                <td className="sticky left-0 z-10 max-w-[170px] bg-card py-2.5 pl-4 pr-3 sm:pl-5">
                  {p.id ? (
                    <button
                      type="button"
                      onClick={() => onPerson(p.id)}
                      title={assignUser ? "Show everyone" : `Show only ${p.name}`}
                      className="flex max-w-full items-center gap-2.5 text-left font-medium text-foreground hover:text-primary"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-[11px] font-semibold dark:bg-white/[0.08]">
                        {getInitials(p.name)}
                      </span>
                      <span className="truncate">{p.name}</span>
                    </button>
                  ) : (
                    <span className="flex items-center gap-2.5 text-muted-foreground">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-border">
                        <Icon name="UserX" size={13} />
                      </span>
                      {p.name}
                    </span>
                  )}
                </td>
                <td className={td}><Num value={leadsCapped ? null : p.leads} /></td>
                <td className={td}><Num value={leadsCapped ? null : p.hot} /></td>
                <td className={td}><Num value={leadsCapped ? null : p.converted} /></td>
                <td className="px-2 py-2.5">
                  {calls ? (
                    <div className="flex items-center gap-3" title={`${p.calls} calls, ${p.connected} connected`}>
                      <span className="w-8 shrink-0 text-right tabular-nums"><Num value={p.calls} strong /></span>
                      <span className="relative h-2 min-w-[60px] flex-1">
                        {p.calls > 0 && (
                          <>
                            <span
                              className="absolute inset-y-0 left-0 rounded-r bg-primary opacity-25"
                              style={{ width: `${(p.calls / maxCalls) * 100}%` }}
                            />
                            <span
                              className="absolute inset-y-0 left-0 rounded-r bg-primary"
                              style={{ width: `${(p.connected / maxCalls) * 100}%` }}
                            />
                          </>
                        )}
                      </span>
                      <span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                        {p.calls ? `${pct(p.connected, p.calls)}%` : ""}
                      </span>
                    </div>
                  ) : (
                    "–"
                  )}
                </td>
                <td className={td}><Num value={meetings ? p.meetings : null} /></td>
                <td className={td}><Num value={pending ? p.dueToday + p.late : null} /></td>
                <td className={`${td} pr-4 sm:pr-5`}><Num value={pending ? p.late : null} strong /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {people.length > FIRST && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-3 text-sm font-medium text-primary hover:underline"
        >
          {showAll ? "Show fewer" : `Show all ${people.length}`}
        </button>
      )}
    </>
  );
};

export default PeopleTable;
