/**
 * EspoCRM stores and returns every date-time in UTC, as
 * "YYYY-MM-DD HH:MM:SS" with no zone marker. These helpers convert at the
 * edges so the UI always works in the user's local time:
 *
 *   server → screen   parseEspoUtc / espoToLocalInput
 *   screen → server   localInputToEspoUtc / toEspoUtc
 *
 * Reading those strings with `new Date("YYYY-MM-DD HH:MM:SS")` treats them as
 * LOCAL time — 5½ hours off in India — and writing a datetime-local value
 * straight back stores local time where UTC is expected, so EspoCRM's own
 * calendar, reminders and invitations land 5½ hours late.
 */

const pad = (n) => String(n).padStart(2, "0");

/** "2026-12-26 06:00:00" (UTC) → Date. Also accepts ISO strings and Dates. */
export const parseEspoUtc = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const s = String(value).trim();
  // Already carries a zone (ISO with Z or ±hh:mm): trust it.
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s.replace(" ", "T")}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Date → "YYYY-MM-DD HH:MM:SS" in UTC, for the API. */
export const toEspoUtc = (date) => {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  );
};

/** <input type="datetime-local"> value (local time) → UTC string for the API. */
export const localInputToEspoUtc = (value) => {
  if (!value) return null;
  const m = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return toEspoUtc(new Date(y, mo - 1, d, h, mi, 0));
};

/** UTC string from the API → <input type="datetime-local"> value (local). */
export const espoToLocalInput = (value) => {
  const d = parseEspoUtc(value);
  if (!d) return "";
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
};

/** Today in the user's own calendar, "2026-12-28": a key for once-a-day things. */
export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
