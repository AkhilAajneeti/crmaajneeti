import { useQuery } from "@tanstack/react-query";
import { leadActivitesById } from "services/leads.service";
import { parseEspoUtc } from "utils/espoDate";

const upcomingOnly = (data) => {
  const now = Date.now();
  return (data?.list || [])
    .filter((a) => a?._scope === "Meeting" && a.status === "Planned")
    .map((a) => ({
      ...a,
      _start: parseEspoUtc(a.dateStart),
      _end: parseEspoUtc(a.dateEnd),
    }))
    // Still to come, or happening right now.
    .filter((a) => a._start && (a._end || a._start).getTime() > now)
    .sort((a, b) => a._start - b._start);
};

/**
 * A lead's planned meetings that have not ended yet, soonest first.
 * Same query (key and request) as the lead drawer's Activity tab, so both
 * share one cached response and a new meeting refreshes both.
 */
export const useUpcomingMeetings = (leadId, enabled = true) =>
  useQuery({
    queryKey: ["lead-activity", leadId],
    queryFn: () => leadActivitesById(leadId),
    enabled: Boolean(leadId) && enabled,
    select: upcomingOnly,
  });
