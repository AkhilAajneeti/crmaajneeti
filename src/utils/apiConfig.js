/**
 * Where the API lives.
 *
 * The gateway host was written out in 129 places, so pointing the app at a
 * staging gateway meant a find-and-replace across the whole codebase — and
 * one missed occurrence would have had staging quietly writing to production
 * data.
 *
 * `VITE_API_BASE_URL` overrides it when set. The fallback is the production
 * gateway, so existing builds and local development behave exactly as before
 * with no env file present.
 */
export const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  "https://gateway.aajneetiadvertising.com";

/** Build a full endpoint URL. `apiUrl("/Lead")` -> ".../Lead" */
export const apiUrl = (path = "") =>
  `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
