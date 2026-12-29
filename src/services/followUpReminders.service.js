import { API_BASE_URL } from "utils/apiConfig";
import { handleAuthError } from "utils/authError";
import { toEspoUtc } from "utils/espoDate";

// Closed statuses, dropped by the server too; the popup re-checks with
// isClosedLeadStatus, the rule the dashboard's follow-up panel uses.
export const CLOSED_FOR_QUEUE = ["Converted", "Dead", "Duplicate", "Invalid", "Not interested", "Z Old Leads"];

const FIELDS = "id,name,status,phoneNumber,cNextContact,cProject,createdAt,assignedUserName";

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

// The signed-in user's open leads matching `clauses`. One small request: the
// server does the filtering and only the fields the pop-ups show come back.
const fetchMine = async (userId, clauses, { maxSize, order }) => {
  const where = [
    ["equals", "assignedUserId", userId],
    ["notIn", "status", CLOSED_FOR_QUEUE],
    ...clauses,
  ]
    .map(([type, attribute, value], i) => {
      const head = `whereGroup[${i}][type]=${type}&whereGroup[${i}][attribute]=${attribute}`;
      return Array.isArray(value)
        ? head + value.map((v, j) => `&whereGroup[${i}][value][${j}]=${encodeURIComponent(v)}`).join("")
        : `${head}&whereGroup[${i}][value]=${encodeURIComponent(value)}`;
    })
    .join("&");

  const res = await fetch(
    `${API_BASE_URL}/Lead?maxSize=${maxSize}&offset=0&orderBy=cNextContact&order=${order}` +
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
    throw new Error("Could not load follow-ups");
  }
  return res.json();
};

/** Follow-ups due TODAY (local day), soonest first. */
export const fetchTodayFollowUps = (userId) => {
  const start = startOfToday();
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return fetchMine(
    userId,
    [
      ["greaterThanOrEquals", "cNextContact", toEspoUtc(start)],
      ["lessThan", "cNextContact", toEspoUtc(end)],
    ],
    { maxSize: 200, order: "asc" },
  );
};

/** Follow-ups from before today, latest first; `total` counts them all. */
export const fetchOverdueFollowUps = (userId) =>
  fetchMine(userId, [["lessThan", "cNextContact", toEspoUtc(startOfToday())]], {
    maxSize: 20,
    order: "desc",
  });
