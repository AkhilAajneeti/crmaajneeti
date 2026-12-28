import { lazyPage } from "routes/lazyPages";
import { LightCover, TowerCover, WordCover } from "./components/GameCovers";

/**
 * The games on the Playtime page. Each one's code is a separate small file
 * that downloads only when that game is opened (lazyPage also recovers when a
 * new deploy has replaced that file while the tab was open).
 *   bestLabel(n) – how its stored best reads on the card
 */
export const GAMES = [
  {
    id: "light",
    name: "Light the Office",
    kind: "Board puzzle",
    goal: "Turn the cables until every desk has power.",
    length: "A few minutes a level",
    Cover: LightCover,
    Component: lazyPage(() => import("./games/LightTheOffice")),
    bestLabel: (n) => `${n} ${n === 1 ? "level" : "levels"} done`,
    rules: [
      "Click or tap a tile to give it a quarter turn.",
      "Power starts at the yellow bolt and runs through cables that meet.",
      "Light every tile to finish. Fewer moves earn more stars.",
      "Every board is new. Shuffle swaps this one for another.",
    ],
    keys: [
      { keys: ["←", "↑", "↓", "→"], does: "Move between tiles" },
      { keys: ["Enter"], does: "Turn the tile" },
    ],
  },
  {
    id: "words",
    name: "Word Hunt",
    kind: "Word puzzle",
    goal: "Find the words hidden among the letters. New words every time.",
    length: "2 to 3 minutes a level",
    Cover: WordCover,
    Component: lazyPage(() => import("./games/WordHunt")),
    bestLabel: (n) => `${n} ${n === 1 ? "level" : "levels"} done`,
    rules: [
      "Drag across a word to highlight it, or tap its first and last letter.",
      "Words run across, down and diagonally. From level 7 some run backwards.",
      "Stuck? Hint circles the first letter of a word you have not found.",
      "Every board is new. Shuffle swaps this one for another.",
    ],
    keys: [
      { keys: ["←", "↑", "↓", "→"], does: "Move" },
      { keys: ["Enter"], does: "Mark first and last letter" },
    ],
  },
  {
    id: "tower",
    name: "Office Tower",
    kind: "Timing",
    goal: "Stack department on department and build the company's headquarters.",
    length: "About a minute a round",
    Cover: TowerCover,
    Component: lazyPage(() => import("./games/OfficeTower")),
    bestLabel: (n) => `Best ${n} ${n === 1 ? "floor" : "floors"}`,
    rules: [
      "Click or tap to drop the floor the crane is carrying.",
      "Anything hanging over the edge breaks off, so the next floor is narrower.",
      "Three perfect drops in a row win some width back.",
      "Miss the tower completely and the round is over.",
      "Each round brings a new mix of departments, skyline and weather.",
    ],
    keys: [
      { keys: ["Space"], does: "Drop the floor" },
      { keys: ["P"], does: "Pause" },
    ],
  },
];
