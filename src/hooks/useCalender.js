import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { fetchAllForSummary, fetchAttendanceById, fetchAttendStreamById, fetchcalenderDetails } from "services/calender.service"

export const useCalender = ({ limit, page, filters }) => {
    return useQuery({
        queryKey: ["calender", page, limit, filters],
        queryFn: () => fetchcalenderDetails({ limit, page, filters }),
        placeholderData: keepPreviousData,
    })
}
// Only needed when the list runs past one page.
export const useCalenderSummary = (filters, enabled) => {
    return useQuery({
        queryKey: ["calender-summary", filters],
        queryFn: () => fetchAllForSummary(filters),
        enabled,
    })
}
export const useCalenderById = (id) => {
    return useQuery({
        queryKey: ["calenderById", id],
        queryFn: () => fetchAttendanceById(id),
        enabled: !!id, // 🔥 don't fire /CAttendanceRequest/undefined when no record is selected
        placeholderData: keepPreviousData,
    })
}

export const useCalenderStream = (leadId, isOpen, activeTab) => {
  return useQuery({
    queryKey: ["calender-stream", leadId],

    queryFn: () => fetchAttendStreamById(leadId),

    enabled: !!leadId && isOpen && activeTab === "stream", // 🔥 IMPORTANT

    // select: (data) => data?.list || [], // cleaner
  });
};