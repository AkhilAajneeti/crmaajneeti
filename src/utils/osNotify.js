import { canPlayChime } from "utils/softChime";

/**
 * Windows / macOS notifications, for when the CRM is open but the user is
 * looking at something else. Shared by meeting and follow-up reminders.
 */

/** Asks for permission on the next click or key press (browsers require one). */
export const askNotifyPermission = () => {
  if (!("Notification" in window) || Notification.permission !== "default") return () => {};
  const off = () => {
    window.removeEventListener("pointerdown", ask);
    window.removeEventListener("keydown", ask);
  };
  const ask = () => {
    off();
    if (Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", ask);
  window.addEventListener("keydown", ask);
  return off;
};

/**
 * Shows one only while this tab is in the background. `tag` identifies what
 * it is about: the same tag from a second CRM tab replaces the first, it does
 * not stack. Clicking brings the CRM forward and runs `onClick`.
 */
export const notifyInBackground = ({ title, body, tag, onClick }) => {
  if (!("Notification" in window) || Notification.permission !== "granted" || !document.hidden) return;
  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: "/assets/images/aajneeti-favicon.png",
      requireInteraction: true,
      // The CRM's own pop plays with it; two sounds would be one too many.
      silent: canPlayChime(),
    });
    n.onclick = () => {
      window.focus();
      n.close();
      onClick?.();
    };
  } catch {
    // Some phones only allow these from a service worker: the card is enough.
  }
};
