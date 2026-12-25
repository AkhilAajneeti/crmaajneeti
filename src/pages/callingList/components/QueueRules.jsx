import React from "react";
import Icon from "components/AppIcon";
import { DEFAULTS } from "../utils/queueEngine";

/**
 * The rules the queue is running under, today.
 *
 * A queue that chooses for you is only tolerable if you can see what it is
 * choosing by. Printing the rules where the queue is used answers "why that
 * lead" and "who decided seven days" without a meeting.
 *
 * Every line reads from DEFAULTS, so the card cannot drift from the engine.
 */
const QueueRules = () => {
  const slots = DEFAULTS.slots
    .map((s) => s.label)
    .join(" → ");

  const rules = [
    {
      label: "Priority order (1 → 6)",
      hint: "The queue picks, not the caller",
    },
    {
      label: `Round 1: ${DEFAULTS.round1Attempts} attempts in ${DEFAULTS.round1Days} days`,
      hint: `Rotating slots (${slots}), never the same slot twice in a row`,
    },
    {
      label: `Break ${DEFAULTS.breakDays} days, then ${DEFAULTS.round2Attempts} more`,
      hint: `Still unreached after ${DEFAULTS.maxAttempts}: closed as ${DEFAULTS.autoCloseStatus}`,
    },
    {
      label: `WhatsApp after attempt ${DEFAULTS.whatsappAfterAttempt}`,
      hint: "Once, with the company template",
    },
    {
      label: `Hot leads: next call within ${DEFAULTS.maxNextDateDays} days`,
      hint: "Follow-up, Interested, Proposal Shared, Qualified, In Process",
    },
    {
      label: `Missed promise after ${DEFAULTS.missedPromiseGraceMin} min`,
      hint: "Promised callbacks not dialled on time",
    },
    {
      label: `Backlog cutoff: ${DEFAULTS.backlogCutoffDays} days`,
      hint: "Older leads go to the Cleanup drive",
    },
  ];

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          Queue rules (today)
        </h3>
        <span
          className="text-[10.5px] text-muted-foreground"
          title="Calling hours from the spec"
        >
          Mon–Sat · 10–7
        </span>
      </div>

      <ul className="space-y-2.5">
        {rules.map((rule) => (
          <li key={rule.label} className="flex items-start gap-2.5">
            <Icon
              name="CheckCircle2"
              size={15}
              className="mt-[1px] shrink-0 text-emerald-500"
            />
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium leading-snug text-foreground">
                {rule.label}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {rule.hint}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default QueueRules;
