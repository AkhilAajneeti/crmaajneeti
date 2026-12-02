/**
 * What to do when the API rejects a request.
 *
 * Every service used to inline this:
 *
 *   if (res.status === 401 || res.status === 403) {
 *     localStorage.clear();
 *     window.location.href = "/login";
 *   }
 *
 * Two things were wrong with it, in 61 copies.
 *
 * 1. 403 is not an expired session. 401 means "I don't know who you are";
 *    403 means "I know exactly who you are, and you may not have THIS".
 *    EspoCRM answers 403 for a record outside your scope, a field your role
 *    cannot read, an entity you lack access to. Signing someone out because
 *    they opened a lead they do not own is a permissions message handled as
 *    an authentication failure.
 *
 * 2. `localStorage.clear()` removes everything, not just the session — the
 *    colour mode, the sidebar state, any cached preference. Even a genuine
 *    expiry has no business touching those.
 */

// Only these keys constitute "being signed in". Everything else in storage
// is preference data and survives a logout.
const SESSION_KEYS = ["auth_token", "login_object", "acl", "isAuthenticated"];

export const clearSession = () => {
  SESSION_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Private mode / blocked storage: nothing to clear, nothing to fail.
    }
  });
};

/**
 * Ends the session and sends the user to /login — but only for a real
 * authentication failure.
 *
 * @param {Response} res fetch response
 * @returns {boolean} true if the user was signed out, so callers can skip
 *                    their own error handling when the page is navigating.
 */
export const handleAuthError = (res) => {
  if (res?.status !== 401) return false;

  clearSession();

  // Guard against a redirect loop if a request 401s while already on the
  // login page — the old code would reload it endlessly.
  if (
    typeof window !== "undefined" &&
    !window.location.pathname.startsWith("/login")
  ) {
    window.location.href = "/login";
  }

  return true;
};

/**
 * True when a response is a permission refusal rather than a dead session.
 * Callers can use this to show "You don't have access to this" instead of
 * a generic failure.
 */
export const isForbidden = (res) => res?.status === 403;
