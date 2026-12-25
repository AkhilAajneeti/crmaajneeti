import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
// The dropdown pages through the result client-side, so fetch a useful window
// rather than a single page's worth — `maxSize=5` meant the Prev/Next controls
// could never move off page 1.
export const fetchNotifications = async (limit = 20) => {
  const token = localStorage.getItem("auth_token");

  const res = await fetch(`${API_BASE_URL}/Notification?maxSize=${limit}&offset=0&orderBy=number&order=desc`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });

  if (!res.ok) {

    handleAuthError(res);

    throw new Error("Failed to fetch notifications ");
  }

  return await res.json();
};


// 
export const fetchUnreadCount = async () => {
  const token = localStorage.getItem("auth_token");

  const res = await fetch(
    `${API_BASE_URL}/Notification/action/notReadCount`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        token: token,
      },
    }
  );
  if (!res.ok) {
    throw new Error("Failed to fetch notifications Count");
  }
  const data = await res.json(); // 🔥 FIX HERE

  return data; // ✅ return actual data
};
/**
 * Mark every notification of the signed-in user as read, on the server, so
 * the unread count drops and stays down after a reload.
 */
export const markAllNotificationsRead = async () => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Notification/action/markAllRead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Could not mark notifications as read");
  }
  return true;
};
