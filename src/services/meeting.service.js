import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
import { toEspoUtc } from "utils/espoDate";
export const fetchMeeting = async () => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Meeting`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token,
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch accounts");
  }
  return await res.json();
};

// Sortable columns, and what the API calls them.
const MEETING_SORT = { name: "name", status: "status", dateStart: "dateStart" };

/**
 * One page of meetings.
 *
 * The date filter is on the MEETING date (dateStart) — "Today" means meetings
 * happening today, not meetings created today.
 */
export const fetchAllMeeting = async ({ limit, page, filters, sort }) => {
  const token = localStorage.getItem("auth_token");
  const offset = (page - 1) * limit;
  let where = [];

  // Day bounds are worked out in local time, then sent in UTC — how
  // EspoCRM stores dateStart. (Local midnight in India is 18:30 UTC the day
  // before.)
  const toEspo = (d) => toEspoUtc(d);
  const dayStart = (d) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  const dayEnd = (d) => {
    const x = new Date(d);
    x.setHours(23, 59, 59, 0);
    return x;
  };
  const addDays = (d, n) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  // "YYYY-MM-DD" from a date input, read as a LOCAL day.
  const parseDay = (v) => {
    const [y, m, d] = String(v || "").split("-").map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
  };
  const between = (a, b) =>
    where.push({ type: "between", attribute: "dateStart", value: [toEspo(a), toEspo(b)] });

  const today = new Date();
  // The filter bar stores its date inputs as startDate / endDate.
  const from = parseDay(filters.startDate);
  const to = parseDay(filters.endDate);

  switch (filters.dateType) {
    case "today":
      between(dayStart(today), dayEnd(today));
      break;
    case "tomorrow":
      between(dayStart(addDays(today, 1)), dayEnd(addDays(today, 1)));
      break;
    case "yesterday":
      between(dayStart(addDays(today, -1)), dayEnd(addDays(today, -1)));
      break;
    case "next7Days":
      between(dayStart(today), dayEnd(addDays(today, 7)));
      break;
    case "last7Days":
      between(dayStart(addDays(today, -7)), dayEnd(today));
      break;
    case "between":
      if (from && to) between(dayStart(from), dayEnd(to));
      break;
    case "before":
      if (from) where.push({ type: "lessThan", attribute: "dateStart", value: toEspo(dayStart(from)) });
      break;
    case "after":
      if (from) where.push({ type: "greaterThan", attribute: "dateStart", value: toEspo(dayEnd(from)) });
      break;
    case "currentMonth":
      between(
        new Date(today.getFullYear(), today.getMonth(), 1),
        dayEnd(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
      );
      break;
    case "lastMonth":
      between(
        new Date(today.getFullYear(), today.getMonth() - 1, 1),
        dayEnd(new Date(today.getFullYear(), today.getMonth(), 0)),
      );
      break;
    default:
      break;
  }
  // ✅ OTHER FILTERS
  if (filters.search) {
    where.push({
      type: "like",
      attribute: "name",
      value: `%${filters.search}%`,
    });
  }

  if (filters.status) {
    where.push({
      type: "equals",
      attribute: "status",
      value: filters.status,
    });
  }

  if (filters.source) {
    where.push({
      type: "equals",
      attribute: "source",
      value: filters.source,
    });
  }

  if (filters.assignUser) {
    where.push({
      type: "equals",
      attribute: "assignedUserId",
      value: filters.assignUser,
    });
  }
  const query = where
    .map((f, i) => {
      let q = `where[${i}][type]=${f.type}&where[${i}][attribute]=${f.attribute}`;

      if (Array.isArray(f.value)) {
        f.value.forEach((v) => {
          q += `&where[${i}][value][]=${encodeURIComponent(v)}`;
        });
      } else if (f.value !== undefined) {
        q += `&where[${i}][value]=${encodeURIComponent(f.value)}`;
      }

      return q;
    })
    .join("&");


  const orderBy = MEETING_SORT[sort?.key] || "dateStart";
  const order = sort?.direction === "asc" ? "asc" : "desc";
  const baseUrl = `${API_BASE_URL}/Meeting?maxSize=${limit}&offset=${offset}&orderBy=${orderBy}&order=${order}`;

  const url = query ? `${baseUrl}&${query}` : baseUrl;

  // console.log("FINAL API:", url);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch accounts");
  }


  return res.json();
};
export const fetchMeetingById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Meeting/${id}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch meeting by id");
  }
  return await res.json();
};

export const createMeeting = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Meeting`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });
  // Read the body once: it was read as text and then again as JSON, which
  // throws — so every successful create was reported as a failure.
  const text = await res.text();
  if (!res.ok) {
    console.error("API ERROR:", text);
    throw new Error(text || "Meeting could not be created");
  }
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

export const updateMeeting = async (id, payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/Meeting/${id}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",

        token: token,
      },
      body: JSON.stringify(payload),
    },
  );


  if (!res.ok) {
    handleAuthError(res);
    const text = await res.text().catch(() => "");
    throw new Error(text || "Meeting update failed");
  }

  return await res.json();
};

export const deleteMeeting = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/Meeting/${id}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json", token: token },
    },
  );
  if (!res.ok) {
    throw new Error("Failed to delete Meeting");
  }
  return res.json();
};
export const bulkDeleteMeeting = async (ids = []) => {
  return Promise.all(ids.map((id) => deleteMeeting(id)));
};

// --------------Stream-----------
//fetch by Streams
export const meetingStreamById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/Meeting/${id}/stream`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        token: token,
      },
    },
  );

  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's stream");
  }
  return await res.json();
};

//delete activity with notes api
export const deleteActivity = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/Note/${id}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json", token: token },
    },
  );
  if (!res.ok) {
    throw new Error("Failed to delete Activity");
  }
  return res.json();
};

//create strean
export const createMeetingStream = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Note`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    handleAuthError(res);
    const text = await res.text().catch(() => "");
    console.error("API ERROR:", text);
    throw new Error(text || "Activity could not be created");
  }
  // EspoCRM returns array
  return await res.json();
};

// Meet call related Activities

export const leadActivitesById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(
    `${API_BASE_URL}/Activities/Lead/${id}/activities`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",

        token: token,
      },
    },
  );

  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's Activties");
  }
  return await res.json();
};

// --- Reminders -----------------------------------------------------------------
/**
 * The meetings a user should be reminded about: Planned, starting between an
 * hour ago and `daysAhead` days from now, with the user among the attendees
 * (the assigned user is always one — the form adds them).
 *
 * Reminders live on the full record, not the list, so each meeting's detail
 * is fetched — but only again when the meeting has changed (modifiedAt), so
 * a 2-minute poll costs one small list request almost every time.
 */
const reminderDetailCache = new Map(); // id -> { modifiedAt, record }

export const fetchMeetingsForReminders = async (userId, { daysAhead = 2 } = {}) => {
  const token = localStorage.getItem("auth_token");
  const now = Date.now();
  const from = toEspoUtc(new Date(now - 60 * 60 * 1000));
  const to = toEspoUtc(new Date(now + daysAhead * 86400000));

  const build = (clauses) =>
    clauses
      .map((f, i) => {
        let q = `whereGroup[${i}][type]=${f.type}&whereGroup[${i}][attribute]=${f.attribute}`;
        if (Array.isArray(f.value)) {
          f.value.forEach((v) => {
            q += `&whereGroup[${i}][value][]=${encodeURIComponent(v)}`;
          });
        } else {
          q += `&whereGroup[${i}][value]=${encodeURIComponent(f.value)}`;
        }
        return q;
      })
      .join("&");

  const base = [
    { type: "equals", attribute: "status", value: "Planned" },
    { type: "between", attribute: "dateStart", value: [from, to] },
  ];
  const select = "id,name,dateStart,dateEnd,modifiedAt,parentName,parentType,joinUrl";
  const get = async (who) => {
    const res = await fetch(
      `${API_BASE_URL}/Meeting?maxSize=100&orderBy=dateStart&order=asc&select=${select}&${build([...base, who])}`,
      { headers: { "Content-Type": "application/json", token } },
    );
    if (!res.ok) {
      handleAuthError(res);
      const err = new Error(`Reminder meetings failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return (await res.json())?.list || [];
  };

  let list;
  try {
    list = await get({ type: "linkedWith", attribute: "users", value: [userId] });
  } catch (err) {
    // Older servers may not filter on the attendee link: fall back to owner.
    if (err?.status !== 400) throw err;
    list = await get({ type: "equals", attribute: "assignedUserId", value: userId });
  }

  return Promise.all(
    list.map(async (m) => {
      const cached = reminderDetailCache.get(m.id);
      if (cached && cached.modifiedAt === m.modifiedAt) return { ...m, reminders: cached.reminders };
      try {
        const full = await fetchMeetingById(m.id);
        const reminders = Array.isArray(full?.reminders) ? full.reminders : [];
        reminderDetailCache.set(m.id, { modifiedAt: m.modifiedAt, reminders });
        return { ...m, reminders };
      } catch {
        return { ...m, reminders: [] };
      }
    }),
  );
};
