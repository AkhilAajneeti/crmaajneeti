import { API_BASE_URL } from "utils/apiConfig";
import { handleAuthError } from "utils/authError";
import { toEspoUtc } from "utils/espoDate";

// Closed statuses, dropped by the server too; the popup re-checks with
// isClosedLeadStatus, the rule the dashboard's follow-up panel uses.
const CLOSED_FOR_QUEUE = ["Converted", "Dead", "Duplicate", "Invalid", "Not interested", "Z Old Leads"];

const FIELDS = "id,name,status,phoneNumber,cNextContact,cProject,createdAt,assignedUserName";

/**
 * The signed-in user's open leads whose next contact falls TODAY (local day),
 * soonest first. One small request: assignee, status and the day's window
 * are all filtered by the server, and only the fields the popup shows come
 * back.
 */
export const fetchTodayFollowUps = async (userId) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const clauses = [
    ["equals", "assignedUserId", userId],
    ["notIn", "status", CLOSED_FOR_QUEUE],
    ["greaterThanOrEquals", "cNextContact", toEspoUtc(start)],
    ["lessThan", "cNextContact", toEspoUtc(end)],
  ];
  const where = clauses
    .map(([type, attribute, value], i) => {
      const head = `whereGroup[${i}][type]=${type}&whereGroup[${i}][attribute]=${attribute}`;
      return Array.isArray(value)
        ? head + value.map((v, j) => `&whereGroup[${i}][value][${j}]=${encodeURIComponent(v)}`).join("")
        : `${head}&whereGroup[${i}][value]=${encodeURIComponent(value)}`;
    })
    .join("&");

  const res = await fetch(
    `${API_BASE_URL}/Lead?maxSize=200&offset=0&orderBy=cNextContact&order=asc` +
      `&select=${encodeURIComponent(FIELDS)}&${where}`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        token: localStorage.getItem("auth_token"),
      },
    },
  );
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Could not load today's follow-ups");
  }
  return res.json();
};
