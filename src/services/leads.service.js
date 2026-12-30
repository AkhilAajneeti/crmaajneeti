import { announceLeadSaved } from "utils/leadEvents";
import { handleAuthError } from "utils/authError";
import { API_BASE_URL } from "utils/apiConfig";
// cache services?
const CACHE_KEY = "leads_count_cache";
const CACHE_TTL = 1000 * 60 * 10; // 10 min
const leadsCountCache = new Map();
// 🔥 helpers
const getLocalCache = () => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) || {};
  } catch {
    return {};
  }
};

const setLocalCache = (key, value) => {
  const cache = getLocalCache();
  cache[key] = {
    value,
    timestamp: Date.now(),
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
};

// 🔥 Stable cache key (prevents order issues)
const countCacheKey = (filters) =>
  JSON.stringify(
    filters.map((f) => ({
      ...f,
      value: Array.isArray(f.value) ? [...f.value].sort() : f.value,
    })),
  );

const DATE_TYPES = [
  "today",
  "yesterday",
  "currentMonth",
  "lastMonth",
  "lastSevenDays", // ✅ FIXED
  "between",
  "before",
  "after",
];

const countQuery = (filters) =>
  filters
    .map((f, i) => {
      let q = `whereGroup[${i}][type]=${f.type}&whereGroup[${i}][attribute]=${f.attribute}`;

      // ✅ value handling
      if (Array.isArray(f.value)) {
        f.value.forEach((v) => {
          q += `&whereGroup[${i}][value][]=${encodeURIComponent(v)}`;
        });
      } else if (f.value != null && f.value !== "") {
        q += `&whereGroup[${i}][value]=${encodeURIComponent(f.value)}`;
      }

      // ✅ dateTime flag (based on backend support)
      if (DATE_TYPES.includes(f.type)) {
        q += `&whereGroup[${i}][dateTime]=true`;
      }

      return q;
    })
    .join("&");

// The same URL asked for twice at once is one request. `urgent` goes out now;
// everything else waits a tick, so the KPI cards are ahead of the charts,
// whose effects React happens to run first.
const inFlight = new Map();
const getJsonOnce = (url, urgent) => {
  if (inFlight.has(url)) return inFlight.get(url);
  const run = async () => {
    if (!urgent) await new Promise((r) => setTimeout(r, 0));
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        token: localStorage.getItem("auth_token"),
      },
    });
    if (!res.ok) {
      const errorText = await res.text();
      console.error("❌ API Error:", res.status, errorText);
      handleAuthError(res);
      throw new Error("Failed to fetch leads count");
    }
    return res.json();
  };
  const p = run().finally(() => inFlight.delete(url));
  inFlight.set(url, p);
  return p;
};

//industry chart
export const fetchLeadsCount = async (filters = [], { urgent = false } = {}) => {
  const cacheKey = countCacheKey(filters);

  // ✅ 1. MEMORY CACHE
  const cached = leadsCountCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.value;
  }

  // ✅ 2. LOCAL STORAGE CACHE
  const localCache = getLocalCache();
  const localItem = localCache[cacheKey];

  if (localItem && Date.now() - localItem.timestamp < CACHE_TTL) {
    leadsCountCache.set(cacheKey, localItem);
    return localItem.value;
  }

  // 🔥 3. API CALL
  const data = await getJsonOnce(
    `${API_BASE_URL}/Lead?${countQuery(filters)}&maxSize=1`,
    urgent,
  );
  const total = data.total || 0;

  // ✅ SAVE CACHE
  const cacheEntry = {
    value: total,
    timestamp: Date.now(),
  };

  leadsCountCache.set(cacheKey, cacheEntry);
  setLocalCache(cacheKey, total);

  return total;
};

// Leads per value of one field ("how many per sector"), plus the total.
//
// One count request per value meant 35 requests for the sector chart alone.
// Instead the matching leads are listed with just the fields needed and counted
// here. If the list is too long for that to be cheaper, or does not add up to
// the server's own total, it falls back to one count per value.
const GROUP_PAGE = 200;
const GROUP_SELECT = "id,cSector,status,source";
const groupCache = new Map();
// The database compares text this way too.
const sameText = (v) => String(v ?? "").trimEnd().toLowerCase();

const listForGrouping = async (filters, maxPages) => {
  const key = countCacheKey(filters);
  const cached = groupCache.get(key);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.rows;

  const page = (n) =>
    getJsonOnce(
      `${API_BASE_URL}/Lead?select=${GROUP_SELECT}&maxSize=${GROUP_PAGE}&offset=${n * GROUP_PAGE}&orderBy=createdAt&order=desc&${countQuery(filters)}`,
    );

  const first = await page(0);
  const total = Number(first?.total);
  if (!(total >= 0)) return null;
  const pages = Math.ceil(total / GROUP_PAGE);
  if (pages > maxPages) return null;

  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => page(i + 1)),
  );
  const byId = new Map();
  [first, ...rest].forEach((r) =>
    (r?.list || []).forEach((lead) => byId.set(lead.id, lead)),
  );
  if (byId.size !== total) return null;

  const rows = [...byId.values()];
  groupCache.set(key, { rows, timestamp: Date.now() });
  return rows;
};

export const fetchLeadsCountsBy = async (filters, attribute, values) => {
  // Up to five pages, and never more requests than counting would take.
  const maxPages = Math.min(5, values.length - 1);
  const rows = await listForGrouping(filters, maxPages).catch(() => null);

  if (rows) {
    const tally = {};
    rows.forEach((lead) => {
      const k = sameText(lead[attribute]);
      tally[k] = (tally[k] || 0) + 1;
    });
    return {
      counts: values.map((v) => tally[sameText(v)] || 0),
      total: rows.length,
    };
  }

  const counts = await Promise.all(
    values.map((value) =>
      fetchLeadsCount([...filters, { type: "equals", attribute, value }]),
    ),
  );
  return { counts, total: await fetchLeadsCount(filters) };
};

// Leads per source between two dates, for the source chart. The total comes
// first: the chart above it asks for the same ones, so it is normally free,
// and it tells whether listing the leads is worth it.
export const fetchSourceCounts = async (filters, sources) => {
  const total = await fetchLeadsCount(filters);
  if (total === 0) return sources.map(() => 0);
  if (total <= GROUP_PAGE * (sources.length - 1)) {
    return (await fetchLeadsCountsBy(filters, "source", sources)).counts;
  }
  return Promise.all(
    sources.map((source) =>
      fetchLeadsCount([
        ...filters,
        { type: "in", attribute: "source", value: [source] },
      ]),
    ),
  );
};

//fech only monthly leads
export const fetchLeads = async () => {
  const token = localStorage.getItem("auth_token");
  const user = JSON.parse(localStorage.getItem("login_object"));

  const res = await fetch(`${API_BASE_URL}/Lead`, {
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

// update for leads filter
export const fetchNewLeads = async ({ limit, page, filters = {}, sort }) => {
  const token = localStorage.getItem("auth_token");
  const offset = (page - 1) * limit;

  // ✅ SORT — EspoCRM expects orderBy=<field>&order=asc|desc
  const orderBy = sort?.key || "createdAt";
  const order = sort?.direction === "asc" ? "asc" : "desc";

  let where = [];

  // ✅ DATE FILTER
  if (filters.dateType) {
    const type = filters.dateType;

    switch (type) {
      // ✅ simple types
      case "today":
      case "lastSevenDays":
      case "currentMonth":
      case "lastMonth":
      case "nextMonth":
      case "currentQuarter":
      case "lastQuarter":
      case "currentYear":
      case "lastYear":
      case "past":
      case "future":
      case "ever":
      case "isEmpty":
        where.push({
          type,
          attribute: "createdAt",
          dateTime: true,
        });
        break;

      case "on":
      case "before":
      case "after":
        if (filters.closeDateFrom) {
          where.push({
            type,
            attribute: "createdAt",
            value: filters.closeDateFrom,
            dateTime: true,
          });
        }
        break;

      case "between":
        if (filters.closeDateFrom && filters.closeDateTo) {
          where.push({
            type,
            attribute: "createdAt",
            value: [filters.closeDateFrom, filters.closeDateTo],
            dateTime: true,
          });
        }
        break;

      case "lastXDays":
      case "afterXDays":
        if (filters.xDays) {
          where.push({
            type,
            value: filters.xDays,
          });
        }
        break;
    }
  }

  // ✅ NEXT CONTACT FILTER
  // Independent of the created-date filter above and ANDed with it, so the two
  // can be combined. Same option set, different attribute.
  if (filters.nextContactType) {
    const type = filters.nextContactType;
    const attribute = "cNextContact";

    switch (type) {
      case "today":
      case "lastSevenDays":
      case "currentMonth":
      case "lastMonth":
      case "nextMonth":
      case "currentQuarter":
      case "lastQuarter":
      case "currentYear":
      case "lastYear":
      case "past":
      case "future":
      case "ever":
      case "isEmpty":
        where.push({ type, attribute, dateTime: true });
        break;

      case "on":
      case "before":
      case "after":
        if (filters.nextContactFrom) {
          where.push({
            type,
            attribute,
            value: filters.nextContactFrom,
            dateTime: true,
          });
        }
        break;

      case "between":
        if (filters.nextContactFrom && filters.nextContactTo) {
          where.push({
            type,
            attribute,
            value: [filters.nextContactFrom, filters.nextContactTo],
            dateTime: true,
          });
        }
        break;

      case "lastXDays":
      case "afterXDays":
        if (filters.nextContactXDays) {
          where.push({
            type,
            attribute,
            value: filters.nextContactXDays,
            dateTime: true,
          });
        }
        break;
    }
  }

  // ✅ OTHER FILTERS
  if (filters.search) {
    where.push({
      type: "like",
      attribute: "name",
      value: `%${filters.search}%`,
    });
  }

  // Status accepts one value or several. The saved view-state from before
  // multi-select held a plain string, so both shapes are handled rather than
  // breaking for anyone with a filter already stored.
  if (Array.isArray(filters.status)) {
    if (filters.status.length) {
      where.push({
        type: "in",
        attribute: "status",
        value: filters.status,
      });
    }
  } else if (filters.status) {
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
  // update on 21 dec
  if (Array.isArray(filters.sector)) {
    if (filters.sector.length) {
      where.push({
        type: "in",
        attribute: "cSector",
        value: filters.sector,
      });
    }
  } else if (filters.sector) {
    where.push({
      type: "equals",
      attribute: "cSector",
      value: filters.sector,
    });
  }

  if (filters.assignUser) {
    where.push({
      type: "equals",
      attribute: "assignedUserId",
      value: filters.assignUser,
    });
  }

  // ✅ QUERY BUILDER (FIXED)
  const query = where
    .map((f, i) => {
      let q = `whereGroup[${i}][type]=${f.type}`;

      // 🔥 ALWAYS ensure attribute for safety (backend crash fix)
      const attribute = f.attribute || "createdAt";
      q += `&whereGroup[${i}][attribute]=${attribute}`;

      // value
      if (Array.isArray(f.value)) {
        f.value.forEach((v) => {
          q += `&whereGroup[${i}][value][]=${encodeURIComponent(v)}`;
        });
      } else if (f.value !== undefined && f.value !== "") {
        q += `&whereGroup[${i}][value]=${encodeURIComponent(f.value)}`;
      }

      // 🔥 ensure datetime for date filters
      if (
        f.dateTime ||
        [
          "today",
          "lastSevenDays",
          "currentMonth",
          "lastMonth",
          "between",
          "before",
          "after",
        ].includes(f.type)
      ) {
        q += `&whereGroup[${i}][dateTime]=true`;
      }

      return q;
    })
    .join("&");

  const baseUrl = `${API_BASE_URL}/Lead?maxSize=${limit}&offset=${offset}&orderBy=${orderBy}&order=${order}`;

  const url = query ? `${baseUrl}&${query}` : baseUrl;

  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      token,
    },
  });

  if (!res.ok) {
    console.error("API FAILED:", res.status);
    throw new Error("Failed to fetch leads");
  }

  return await res.json();
};

export const fetchLeadsById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Lead/${id}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      token: token, // ✅ backend expects this
    },
  });
  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch accounts by id");
  }
  return await res.json();
};

export const createLead = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Lead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("API ERROR:", text);
    throw new Error("Lead is not created", text);
  }
  announceLeadSaved();
  // The body was already consumed by res.text() above — calling res.json()
  // here would throw "body has already been read" even on a successful POST.
  return text ? JSON.parse(text) : null;
};

export const updateLead = async (id, payload) => {
  const token = localStorage.getItem("auth_token");

  const res = await fetch(`${API_BASE_URL}/Lead/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      token: token,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || "Lead update failed");
  }

  announceLeadSaved();
  return res.json();
};

export const deleteLead = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Lead/${id}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", token: token },
  });
  if (!res.ok) {
    throw new Error("Failed to delete contact");
  }
  return res.json();
};
export const bulkDeleteleads = async (ids = []) => {
  return Promise.all(ids.map((id) => deleteLead(id)));
};

// --------------Stream-----------
//fetch by Streams
export const leadStreamById = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Lead/${id}/stream`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      token: token,
    },
  });

  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's stream");
  }
  return await res.json();
};
export const updateStream = async (id, payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Lead/${id}/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      token: token,
    },
  });

  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's stream");
  }
  return await res.json();
};

//delete activity with notes api
export const deleteActivity = async (id) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Note/${id}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", token: token },
  });
  if (!res.ok) {
    throw new Error("Failed to delete Activity");
  }
  return res.json();
};

//create strean
export const createLeadActivity = async (payload) => {
  const token = localStorage.getItem("auth_token");
  const res = await fetch(`${API_BASE_URL}/Note`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token: token },

    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error("API ERROR:", text);
    throw new Error("Activity is not created", text);
  }
  // EspoCRM returns array
  return res.json();
};

// Meet call related Activities

export const leadActivitesById = async (id) => {
  const token = localStorage.getItem("auth_token");

  const res = await fetch(`${API_BASE_URL}/Activities/Lead/${id}/activities`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      token: token,
    },
  });

  if (!res.ok) {
    handleAuthError(res);
    throw new Error("Failed to fetch User's Activties");
  }
  return await res.json();
};

// for dashboard
// 🔥 GLOBAL CACHE (top of file)

// const CACHE_TTL = 1000 * 60 * 5; // 5 minutes

export const fetchThisMonthLeadsCount = async () => {
  const token = localStorage.getItem("auth_token");

  const startOfMonth = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1,
  ).toISOString();

  const endOfMonth = new Date().toISOString();

  const res = await fetch(
    `${API_BASE_URL}/Lead?where[0][type]=between&where[0][attribute]=createdAt&where[0][value][]=${startOfMonth}&where[0][value][]=${endOfMonth}&maxSize=1`,
    {
      headers: {
        "Content-Type": "application/json",
        token,
      },
    },
  );

  const data = await res.json();

  return data.total; // 🔥 ONLY COUNT
};

export const clearLeadsCache = () => {
  localStorage.removeItem("leads_count_cache"); // local cache
  leadsCountCache.clear(); // memory cache
};
