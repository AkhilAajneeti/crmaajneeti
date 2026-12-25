import React from "react";
import Icon from "components/AppIcon";
import Select from "components/ui/Select";
import {
  DEFAULT_REMINDER,
  REMINDER_OFFSET_OPTIONS,
  REMINDER_TYPES,
} from "components/meetingReminders/reminderOptions";

/**
 * Reminders for one meeting: each row is a type (Popup / Email) and how long
 * before the start it fires. "+" adds a row, "×" removes it — the same as
 * EspoCRM's own Reminders field.
 */
const RemindersEditor = ({ value = [], onChange }) => {
  const update = (index, patch) =>
    onChange(value.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const remove = (index) => onChange(value.filter((_, i) => i !== index));
  const add = () => {
    // A new row picks an offset not used yet, so two rows rarely start equal.
    const used = new Set(value.map((r) => Number(r.seconds)));
    const next = [900, 300, 1800, 0, 3600, 600].find((s) => !used.has(s));
    onChange([...value, { ...DEFAULT_REMINDER, seconds: next ?? DEFAULT_REMINDER.seconds }]);
  };

  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-foreground">Reminders</label>
      <div className="space-y-2">
        {value.length === 0 && (
          <p className="text-[12.5px] text-muted-foreground">No reminders.</p>
        )}
        {value.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="w-[38%] min-w-[110px]">
              <Select
                value={r.type}
                options={REMINDER_TYPES}
                onChange={(v) => update(i, { type: v || "Popup" })}
              />
            </div>
            <div className="min-w-0 flex-1">
              <Select
                value={String(r.seconds)}
                options={REMINDER_OFFSET_OPTIONS}
                onChange={(v) => update(i, { seconds: Number(v) || 0 })}
              />
            </div>
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label="Remove reminder"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
            >
              <Icon name="X" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={add}
          aria-label="Add reminder"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted"
        >
          <Icon name="Plus" size={16} />
        </button>
      </div>
    </div>
  );
};

export default RemindersEditor;
