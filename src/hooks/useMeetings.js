import { useQuery } from "@tanstack/react-query";
import { fetchAllMeeting, fetchMeeting } from "services/meeting.service";

export const useMeetings = () => {
  return useQuery({
    queryKey: ["meetings"],
    queryFn: fetchMeeting,
    staleTime: 1000 * 60 * 5,
  });
};
export const useAllMeetings = ({ limit, page, filters, sort }) => {
  return useQuery({
    queryKey: ["meetings", limit, page, filters, sort],
    queryFn: () => fetchAllMeeting({ limit, page, filters, sort }),
    placeholderData: (prev) => prev,
  });
};