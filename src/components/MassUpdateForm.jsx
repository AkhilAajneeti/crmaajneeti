import React from "react";
import Icon from "components/AppIcon";
import Button from "components/ui/Button";
import Select from "components/ui/Select";

/**
 * Mass update for the rows ticked in a list — shared by every module.
 *
 * No "tick a box to enable a field" step: a field with a value gets changed,
 * an empty field is left alone. Dropdowns are searchable (user lists run long)
 * and clearable (to undo a choice), and the summary at the bottom says exactly
 * what will happen before anyone presses the button.
 *
 * fields: [{ key, label, icon, hint, options }]              — a dropdown
 *         [{ key, label, icon, hint, type: "datetime" }]     — date + time
 * noun:   { one: "lead", many: "leads" }
 */
const fmtDateTime = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? v
    : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

const MassUpdateForm = ({
  count,
  noun = { one: "record", many: "records" },
  fields,
  values,
  onChange,
  onReset,
  onSubmit,
  onCancel,
}) => {
  const word = count === 1 ? noun.one : noun.many;

  const labelOf = (field) => {
    const v = values[field.key];
    if (field.type === "datetime") return fmtDateTime(v);
    return field.options?.find((o) => String(o.value) === String(v))?.label || v;
  };

  const changes = fields.filter((f) => values[f.key]);
  const nothingSelected = count === 0;
  const canSubmit = !nothingSelected && changes.length > 0;

  return (
    <form onSubmit={onSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-5 p-5">
        {/* Header */}
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Icon name="Layers" size={20} />
          </span>
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-foreground">
              Mass update
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-semibold text-primary">
                {count} {word}
              </span>
            </h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Pick only what you want to change. Anything left empty stays as it is.
            </p>
          </div>
        </div>

        {nothingSelected && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <Icon name="AlertTriangle" size={16} className="mt-0.5 shrink-0" />
            No {noun.many} are selected. Close this, tick them in the table, then
            open Mass update again.
          </div>
        )}

        {/* Fields */}
        <div className="space-y-3">
          {fields.map((f) => {
            const set = Boolean(values[f.key]);
            return (
              <div
                key={f.key}
                className={`rounded-2xl border p-4 transition-colors ${
                  set ? "border-primary/40 bg-primary/[0.04]" : "border-border bg-background/60"
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        set ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <Icon name={f.icon} size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-foreground">{f.label}</p>
                      {f.hint && (
                        <p className="truncate text-[11.5px] text-muted-foreground">{f.hint}</p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      set
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {set ? "Will change" : "No change"}
                  </span>
                </div>

                {f.type === "datetime" ? (
                  <div className="relative">
                    <input
                      type="datetime-local"
                      value={values[f.key] || ""}
                      disabled={nothingSelected}
                      onChange={(e) => onChange(f.key, e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 pr-9 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                    />
                    {set && (
                      <button
                        type="button"
                        title="Keep current"
                        onClick={() => onChange(f.key, "")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      >
                        <Icon name="X" size={13} />
                      </button>
                    )}
                  </div>
                ) : (
                  <Select
                    value={values[f.key]}
                    options={f.options || []}
                    placeholder={`Keep current ${f.label.toLowerCase()}`}
                    searchable
                    clearable
                    disabled={nothingSelected}
                    onChange={(v) => onChange(f.key, v)}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* What will happen */}
        {changes.length > 0 && (
          <div className="rounded-2xl border border-border bg-muted/40 p-4">
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Icon name="ListChecks" size={13} />
              On {count} {word}, set
            </p>
            <ul className="space-y-1.5">
              {changes.map((f) => (
                <li key={f.key} className="flex items-center gap-2 text-[13px]">
                  <span className="text-muted-foreground">{f.label}</span>
                  <Icon name="ArrowRight" size={13} className="text-muted-foreground" />
                  <span className="min-w-0 truncate font-semibold text-foreground">{labelOf(f)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Footer stays at the bottom of the drawer */}
      <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-5 py-4 backdrop-blur">
        <button
          type="button"
          onClick={onReset}
          disabled={!changes.length}
          className="text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
        >
          Clear all
        </button>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            <Icon name="Check" size={16} className="mr-1.5" />
            Update {count} {word}
          </Button>
        </div>
      </div>
    </form>
  );
};

export default MassUpdateForm;
