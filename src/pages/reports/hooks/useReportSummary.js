import { useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { canRead, canReadField } from "utils/permissions";
import { localDay } from "utils/espoDate";
import { getPeriod } from "../utils/reportPeriod";
import {
  fetchPendingFollowUps,
  fetchPeriodCalls,
  fetchPeriodLeads,
  fetchPeriodMeetings,
} from "../services/reportSummary.service";
import {
  STATUS_GROUPS,
  buildCallPart,
  buildFollowUpPart,
  buildHighlights,
  buildLeadPart,
  buildMeetingPart,
  buildPeople,
} from "../utils/buildReport";

const ROOT = "report-summary";

/**
 * Everything above the leads table. `filters` is the filter bar's own state:
 * date, person, source and sector shape the report; status and search are for
 * finding rows, so they only narrow the table.
 */
export const useReportSummary = (filters, period) => {
  const client = useQueryClient();
  const { assignUser = "", source = "", sector = "" } = filters;
  const enabled = Boolean(period);
  // The comparison start is part of the key: on a Monday, "today" and "this
  // week" are the same day but are compared with different ones.
  const span = period
    ? [period.range.from, period.range.to, period.prev ? localDay(period.prev.from) : null]
    : [];

  // The period is worked out again when the request goes out, so "same time
  // yesterday" means the time of the refresh, not of the first visit.
  const fresh = () => getPeriod(filters) || period;

  const options = { retry: 1, placeholderData: keepPreviousData };
  const leadsQ = useQuery({
    ...options,
    queryKey: [ROOT, "leads", ...span, assignUser, source, sector],
    queryFn: () => fetchPeriodLeads(fresh(), { assignUser, source, sector }, STATUS_GROUPS),
    enabled,
  });
  const callsQ = useQuery({
    ...options,
    queryKey: [ROOT, "calls", ...span, assignUser],
    queryFn: () => fetchPeriodCalls(fresh(), { assignUser }),
    enabled,
  });
  const meetingsQ = useQuery({
    ...options,
    queryKey: [ROOT, "meetings", ...span, assignUser],
    queryFn: () => fetchPeriodMeetings(fresh(), { assignUser }),
    enabled: enabled && canRead("Meeting"),
  });
  const followUpsQ = useQuery({
    ...options,
    queryKey: [ROOT, "followUps", assignUser],
    queryFn: () => fetchPendingFollowUps({ assignUser }),
    enabled: enabled && canReadField("Lead", "cNextContact"),
  });

  const report = useMemo(() => {
    if (!period) return null;
    const usable = (q) => (q.isError ? null : q.data);
    const leads = buildLeadPart(usable(leadsQ));
    const calls = buildCallPart(usable(callsQ));
    const meetings = buildMeetingPart(usable(meetingsQ));
    const followUps = buildFollowUpPart(usable(followUpsQ));
    const people = buildPeople({ leads, calls, meetings, followUps });
    return {
      leads,
      calls,
      meetings,
      followUps,
      people,
      highlights: buildHighlights({ period, leads, calls, followUps, people }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    period,
    leadsQ.data, leadsQ.isError,
    callsQ.data, callsQ.isError,
    meetingsQ.data, meetingsQ.isError,
    followUpsQ.data, followUpsQ.isError,
  ]);

  const all = [leadsQ, callsQ, meetingsQ, followUpsQ];
  return {
    report,
    loading: {
      leads: leadsQ.isLoading,
      calls: callsQ.isLoading,
      meetings: meetingsQ.isLoading,
      followUps: followUpsQ.isLoading,
    },
    // Old numbers stay on screen, dimmed, while a new period loads.
    isSwitching: all.some((q) => q.isPlaceholderData),
    isFetching: all.some((q) => q.isFetching),
    updatedAt: Math.max(0, ...all.map((q) => q.dataUpdatedAt || 0)),
    refresh: () => {
      client.invalidateQueries({ queryKey: [ROOT] });
      client.invalidateQueries({ queryKey: ["report"] });
    },
  };
};
