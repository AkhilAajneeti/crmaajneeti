const dayNumber = (value) => {
  const [y, m, d] = String(value ?? "").slice(0, 10).split("-").map(Number);
  return y && m && d ? Date.UTC(y, m - 1, d) / 86400000 : NaN;
};

/**
 * Days taken by one "Leave" request. `leaveConsumed` is what was typed in the
 * form and what the table shows; the dates are only used when it was left empty.
 */
export const getLeaveDays = (request) => {
  const consumed = Number(request?.leaveConsumed);
  if (consumed > 0) return consumed;

  const span = dayNumber(request?.endDate) - dayNumber(request?.startDate) + 1;
  return span > 0 ? span : 1;
};

/**
 * Numbers for the cards. Full-day leave is in days, the rest one per request.
 * A "Leave" request can be entered with half a day (0.5, 1.5): the whole days
 * count as full day and the half as a half day, never as part of a full one.
 */
export const summariseLeaves = (requests = []) => {
  const sum = { total: 0, short: 0, half: 0, full: 0, fullRequests: 0 };

  requests.forEach((r) => {
    const type = r?.requestType;
    if (type === "SLC") return;

    if (type === "Leave") {
      const days = getLeaveDays(r);
      const whole = Math.floor(days);
      const half = days > whole ? 1 : 0;
      sum.full += whole;
      sum.half += half;
      sum.total += whole + half;
      if (whole) sum.fullRequests += 1;
      return;
    }

    if (type === "Short Leave") sum.short += 1;
    if (type === "Half Day") sum.half += 1;
    sum.total += 1;
  });

  return sum;
};
