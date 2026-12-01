/**
 * Collapsed/expanded state for the desktop sidebar.
 *
 * This lives outside the Sidebar component because the control that toggles
 * it is now in the Header, and the two are siblings — neither can own state
 * the other needs. A tiny event-backed store keeps them in step without
 * threading a prop through every page.
 */

const KEY = "sidebar_collapsed";
const EVENT = "sidebar-collapse-change";

export const readCollapsed = () => {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    // Private mode / storage disabled — start expanded.
    return false;
  }
};

export const setCollapsed = (next) => {
  try {
    localStorage.setItem(KEY, String(next));
  } catch {
    // Not fatal: the change still applies for this session.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  return next;
};

export const toggleCollapsed = () => setCollapsed(!readCollapsed());

/**
 * Call `onChange` whenever the state changes, in this tab (custom event) or
 * another one (storage event). Returns an unsubscribe function.
 */
export const subscribeCollapsed = (onChange) => {
  const handleLocal = (e) => onChange(e.detail);
  const handleStorage = (e) => {
    if (e.key === KEY) onChange(readCollapsed());
  };

  window.addEventListener(EVENT, handleLocal);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(EVENT, handleLocal);
    window.removeEventListener("storage", handleStorage);
  };
};
