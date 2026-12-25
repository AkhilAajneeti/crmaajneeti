/**
 * Christmas decorations (the logo's Santa hat and the Dashboard greeting)
 * show only in this window and switch themselves off
 * afterwards — nothing to remember to remove in January.
 *
 * 18 Dec – 1 Jan, local time.
 */
export const isChristmasSeason = (d = new Date()) =>
  (d.getMonth() === 11 && d.getDate() >= 18) ||
  (d.getMonth() === 0 && d.getDate() <= 1);
