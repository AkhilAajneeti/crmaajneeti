import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import toast from "react-hot-toast";

import Header from "components/ui/Header";
import Sidebar from "components/ui/Sidebar";
import Button from "components/ui/Button";
import Icon from "components/AppIcon";

import LeadCard from "./components/LeadCard";
import DispositionForm from "./components/DispositionForm";
import PriorityLadder from "./components/PriorityLadder";
import QueueRules from "./components/QueueRules";
import TeamQueueView from "./components/TeamQueueView";
import CleanupDrive from "./components/CleanupDrive";

import {
  BUCKET,
  BUCKET_META,
  attemptsOf,
  buildQueue,
  DEFAULTS,
} from "./utils/queueEngine";
import { createLeadActivity } from "services/leads.service";
import { canEntity } from "utils/permissions";
import LeadMeetingDrawer from "pages/deals/components/LeadMeetingDrawer";
import {
  fetchAttemptState,
  fetchCallableLeads,
  fetchMyActivityToday,
  saveDisposition,
} from "./services/callingList.service";

// Spec: "Skip is allowed only with a reason (wrong number, language issue,
// spoke earlier today, other with text)."
const SKIP_REASONS = [
  "Wrong number",
  "Language issue",
  "Spoke earlier today",
  "Other",
];

// Spec: "Real time. The next lead is picked at the moment the caller clicks
// Next." The list is refreshed this often while calling, so a lead that
// arrives mid-call is in the queue by the time the caller saves.
const POLL_MS = 30 * 1000;

const EMPTY_ACTIVITY = { dialled: 0, connected: 0, skipped: 0, skipReasons: {} };

const MODES = [
  { id: "mine", label: "Mine" },
  { id: "team", label: "Team" },
  { id: "everyone", label: "Everyone" },
  { id: "cleanup", label: "Cleanup" },
];

const currentUser = () => {
  try {
    return JSON.parse(localStorage.getItem("login_object") || "{}");
  } catch {
    return {};
  }
};

/**
 * A short two-note chime for the new-lead interrupt, synthesised rather than
 * shipped as an audio file. Browsers allow sound only after the user has
 * interacted with the page — "Start calling" is that interaction.
 */
const chime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1320, t + 0.13);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.42);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // No sound is a lesser failure than a thrown error mid-call.
  }
};

/**
 * The page frame. Module scope on purpose: nested inside the component it
 * would be a new component type each render, and React would remount the
 * whole tree on every keystroke — costing the note field its focus.
 */
/**
 * "This section is in testing" notice — temporary, shown to everyone on every
 * visit while Calling List is checked against real use. Remove this component
 * and its <BetaNotice /> line (and the Beta badge by the title) once testing
 * is done.
 */
const BetaNotice = () => (
  <div
    role="status"
    className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100 sm:items-center"
  >
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
      <Icon name="FlaskConical" size={18} />
    </span>
    <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
      <p className="font-semibold">This section is currently in testing</p>
      <p className="text-amber-800/90 dark:text-amber-100/80">
        Lead counts, data, and display order may occasionally vary. We are
        actively working to improve accuracy and ensure a seamless experience.
      </p>
    </div>
  </div>
);

const Shell = ({ isSidebarOpen, onToggleSidebar, onCloseSidebar, children }) => (
  <div className="min-h-screen bg-background">
    <Header onMenuToggle={onToggleSidebar} isSidebarOpen={isSidebarOpen} />
    <Sidebar isOpen={isSidebarOpen} onClose={onCloseSidebar} />
    <main className="app-main pt-16">
      <div className="mx-auto max-w-[1400px] p-4 lg:p-6">{children}</div>
    </main>
  </div>
);

/** One headline number. */
const Stat = ({ icon, label, value, suffix, tint, alert }) => (
  <div
    className={`flex items-center gap-2.5 rounded-xl border bg-background px-3 py-2.5 ${
      alert ? "border-destructive/40" : "border-border"
    }`}
  >
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
      style={{ backgroundColor: `${tint}1f`, color: tint }}
    >
      <Icon name={icon} size={16} />
    </span>
    <div className="min-w-0">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-bold leading-tight tabular-nums text-foreground">
        {value}
        {suffix && (
          <span className="text-[12px] font-medium text-muted-foreground">
            {suffix}
          </span>
        )}
      </p>
      {alert && (
        <p className="truncate text-[10.5px] font-medium text-destructive">{alert}</p>
      )}
    </div>
  </div>
);

const CallingList = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [skipOpen, setSkipOpen] = useState(false);
  const [skipReason, setSkipReason] = useState("");
  const [skipNote, setSkipNote] = useState("");
  // Meeting form/view open over the queue (the same one as the lead
  // drawer's): null | { lead, panel: { mode: "add" } | { mode: "view", id } }.
  const [meetingCtx, setMeetingCtx] = useState(null);
  const canCreateMeeting = canEntity("Meeting", "create");
  const canReadMeeting = canEntity("Meeting", "read");

  /**
   * Leads handled this session, mapped to the `cNextContact` they had when
   * handled.
   *
   * This replaces a cursor index, which was a real bug: after a save the list
   * refetches, the saved lead drops out, every later lead shifts up one — and
   * the cursor, already moved on, jumped straight past the next one.
   *
   * Storing the old date means a rescheduled lead comes back on its own: once
   * the refetch shows a NEW date and that date arrives, it no longer matches,
   * and the queue serves it again. A skipped lead keeps its date, so it stays
   * out for the rest of the session — which is what a skip means.
   */
  const [handled, setHandled] = useState(() => new Map());

  const user = useMemo(currentUser, []);
  const senderName = user?.name || user?.userName || "";

  /**
   * Whose queue, and which way of reading it.
   *
   * "Mine" is right for a caller and wrong for a manager, whose own assigned
   * count is usually zero. "Team" is the manager's read of everyone's queue,
   * "Everyone" is the calling loop over the whole visible pool, and "Cleanup"
   * is the spec's backlog list "that a manager opens on purpose".
   */
  const [mode, setMode] = useState("mine");
  const [autoWidened, setAutoWidened] = useState(false);

  const scope = mode === "mine" ? "mine" : "all";
  const view = mode === "team" ? "team" : mode === "cleanup" ? "cleanup" : "call";
  const assignedTo = scope === "mine" ? user?.id : null;

  const { data: leads = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["calling-queue", user?.id, scope],
    queryFn: () => fetchCallableLeads(assignedTo),
    enabled: Boolean(user?.id),
    staleTime: 20 * 1000,
    refetchInterval: started && view === "call" ? POLL_MS : false,
  });

  // Where each lead is on the attempt ladder. Its own query, so a slow or
  // forbidden Call endpoint delays a number, never the queue.
  const { data: attemptState = {} } = useQuery({
    queryKey: ["calling-attempts", user?.id, scope],
    queryFn: () => fetchAttemptState(assignedTo),
    enabled: Boolean(user?.id),
    staleTime: 2 * 60 * 1000,
  });

  // Today's numbers for THIS caller, from the server — in every mode, because
  // they describe the person at the keyboard, not the queue on screen.
  const activityKey = ["calling-activity", user?.id];
  const { data: activity = EMPTY_ACTIVITY } = useQuery({
    queryKey: activityKey,
    queryFn: () => fetchMyActivityToday(user?.id),
    enabled: Boolean(user?.id),
    staleTime: 60 * 1000,
  });

  // Nothing assigned to you is not an error, it is a different question —
  // widen once, automatically, and say so.
  useEffect(() => {
    if (mode === "mine" && !isLoading && !isError && leads.length === 0 && !autoWidened) {
      setAutoWidened(true);
      setMode("everyone");
    }
  }, [mode, isLoading, isError, leads.length, autoWidened]);

  const enriched = useMemo(
    () =>
      leads.map((l) => {
        const s = attemptState[l.id];
        return s
          ? { ...l, _attempts: s.attempts, _roundStartedAt: s.roundStartedAt }
          : l;
      }),
    [leads, attemptState],
  );

  const built = useMemo(() => buildQueue(enriched, new Date()), [enriched]);
  const { queue, tail, counts, backlog, skipped, offGuidelineStatuses, examined } = built;

  // The live queue: everything due, then the old (90+ day) leads as a tail,
  // minus what this session already handled.
  const live = useMemo(
    () =>
      [...queue, ...tail].filter(
        (l) => !handled.has(l.id) || handled.get(l.id) !== (l.cNextContact || null),
      ),
    [queue, tail, handled],
  );

  const lead = live[0];
  const remaining = live.length;
  const target = DEFAULTS.dailyTarget;
  const pct = Math.min(100, Math.round((activity.dialled / target) * 100));

  const markHandled = useCallback((l) => {
    setHandled((prev) => {
      const next = new Map(prev);
      next.set(l.id, l.cNextContact || null);
      return next;
    });
  }, []);

  // --- New lead interrupt --------------------------------------------------
  // Spec: "A new lead goes to the top for the next free caller, with a sound
  // and pop-up." The queue already puts it on top; this makes it heard.
  // The first load of each scope only sets the baseline — otherwise opening
  // the page would announce every new lead already waiting.
  const seenNew = useRef({ scope: null, ids: new Set() });
  useEffect(() => {
    if (isLoading || isError) return;
    const ids = queue.filter((l) => l._bucket === BUCKET.NEW).map((l) => l.id);

    if (seenNew.current.scope !== scope) {
      seenNew.current = { scope, ids: new Set(ids) };
      return;
    }

    const fresh = queue.filter(
      (l) => l._bucket === BUCKET.NEW && !seenNew.current.ids.has(l.id),
    );
    ids.forEach((id) => seenNew.current.ids.add(id));

    if (!fresh.length || view !== "call") return;

    if (started) chime();
    toast(
      fresh.length === 1
        ? `New lead: ${fresh[0].name || "Unnamed"} — it is next in your queue.`
        : `${fresh.length} new leads arrived — they are next in your queue.`,
      { icon: "🔔", duration: 8000 },
    );
  }, [queue, scope, isLoading, isError, started, view]);

  // --- Save & Next ---------------------------------------------------------
  const bumpActivity = (patch) =>
    queryClient.setQueryData(activityKey, (old = EMPTY_ACTIVITY) => ({
      ...old,
      dialled: old.dialled + (patch.dialled || 0),
      connected: old.connected + (patch.connected || 0),
      skipped: old.skipped + (patch.skipped || 0),
    }));

  const refreshAfterCall = () => {
    queryClient.invalidateQueries({ queryKey: ["calling-queue"] });
    queryClient.invalidateQueries({ queryKey: ["calling-attempts"] });
    queryClient.invalidateQueries({ queryKey: ["calling-activity"] });
    queryClient.invalidateQueries({ queryKey: ["calling-team-calls"] });
  };

  const handleSave = async ({ outcome, status, nextAt, note, closing, plan }) => {
    if (!lead) return;
    setIsSaving(true);

    try {
      // The Lead's own Description is never touched. It is one field,
      // overwritten on every save — so writing call notes there erased the
      // previous note each time, and the FIRST call erased whatever the lead
      // arrived with (a Facebook form answer, a typed requirement). Notes go
      // to the lead's stream instead, below.
      const payload = { status };

      // Spec: "status auto-set to Not Interested - Not Reachable".
      const closingNote = closing
        ? `${DEFAULTS.autoCloseReason}: ${plan?.total || DEFAULTS.maxAttempts} ` +
          `attempts across both rounds, no contact.`
        : "";
      const streamText = [closingNote, note].filter(Boolean).join(" ");

      if (nextAt) payload.cNextContact = new Date(nextAt).toISOString().slice(0, 19).replace("T", " ");

      // Spec: "If the customer connects at any point, the ladder stops." The
      // counter goes back to zero; a miss adds one. Dropped automatically by
      // the service if the column does not exist yet.
      payload.cCallAttempts = outcome === "connected" ? 0 : attemptsOf(lead) + 1;

      await saveDisposition(lead.id, payload);

      bumpActivity({ dialled: 1, connected: outcome === "connected" ? 1 : 0 });
      markHandled(lead);

      // Every call is written to the lead's stream as a Post — the same call,
      // same payload as Quick Note on the Leads page. The first line is the
      // record ("Call · No answer · Call Not Picked"); the note, if any,
      // follows. It shows in the lead's Feedback tab, and it is what the
      // counters, the Team view and the attempt ladder count — this CRM does
      // not use EspoCRM Call records, so the stream is the call log.
      const outcomeLabel = outcome === "connected" ? "Connected" : "No answer";
      const savedLead = lead;
      createLeadActivity({
        post: `Call · ${outcomeLabel} · ${status}${streamText ? `\n${streamText}` : ""}`,
        parentId: savedLead.id,
        parentType: "Lead",
        type: "Post",
        isInternal: false,
        attachmentsIds: [],
      })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ["lead-stream", savedLead.id] });
          queryClient.invalidateQueries({ queryKey: ["calling-notes", savedLead.id] });
        })
        .catch(() =>
          toast.error(
            `${savedLead.name || "This lead"} was updated, but the call could not be added to its history — it will not show in today's counts.`,
          ),
        )
        // Counts are re-read only once the post exists, or the refetch would
        // miss it and undo the optimistic +1.
        .finally(refreshAfterCall);

      if (closing) toast.success(`${lead.name || "Lead"} closed — not reachable.`);
    } catch (err) {
      toast.error(err?.message || "Could not save this call.");
    } finally {
      setIsSaving(false);
    }
  };

  // --- Skip ------------------------------------------------------------------
  const canSkip = Boolean(skipReason && (skipReason !== "Other" || skipNote.trim()));

  const confirmSkip = () => {
    if (!canSkip || !lead) return;

    const skipped = lead;
    const note = skipNote.trim();

    // Saved to the lead's stream as a Post — the same place, and the same
    // "Call · <outcome> · …" shape, as call notes — so the skip and its
    // reason show in the Leads page Feedback tab. The queue moves on at once;
    // if the save fails the caller is told, since a skip the CRM never
    // received is a gap nobody would otherwise know about.
    createLeadActivity({
      post: `Call · Skipped · ${skipReason}${note ? `\n${note}` : ""}`,
      parentId: skipped.id,
      parentType: "Lead",
      type: "Post",
      isInternal: false,
      attachmentsIds: [],
    })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ["lead-stream", skipped.id] });
        queryClient.invalidateQueries({ queryKey: ["calling-notes", skipped.id] });
      })
      .catch(() =>
        toast.error(
          `Skip of ${skipped.name || "this lead"} could not be added to the lead's history. Check your connection and skip it again if it comes back.`,
        ),
      )
      .finally(refreshAfterCall);

    bumpActivity({ skipped: 1 });
    markHandled(skipped);
    setSkipOpen(false);
    setSkipReason("");
    setSkipNote("");
  };

  const switchMode = (id) => {
    setMode(id);
    setHandled(new Map());
  };

  const shellProps = {
    isSidebarOpen,
    onToggleSidebar: () => setIsSidebarOpen((v) => !v),
    onCloseSidebar: () => setIsSidebarOpen(false),
  };

  const openLead = (id) => navigate(`/Lead/view/${id}`);

  // --- Screens -----------------------------------------------------------
  if (isLoading) {
    return (
      <Shell {...shellProps}>
        {/* Same columns and heights as the start screen below, so nothing
            jumps under the pointer when the queue arrives. */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-6">
          <div className="min-w-0 space-y-4">
            <BetaNotice />
            <div className="h-[394px] animate-pulse rounded-2xl bg-muted sm:h-[225px]" />
            <div className="h-[515px] animate-pulse rounded-2xl bg-muted sm:h-[527px]" />
          </div>
          <div className="min-w-0 space-y-4">
            <div className="h-[376px] animate-pulse rounded-2xl bg-muted" />
            <div className="h-[390px] animate-pulse rounded-2xl bg-muted" />
          </div>
        </div>
      </Shell>
    );
  }

  if (!user?.id) {
    return (
      <Shell {...shellProps}>
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <Icon name="UserX" size={28} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium text-foreground">Could not identify your account</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            The queue serves leads assigned to you, so it needs to know who you
            are. Signing out and back in usually fixes this.
          </p>
        </div>
      </Shell>
    );
  }

  if (isError) {
    return (
      <Shell {...shellProps}>
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <Icon name="CloudOff" size={28} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium text-foreground">Could not load your queue</p>
          <Button onClick={() => refetch()} className="mt-4">
            Try again
          </Button>
        </div>
      </Shell>
    );
  }

  const subtitle =
    view === "team"
      ? "Team view · today, this week, this month"
      : view === "cleanup"
        ? `Cleanup drive · open leads older than ${DEFAULTS.backlogCutoffDays} days`
        : `Leads served in priority order · ${remaining} lead${remaining === 1 ? "" : "s"} due now`;

  return (
    <Shell {...shellProps}>
      <div
        className={`grid grid-cols-1 gap-4 xl:gap-6 ${
          view === "call" ? "xl:grid-cols-[minmax(0,1fr)_340px]" : ""
        }`}
      >
        <div className="min-w-0 space-y-4">
          <BetaNotice />

          {/* --- Header strip --- */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"
                >
                  <Icon name="PhoneCall" size={20} />
                </span>
                <div className="min-w-0">
                  <h1 className="flex items-center gap-2 text-xl font-bold leading-tight text-foreground sm:text-2xl">
                    Calling List
                    <span
                      title="This section is currently in testing"
                      className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300"
                    >
                      Beta
                    </span>
                  </h1>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {subtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-full border border-border p-0.5">
                  {MODES.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => switchMode(opt.id)}
                      aria-pressed={mode === opt.id}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        mode === opt.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {started && view === "call" && (
                  <Button
                    variant="outline"
                    size="sm"
                    iconName="Pause"
                    iconPosition="left"
                    onClick={() => setStarted(false)}
                  >
                    Pause
                  </Button>
                )}
              </div>
            </div>

            {/* Spec, caller view: "today's target, calls dialled, calls
                connected, promises due today, and leads still waiting". */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <Stat
                icon="Target"
                label="Today's target"
                value={activity.dialled}
                suffix={` / ${target}`}
                tint="#E04A5F"
              />
              <Stat icon="Phone" label="Calls dialled" value={activity.dialled} tint="#10B981" />
              <Stat
                icon="CheckCircle2"
                label="Connected"
                value={activity.connected}
                tint="#059669"
              />
              <Stat
                icon="CalendarClock"
                label="Promises due today"
                value={built.promisesToday}
                tint="#F59E0B"
                alert={built.missedPromises ? `${built.missedPromises} missed` : null}
              />
              <Stat icon="Users" label="In queue" value={remaining} tint="#6366F1" />
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="text-[12px] font-medium text-foreground">Daily progress</span>
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  <span className="font-semibold text-foreground">{pct}%</span> (
                  {activity.dialled} of {target} calls
                  {activity.skipped ? ` · ${activity.skipped} skipped` : ""})
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={reduceMotion ? false : { width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: reduceMotion ? 0 : 0.6, ease: "easeOut" }}
                />
              </div>
            </div>
          </div>

          {view === "call" && autoWidened && mode === "everyone" && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm dark:border-blue-500/25 dark:bg-blue-500/10">
              <Icon name="Info" size={15} className="text-blue-600 dark:text-blue-300" />
              <span className="text-blue-800 dark:text-blue-200">
                No leads are assigned to you, so the queue is showing everyone's.
              </span>
            </div>
          )}

          {view === "call" && backlog.length > 0 && (
            <button
              type="button"
              onClick={() => switchMode("cleanup")}
              className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-left text-sm transition-colors hover:bg-teal-100 dark:border-teal-500/25 dark:bg-teal-500/10 dark:hover:bg-teal-500/15"
            >
              <Icon name="Archive" size={15} className="text-teal-600 dark:text-teal-300" />
              <span className="flex-1 text-teal-800 dark:text-teal-200">
                <strong className="tabular-nums">{backlog.length}</strong>{" "}
                {backlog.length === 1 ? "lead" : "leads"} older than{" "}
                {DEFAULTS.backlogCutoffDays} days{" "}
                {backlog.length === 1 ? "comes" : "come"} at the end of your queue, marked in teal.
              </span>
              <span className="text-[12px] font-semibold text-teal-800 underline underline-offset-2 dark:text-teal-200">
                Cleanup drive
              </span>
            </button>
          )}

          {/* --- Body --- */}
          {view === "team" ? (
            <TeamQueueView leads={enriched} onOpenLead={openLead} />
          ) : view === "cleanup" ? (
            <CleanupDrive onOpenLead={openLead} />
          ) : !started ? (
            <div className="rounded-2xl border border-border bg-card p-8 text-center sm:p-12">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icon name="PhoneCall" size={24} />
              </span>
              <h2 className="text-lg font-semibold text-foreground">
                {live.length ? "Ready when you are" : "Nothing due right now"}
              </h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {live.length
                  ? "Leads are served in priority order. You will not choose who to call next — the queue decides."
                  : examined === 0
                    ? "No leads are assigned to you yet."
                    : `Looked at ${examined} of your leads — none are due.`}
              </p>

              {!live.length && examined > 0 && (
                <div className="mx-auto mt-5 max-w-sm space-y-1.5 rounded-xl bg-muted/60 p-4 text-left">
                  {[
                    [skipped.notDue, "scheduled for later"],
                    [skipped.closed, "closed or lost"],
                    [skipped.backlog, `older than ${DEFAULTS.backlogCutoffDays} days`],
                    [skipped.offGuideline, "status outside the calling guideline"],
                  ]
                    .filter(([n]) => n > 0)
                    .map(([n, label]) => (
                      <div key={label} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                        <span className="text-muted-foreground">{label}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-foreground">{n}</span>
                      </div>
                    ))}

                  {skipped.offGuideline > 0 && (
                    <p className="border-t border-border pt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                      Not in the guideline:{" "}
                      {Object.entries(offGuidelineStatuses)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 4)
                        .map(([name, n]) => `${name} (${n})`)
                        .join(", ")}
                    </p>
                  )}
                </div>
              )}

              {live.length > 0 && (
                <>
                  <Button onClick={() => setStarted(true)} className="mt-5 h-11 rounded-xl px-6">
                    Start calling
                  </Button>

                  <div className="mx-auto mt-8 max-w-md text-left">
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Next up
                    </p>
                    <ol className="space-y-1.5">
                      {live.slice(0, 3).map((item, i) => {
                        const meta = BUCKET_META[item._bucket];
                        return (
                          <li
                            key={item.id}
                            className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5"
                          >
                            <span className="w-4 shrink-0 text-center text-[11px] font-semibold tabular-nums text-muted-foreground">
                              {i + 1}
                            </span>
                            <span
                              aria-hidden="true"
                              className="h-7 w-1 shrink-0 rounded-full"
                              style={{ backgroundColor: meta?.tone }}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium text-foreground">
                                {item.name || "Unnamed lead"}
                              </span>
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {item._reason}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                    {live.length > 3 && (
                      <p className="mt-2 text-center text-[11px] text-muted-foreground">
                        and {live.length - 3} more
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : !lead ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <Icon name="CheckCircle2" size={26} />
              </span>
              <h2 className="text-lg font-semibold text-foreground">Queue cleared</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {activity.dialled} dialled, {activity.connected} connected today.
                New leads will appear here by themselves.
              </p>
              <Button variant="outline" onClick={() => refetch()} className="mt-5">
                Check now
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* grid-cols-1 = minmax(0,1fr): without it the single mobile
                  column grows to its widest content (a long link in a note)
                  and the whole card runs off the screen. */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={lead.id}
                  initial={reduceMotion ? false : { opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                >
                  <LeadCard
                    lead={lead}
                    position={handled.size + 1}
                    total={handled.size + live.length}
                    senderName={senderName}
                    onOpenFull={() => openLead(lead.id)}
                    onScheduleMeeting={
                      canCreateMeeting
                        ? () => setMeetingCtx({ lead, panel: MEETING_ADD })
                        : undefined
                    }
                    onOpenMeeting={
                      canReadMeeting
                        ? (id) => setMeetingCtx({ lead, panel: { mode: "view", id } })
                        : undefined
                    }
                  />
                </motion.div>
              </AnimatePresence>

              <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon name="ClipboardList" size={13} />
                  </span>
                  Log this call
                </h3>
                <DispositionForm
                  key={lead.id}
                  lead={lead}
                  isSaving={isSaving}
                  senderName={senderName}
                  onSave={handleSave}
                  onSkip={() => setSkipOpen(true)}
                />
              </div>
            </div>
          )}
        </div>

        {view === "call" && (
          <div className="min-w-0 space-y-4">
            <PriorityLadder counts={counts} activeBucket={lead?._bucket} />
            <QueueRules />
          </div>
        )}
      </div>

      {/* --- Skip dialog --- */}
      <AnimatePresence>
        {skipOpen && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="absolute inset-0 bg-black/50" onClick={() => setSkipOpen(false)} />
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={reduceMotion ? false : { scale: 0.96, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-5"
            >
              <h3 className="font-semibold text-foreground">Why are you skipping this lead?</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                A reason is required. Skips are counted per caller and written to
                the lead's history — this is how cherry-picking is spotted.
              </p>

              <div className="mt-4 space-y-2">
                {SKIP_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSkipReason(reason)}
                    aria-pressed={skipReason === reason}
                    className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                      skipReason === reason
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                        skipReason === reason ? "border-primary bg-primary" : "border-border"
                      }`}
                    />
                    {reason}
                  </button>
                ))}
              </div>

              {skipReason === "Other" && (
                <textarea
                  rows={2}
                  autoFocus
                  value={skipNote}
                  onChange={(e) => setSkipNote(e.target.value)}
                  placeholder="Say why — this is required"
                  className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              )}

              {!canSkip && (
                <p className="mt-3 text-[11.5px] text-muted-foreground">
                  {skipReason === "Other" ? "Write the reason to continue." : "Pick a reason to continue."}
                </p>
              )}

              <div className="mt-4 flex gap-2">
                <Button variant="outline" onClick={() => setSkipOpen(false)} className="flex-1">
                  Cancel
                </Button>
                <Button onClick={confirmSkip} disabled={!canSkip} className="flex-1">
                  Skip lead
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {meetingCtx && (
        <LeadMeetingDrawer
          lead={meetingCtx.lead}
          panel={meetingCtx.panel}
          onClose={() => setMeetingCtx(null)}
        />
      )}
    </Shell>
  );
};

const MEETING_ADD = { mode: "add" };

export default CallingList;
