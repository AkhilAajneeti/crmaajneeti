import React, { useEffect, useMemo, useRef, useState } from "react";
import Button from "components/ui/Button";
import Select from "components/ui/Select";
import Icon from "components/AppIcon";
import { LEAD_STATUS_OPTIONS } from "utils/leadStatus";
import {
  DEFAULTS,
  attemptsOf,
  describeAt,
  isHot,
  isLadderStatus,
  nextAttemptPlan,
} from "../utils/queueEngine";
import { whatsappLink } from "../utils/whatsapp";

/**
 * The disposition form.
 *
 * This is where the calling guideline is enforced, so every rule is named and
 * the form reports whichever fail. Spec: "After the call a disposition form
 * opens and cannot be closed … Save & Next opens the next lead. There is no
 * other way forward." The only exits are Save, or Skip with a reason.
 */

// Spec: "Follow-up, Interested and Proposal Shared must have a next call date,
// at most 7 days ahead." Qualified and In Process count as hot too.
const needsNextDate = (status) => isHot(status);

// Spec: "Every lead must end in one of two states: Closed - Won or Not
// Interested." Converted is this CRM's Closed - Won.
const TERMINAL = ["converted", "not interested"];

const norm = (v) => String(v ?? "").toLowerCase().trim();
const isNewStatus = (s) => norm(s) === "new";

const pad = (n) => String(n).padStart(2, "0");
const toLocalInput = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
  `T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const PHASE_LABEL = {
  round1: "Round 1",
  round2: "Round 2",
  break: "Round 1 complete",
  closed: "Ladder complete",
  followup: "Hot lead",
};

const DispositionForm = ({ lead, onSave, onSkip, isSaving, senderName }) => {
  const [outcome, setOutcome] = useState(null); // "connected" | "no_answer"
  const [status, setStatus] = useState(lead?.status || "");
  const [nextAt, setNextAt] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);

  // Whether the caller picked the time themselves. The ladder fills the date
  // in, but never overwrites a human choice — automation that argues with you
  // is worse than none.
  const [dateTouched, setDateTouched] = useState(false);

  // The status the form set on its own, if any — so it can be undone when the
  // caller changes their answer, without undoing a status THEY chose.
  const autoStatus = useRef(null);

  const statusOptions = useMemo(
    () => LEAD_STATUS_OPTIONS.filter((o) => o.value),
    [],
  );

  const attempts = attemptsOf(lead);

  // Frozen per lead: the plan must not drift while the form is open, or the
  // time shown stops matching the time saved.
  const openedAt = useMemo(() => new Date(), [lead?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The ladder is for unreached leads. Judged on BOTH the lead's status and
  // the chosen one: a New lead moved to Call Not Picked is on it, and a lead
  // the form is auto-closing must stay on it, or closing would switch the
  // ladder off and undo itself.
  const onLadder = isLadderStatus(lead?.status) || isLadderStatus(status);

  const plan = useMemo(
    () =>
      nextAttemptPlan(attempts, openedAt, {}, {
        ladder: onLadder,
        roundStartedAt: lead?._roundStartedAt,
      }),
    [attempts, openedAt, onLadder, lead?._roundStartedAt],
  );

  const noAnswer = outcome === "no_answer";
  const closing = noAnswer && plan.exhausted;

  // --- What the form does by itself ----------------------------------------
  //
  // Spec: "the system schedules every attempt itself". An unanswered call has
  // one correct next step and it is the same every time, so the caller is not
  // asked to work it out 120 times a day.
  useEffect(() => {
    const setAuto = (value) => {
      autoStatus.current = value;
      setStatus(value);
    };

    if (closing) {
      // Spec: "Still not reached: status auto-set to Not Interested - Not
      // Reachable and the lead closes."
      setAuto(DEFAULTS.autoCloseStatus);
      return;
    }

    if (noAnswer && isNewStatus(lead?.status) && norm(status) === norm(lead?.status)) {
      // A New lead that did not answer is no longer new.
      setAuto("Call Not Picked");
      return;
    }

    if (!noAnswer && autoStatus.current && status === autoStatus.current) {
      // The caller changed their answer; take back what the form decided.
      autoStatus.current = null;
      setStatus(lead?.status || "");
    }
  }, [closing, noAnswer, lead?.status, status]);

  useEffect(() => {
    if (dateTouched) return;
    if (noAnswer && !closing && plan.at) setNextAt(toLocalInput(plan.at));
    else setNextAt("");
  }, [noAnswer, closing, plan, dateTouched]);

  // --- Rules -------------------------------------------------------------
  const errors = useMemo(() => {
    const out = {};
    const s = norm(status);

    if (!outcome) out.outcome = "Say whether the call connected.";
    if (!status) out.status = "Set the lead's status.";

    // Spec: "A connected call with no note cannot be saved."
    if (outcome === "connected" && !note.trim()) {
      out.note = "Add a note — what did they say?";
    }

    if (closing) return out; // the ladder decided; there is no date to check

    const hot = needsNextDate(status);
    const isTerminal = TERMINAL.some((t) => s.includes(t));

    if (hot && !nextAt) {
      out.nextAt = "This status needs a next call date.";
    }

    // Spec: "A status can never stay the same with no next date."
    if (!isTerminal && !nextAt && norm(lead?.status) === s) {
      out.nextAt = "Status is unchanged — schedule the next call.";
    }

    if (nextAt) {
      const picked = new Date(nextAt);
      const now = new Date();
      if (Number.isNaN(picked.getTime())) {
        out.nextAt = "That is not a valid date and time.";
      } else if (picked <= now) {
        out.nextAt = "Pick a time in the future.";
      } else if (hot && (picked - now) / 86400000 > DEFAULTS.maxNextDateDays) {
        // The 7-day cap is for hot leads only. The ladder's own break runs
        // to day 15 by design, and capping it would break round 2.
        out.nextAt = `At most ${DEFAULTS.maxNextDateDays} days ahead for ${status}.`;
      }
    }

    return out;
  }, [outcome, status, nextAt, note, lead?.status, closing]);

  const isValid = Object.keys(errors).length === 0;
  const show = (key) => (touched ? errors[key] : undefined);

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!isValid || isSaving) return;
    onSave({
      outcome,
      status,
      nextAt: closing ? "" : nextAt,
      note: note.trim(),
      closing,
      plan,
    });
  };

  // Presets, for when the ladder's slot is not the right one.
  const presets = [
    { label: "2 hrs", hours: 2 },
    { label: "Tomorrow", hours: 24 },
    { label: "3 days", hours: 72 },
    { label: "1 week", hours: 24 * 7 },
  ];

  const applyPreset = (hours) => {
    setDateTouched(true);
    setNextAt(toLocalInput(new Date(Date.now() + hours * 3600000)));
  };

  // Date and time as two fields: a caller usually knows the day before the
  // hour, and a combined field forces both at once.
  const datePart = nextAt.slice(0, 10);
  const timePart = nextAt.slice(11, 16);

  const setParts = (d, t) => {
    setDateTouched(true);
    if (!d && !t) return setNextAt("");
    const fallbackDate = toLocalInput(new Date()).slice(0, 10);
    setNextAt(`${d || datePart || fallbackDate}T${t || timePart || "10:00"}`);
  };

  const presetActive = (hours) => {
    if (!nextAt) return false;
    const target = new Date(Date.now() + hours * 3600000);
    return Math.abs(new Date(nextAt) - target) < 90 * 1000;
  };

  const waLink = whatsappLink(lead, senderName);

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Outcome — asked first because it changes what else is required. */}
      <div>
        <label className="mb-2 block text-sm font-medium text-foreground">
          Did the call connect? <span className="text-destructive">*</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: "connected", label: "Connected", icon: "PhoneCall" },
            { id: "no_answer", label: "No answer", icon: "PhoneOff" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setOutcome(opt.id)}
              aria-pressed={outcome === opt.id}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                outcome === opt.id
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              <Icon name={opt.icon} size={16} />
              {opt.label}
            </button>
          ))}
        </div>
        {show("outcome") && (
          <p className="mt-1 text-xs text-destructive">{errors.outcome}</p>
        )}
      </div>

      {/* What the ladder decided, stated plainly. An automation the caller
          cannot see is one they will not trust. */}
      {noAnswer && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-[12.5px] ${
            closing
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-border bg-muted/50 text-muted-foreground"
          }`}
        >
          <div className="flex items-start gap-2">
            <Icon
              name={closing ? "AlertTriangle" : "CalendarClock"}
              size={14}
              className="mt-0.5 shrink-0"
            />
            <span>
              <strong className="text-foreground">
                {plan.phase === "followup"
                  ? PHASE_LABEL.followup
                  : `Attempt ${plan.attemptNo} of ${plan.total} · ${PHASE_LABEL[plan.phase]}`}
              </strong>
              {" — "}
              {closing && (
                <>
                  no contact across both rounds. The lead closes as{" "}
                  <strong>{DEFAULTS.autoCloseStatus}</strong> (
                  {DEFAULTS.autoCloseReason}). A manager can reopen it.
                </>
              )}
              {plan.phase === "break" && (
                <>
                  the lead rests for a week and returns{" "}
                  <strong>{describeAt(plan.at)}</strong> for the last 2
                  attempts.
                </>
              )}
              {(plan.phase === "round1" || plan.phase === "round2") && (
                <>
                  next try <strong>{describeAt(plan.at)}</strong> (
                  {plan.slot?.label} slot), scheduled automatically.
                </>
              )}
              {plan.phase === "followup" && (
                <>
                  no answer — next try{" "}
                  <strong>{describeAt(plan.at)}</strong> ({plan.slot?.label}{" "}
                  slot). Hot leads are not auto-closed.
                </>
              )}
              {dateTouched && !closing && " You changed the time below."}
            </span>
          </div>

          {/* Spec: "One automatic WhatsApp after attempt 3." */}
          {plan.whatsapp && !closing && waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <Icon name="MessageCircle" size={14} />
              Third attempt — send the WhatsApp message
            </a>
          )}
        </div>
      )}

      <div>
        {closing ? (
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">New status</p>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2.5 text-sm text-foreground">
              <Icon name="Lock" size={13} className="text-muted-foreground" />
              {DEFAULTS.autoCloseStatus} — {DEFAULTS.autoCloseReason}
            </div>
          </div>
        ) : (
          <Select
            label="New status *"
            options={statusOptions}
            value={status}
            onChange={(v) => {
              autoStatus.current = null;
              setStatus(v);
            }}
            searchable
            placeholder="Select status"
          />
        )}
        {show("status") && (
          <p className="mt-1 text-xs text-destructive">{errors.status}</p>
        )}
      </div>

      {!closing && (
        <div>
          <label className="mb-2 block text-sm font-medium text-foreground">
            Next call date &amp; time
            {needsNextDate(status) && <span className="text-destructive"> *</span>}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label="Next call date"
              value={datePart}
              onChange={(e) => setParts(e.target.value, timePart)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              type="time"
              aria-label="Next call time"
              value={timePart}
              onChange={(e) => setParts(datePart, e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.hours)}
                aria-pressed={presetActive(p.hours)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  presetActive(p.hours)
                    ? "border-primary bg-primary/10 font-medium text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
            {nextAt && (
              <button
                type="button"
                onClick={() => setParts("", "")}
                className="rounded-full px-2 py-1 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          {show("nextAt") && (
            <p className="mt-1 text-xs text-destructive">{errors.nextAt}</p>
          )}
        </div>
      )}

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground">
          Call notes{" "}
          {outcome === "connected" && (
            <span className="text-destructive">*</span>
          )}
        </label>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add call summary, customer response, requirements..."
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {show("note") && (
          <p className="mt-1 text-xs text-destructive">{errors.note}</p>
        )}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={onSkip}
          disabled={isSaving}
          iconName="ChevronsRight"
          iconPosition="left"
          className="h-11 rounded-xl"
        >
          Skip
        </Button>
        <Button
          type="submit"
          loading={isSaving}
          disabled={isSaving}
          iconName="ArrowRight"
          iconPosition="right"
          className="h-11 flex-1 rounded-xl"
        >
          {closing ? "Close lead & Next" : "Save & Next"}
        </Button>
      </div>

      {touched && !isValid && (
        <p className="text-center text-[11px] text-muted-foreground">
          {Object.keys(errors).length} thing
          {Object.keys(errors).length === 1 ? "" : "s"} left before you can
          move on
        </p>
      )}
    </form>
  );
};

export default DispositionForm;
