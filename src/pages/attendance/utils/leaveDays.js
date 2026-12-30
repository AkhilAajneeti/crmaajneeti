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
 * Numbers for the cards. The request type alone decides the card. `total` is
 * leave requests, so with the contribution credits (SLC) it adds up to the
 * list. Full day is in days, exactly as entered, so it can be 13.5.
 */
export const summariseLeaves = (requests = []) => {
  const sum = { total: 0, short: 0, half: 0, full: 0, fullRequests: 0 };

  requests.forEach((r) => {
    const type = r?.requestType;
    if (type === "SLC") return;
    sum.total += 1;

    if (type === "Short Leave") sum.short += 1;
    if (type === "Half Day") sum.half += 1;
    if (type === "Leave") {
      sum.full += getLeaveDays(r);
      sum.fullRequests += 1;
    }
  });

  // Adding decimals can leave 13.500000000000002.
  sum.full = Math.round(sum.full * 100) / 100;
  return sum;
};
