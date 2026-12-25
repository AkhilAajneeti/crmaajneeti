/**
 * Meeting reminders, as EspoCRM stores them on a Meeting:
 *   reminders: [{ type: "Popup" | "Email", seconds: 900 }]
 * `seconds` is how long BEFORE the start the reminder fires (0 = on time).
 * The offsets are EspoCRM's own list, so a reminder set here shows the same
 * in EspoCRM, and the other way round.
 */
export const REMINDER_TYPES = [
  { value: "Popup", label: "Popup" },
  { value: "Email", label: "Email" },
];

export const REMINDER_OFFSETS = [
  0, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 86400, 172800,
];

export const offsetLabel = (seconds) => {
  const s = Number(seconds) || 0;
  if (s === 0) return "on time";
  if (s % 86400 === 0) return `${s / 86400}d before`;
  if (s % 3600 === 0) return `${s / 3600}h before`;
  return `${Math.round(s / 60)}m before`;
};

export const REMINDER_OFFSET_OPTIONS = REMINDER_OFFSETS.map((s) => ({
  value: String(s),
  label: offsetLabel(s),
}));

export const DEFAULT_REMINDER = { type: "Popup", seconds: 900 };

/** Clean a reminders array from the API (or the form) into the API shape. */
export const normaliseReminders = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((r) => r && (r.type === "Popup" || r.type === "Email"))
    .map((r) => ({ type: r.type, seconds: Math.max(0, Number(r.seconds) || 0) }));
