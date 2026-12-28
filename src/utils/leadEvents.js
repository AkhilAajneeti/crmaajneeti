/**
 * "A lead was just saved", told to whoever keeps a copy of lead data outside
 * the page that saved it — today the follow-up pop-ups, which must not ring
 * for a follow-up that has been moved. Reaches every open CRM tab.
 */
const EVENT = "crm:lead-saved";
const KEY = "crm_lead_saved_at"; // other tabs hear about it through storage

export const announceLeadSaved = () => {
  window.dispatchEvent(new Event(EVENT));
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // storage blocked: this tab still knows
  }
};

/** Calls `fn` after a lead is saved in any tab. Returns the unsubscriber. */
export const onLeadSaved = (fn) => {
  const onStorage = (e) => e.key === KEY && fn();
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
};
