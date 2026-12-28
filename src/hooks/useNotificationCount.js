// hooks/useNotificationCount.js

import { useQuery } from "@tanstack/react-query";
import { fetchUnreadCount } from "services/notification.service";

export const useNotificationCount = () => {
  return useQuery({
    queryKey: ["notification-count"],
    queryFn: fetchUnreadCount,
    // 30s, not 10s. At 10s this was 6 requests a minute per open tab —
    // 360/hour per person, by far the chattiest thing in the app — for a
    // number that changes a handful of times a day.
    refetchInterval: 30000,
    // Also while the user is in another tab or app: that is when the sound for
    // a new notification is needed most.
    refetchIntervalInBackground: true,
  });
};