/**
 * Palette-aware styles for react-select.
 *
 * react-select paints itself with emotion-generated INLINE styles, which beat
 * any Tailwind class or stylesheet rule you point at it. That is why the CC
 * dropdown stayed white-on-grey in dark mode while every other control
 * followed the theme: there was nothing a `dark:` variant could override.
 *
 * The fix is to hand it the values directly. Each one is a CSS variable, so
 * the control follows `data-theme` and `data-mode` exactly like the rest of
 * the app — no second dark palette to maintain here.
 *
 * Usage:
 *   import { selectStyles } from "utils/reactSelectTheme";
 *   <ReactSelect styles={selectStyles} ... />
 */

const focusRing = "0 0 0 2px color-mix(in srgb, var(--color-ring) 35%, transparent)";

export const selectStyles = {
  control: (base, state) => ({
    ...base,
    minHeight: 44,
    backgroundColor: "var(--color-input)",
    borderColor: state.isFocused
      ? "var(--color-ring)"
      : "var(--color-border)",
    borderRadius: 12,
    boxShadow: state.isFocused ? focusRing : "none",
    ":hover": { borderColor: "var(--color-ring)" },
  }),

  valueContainer: (base) => ({ ...base, padding: "2px 10px", gap: 4 }),

  input: (base) => ({ ...base, color: "var(--color-foreground)", margin: 0 }),

  singleValue: (base) => ({ ...base, color: "var(--color-foreground)" }),

  placeholder: (base) => ({ ...base, color: "var(--color-muted-foreground)" }),

  // The chips for already-selected people.
  multiValue: (base) => ({
    ...base,
    backgroundColor: "var(--color-muted)",
    borderRadius: 999,
    paddingLeft: 2,
  }),
  multiValueLabel: (base) => ({
    ...base,
    color: "var(--color-foreground)",
    fontSize: 12,
  }),
  multiValueRemove: (base) => ({
    ...base,
    color: "var(--color-muted-foreground)",
    borderRadius: 999,
    ":hover": {
      backgroundColor: "var(--color-destructive)",
      color: "var(--color-destructive-foreground)",
    },
  }),

  // The popup list — the part that was unreadable.
  menu: (base) => ({
    ...base,
    backgroundColor: "var(--color-popover)",
    border: "1px solid var(--color-border)",
    borderRadius: 12,
    overflow: "hidden",
    zIndex: 60, // above drawers, which sit at 50
  }),
  menuList: (base) => ({ ...base, padding: 4 }),

  option: (base, state) => ({
    ...base,
    borderRadius: 8,
    cursor: "pointer",
    // `isSelected` first: a selected row should read as selected even while
    // the keyboard cursor is somewhere else.
    backgroundColor: state.isSelected
      ? "var(--color-primary)"
      : state.isFocused
        ? "var(--color-muted)"
        : "transparent",
    color: state.isSelected
      ? "var(--color-primary-foreground)"
      : "var(--color-foreground)",
    ":active": { backgroundColor: "var(--color-muted)" },
  }),

  noOptionsMessage: (base) => ({
    ...base,
    color: "var(--color-muted-foreground)",
  }),

  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: "var(--color-border)",
  }),
  dropdownIndicator: (base) => ({
    ...base,
    color: "var(--color-muted-foreground)",
    ":hover": { color: "var(--color-foreground)" },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: "var(--color-muted-foreground)",
    ":hover": { color: "var(--color-destructive)" },
  }),
};

export default selectStyles;
