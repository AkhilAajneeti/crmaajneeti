// Best scores, kept in this browser per signed-in user. Nothing is sent to
// the server.
const KEY = "playtime_best_v1";

/** Storage key for `name`, separate for each signed-in user. */
export const storageKey = (name = KEY) => {
  try {
    const user = JSON.parse(localStorage.getItem("login_object") || "{}");
    return `${name}:${user?.id || "guest"}`;
  } catch {
    return `${name}:guest`;
  }
};

export const readAllBest = () => {
  try {
    return JSON.parse(localStorage.getItem(storageKey())) || {};
  } catch {
    return {};
  }
};

export const readBest = (gameId) => Number(readAllBest()[gameId]) || 0;

/** Saves `score` when it beats the stored one. Returns true if it did. */
export const saveBest = (gameId, score) => {
  if (!(score > readBest(gameId))) return false;
  try {
    localStorage.setItem(
      storageKey(),
      JSON.stringify({ ...readAllBest(), [gameId]: score }),
    );
  } catch {
    /* storage blocked: the score still counts for this visit */
  }
  return true;
};
