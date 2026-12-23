import { useCallback, useEffect, useState } from "react";

/**
 * Ticked-row selection that survives the list page remounting — but only
 * while the user stays inside the same module.
 *
 * Why: opening Mass Update moves e.g. /tasks → /Task/mass-update. That is a
 * different route, so the page component remounts and a plain useState comes
 * back empty: the drawer showed "(0)" and updated nothing.
 *
 * Rules:
 *  - Kept across remounts while the URL stays on this module's list path or
 *    its /<Entity>/... drawer routes (view, edit, mass-update, Cancel back).
 *  - Dropped when the page unmounts to anywhere else (Dashboard, another
 *    module), so old ticks never come back later on a page nobody is viewing.
 *  - `dropCarried()` clears it at once — call it when a bulk action starts.
 *    The handler finishes after the drawer has navigated away, on an
 *    unmounted instance, so its own setSelected([]) cannot reach the new page.
 *  - Memory only: a reload starts with nothing ticked.
 */
const store = {};

const belongsHere = (listPath, entity) => {
  const path = window.location.pathname.toLowerCase();
  return (
    path === listPath.toLowerCase() ||
    path.startsWith(`${listPath.toLowerCase()}/`) ||
    path.startsWith(`/${entity.toLowerCase()}/`)
  );
};

export const useCarriedSelection = (listPath, entity) => {
  const key = entity;
  const [selected, setSelected] = useState(() => store[key] || []);

  useEffect(() => {
    store[key] = selected;
  }, [key, selected]);

  // Cleanup runs after the router has already changed the URL, so the new
  // location tells us whether the user is still inside this module.
  useEffect(
    () => () => {
      if (!belongsHere(listPath, entity)) store[key] = [];
    },
    [key, listPath, entity],
  );

  const dropCarried = useCallback(() => {
    store[key] = [];
  }, [key]);

  return [selected, setSelected, dropCarried];
};

export default useCarriedSelection;
