const dayNumber = (value) => {
  const [y, m, d] = String(value ?? "").slice(0, 10).split("-").map(Number);
  return y && m && d ? Date.UTC(y, m - 1, d) / 86400000 : NaN;
};

/**
 * Days taken by one full-day request. `leaveConsumed` is the server's own
 * figure and what the table shows; the dates are only used when it is missing.
 */
export const getLeaveDays = (request) => {
  const consumed = Number(request?.leaveConsumed);
  if (consumed > 0) return consumed;

  const span = dayNumber(request?.endDate) - dayNumber(request?.startDate) + 1;
  return span > 0 ? span : 1;
};

export const sumLeaveDays = (requests) =>
  Math.round(requests.reduce((sum, r) => sum + getLeaveDays(r), 0) * 100) / 100;
