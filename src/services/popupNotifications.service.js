import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";

/**
 * EspoCRM's own reminder pop-ups (Meetings and Calls).
 *
 * The server decides when a reminder is due and keeps it in a list until it
 * is dismissed; dismissing (POST Activities/action/removePopupNotification
 * { id }) removes it everywhere — this app and EspoCRM's web app alike.
 *
 * The list endpoint differs by EspoCRM version, so both are tried and the
 * one that answers is remembered. If neither is reachable through the
 * gateway, `fetchServerPopups` reports `supported: false` and the app falls
 * back to working reminders out itself.
 */
const ENDPOINTS = [
  "PopupNotification/action/grouped", // EspoCRM 8+
  "Activities/action/popupNotifications", // EspoCRM 7
];
let workingEndpoint = null; // remembered once one answers
let unsupported = false; // both failed with "not here" answers
let retryAt = 0; // after an outage: when to try the server list again
const RETRY_MS = 2 * 60 * 1000;

const headers = () => ({
  "Content-Type": "application/json",
  token: localStorage.getItem("auth_token"),
});

// Both shapes → one flat list of { id, data } entries.
const flatten = (body) => {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    return Object.values(body).flatMap((v) => (Array.isArray(v) ? v : []));
  }
  return [];
};

const toItem = (entry) => {
  const data = entry?.data || {};
  const attrs = data.attributes || {};
  const dateField = data.dateField || "dateStart";
  return {
    reminderId: entry?.id,
    entityType: data.entityType || "Meeting",
    entityId: data.id,
    name: data.name || attrs.name || "",
    dateStart: attrs[dateField] || attrs.dateStart || data.dateStart || null,
    dateEnd: attrs.dateEnd || data.dateEnd || null,
    parentName: attrs.parentName || null,
    joinUrl: attrs.joinUrl || null,
  };
};

// If a pop-up arrives without its times (they normally come in
// data.attributes), read them from the record once, so the card can still
// say when the meeting is. Cached per reminder: one request at most.
const detailCache = new Map(); // reminderId -> filled item
const withDetails = async (item) => {
  if (item.dateStart) return item;
  if (detailCache.has(item.reminderId)) return detailCache.get(item.reminderId);
  try {
    const res = await fetch(
      `${API_BASE_URL}/${item.entityType}/${item.entityId}`,
      { headers: headers() },
    );
    if (!res.ok) return item;
    const r = await res.json();
    const filled = {
      ...item,
      name: item.name || r.name || "",
      dateStart: r.dateStart || null,
      dateEnd: r.dateEnd || null,
      parentName: item.parentName || r.parentName || null,
      joinUrl: item.joinUrl || r.joinUrl || null,
    };
    detailCache.set(item.reminderId, filled);
    return filled;
  } catch {
    return item;
  }
};

/** → { supported: boolean, items: [...] } */
export const fetchServerPopups = async () => {
  if (unsupported || Date.now() < retryAt) return { supported: false, items: [] };

  const tryOne = async (path) => {
    const res = await fetch(`${API_BASE_URL}/${path}`, { headers: headers() });
    if (res.status === 401) {
      handleAuthError(res);
      throw new Error("Signed out");
    }
    if (!res.ok) {
      const err = new Error(`Popup notifications ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  let outage = false;
  const order = workingEndpoint ? [workingEndpoint] : ENDPOINTS;
  for (const path of order) {
    try {
      const body = await tryOne(path);
      workingEndpoint = path;
      const items = flatten(body)
        .map(toItem)
        .filter((x) => x.reminderId && (x.entityType === "Meeting" || x.entityType === "Call"));
      return { supported: true, items: await Promise.all(items.map(withDetails)) };
    } catch (err) {
      // Once a route has worked, a failure is temporary (network, server):
      // report it and keep using that route — switching to the fallback now
      // could show the same reminder twice.
      if (workingEndpoint) throw err;
      // Otherwise 400/403/404/405, or a request the browser could not make
      // at all (an unknown route often fails its CORS check): this route is
      // not available — try the next one.
      if (err?.message === "Signed out") throw err;
      // No status = no readable answer at all: down, or a route that does not
      // exist. Only a clear 4xx says "not here"; anything else may recover.
      if (!err?.status || err.status >= 500) outage = true;
    }
  }
  // Neither route answered: use the app's own reminders, for this session or
  // until the server is back.
  if (outage) retryAt = Date.now() + RETRY_MS;
  else unsupported = true;
  return { supported: false, items: [] };
};

/** Dismiss one server reminder (the id from the list, not the meeting id). */
export const removeServerPopup = async (reminderId) => {
  const res = await fetch(`${API_BASE_URL}/Activities/action/removePopupNotification`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ id: reminderId }),
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error(`Could not dismiss reminder (${res.status})`);
  }
  return true;
};
