import React from "react";
import { useQuery } from "@tanstack/react-query";
import Icon from "components/AppIcon";
import {
  BUCKET,
  BUCKET_META,
  DEFAULTS,
  attemptsOf,
  isLadderStatus,
  parseEspoDate,
} from "../utils/queueEngine";
import { fetchLeadNotes } from "../services/callingList.service";
import { whatsappLink } from "../utils/whatsapp";
import { getStatusTheme } from "utils/leadStatus";
import { useUpcomingMeetings } from "hooks/useUpcomingMeetings";
import UpcomingMeetingChip from "pages/deals/components/UpcomingMeetingChip";

/**
 * The one lead in front of the caller.
 *
 * Everything on this card answers a question the caller has in the three
 * seconds before they dial: who is this, why am I calling them now, how many
 * times have we already tried, and what happened last time. Anything that
 * does not answer one of those is left off — the full lead is one click away.
 */
const digitsOf = (v) => String(v ?? "").replace(/\D/g, "");

const initialsOf = (name) =>
  String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

const formatWhen = (value) => {
  const d = parseEspoDate(value);
  if (!d) return "—";
  return d.toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
};

const ago = (value) => {
  const d = parseEspoDate(value);
  if (!d) return null;
  const mins = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return `${Math.round(hrs / 24)} d ago`;
};

const Fact = ({ icon, label, children, tone }) => (
  <div className="flex min-w-0 items-start gap-2">
    <Icon
      name={icon}
      size={13}
      className="mt-[3px] shrink-0 text-muted-foreground"
    />
    <div className="min-w-0">
      <p className="text-[10.5px] uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className={`truncate text-[13px] font-medium ${tone || "text-foreground"}`}>
        {children || "—"}
      </p>
    </div>
  </div>
);

const LeadCard = ({
  lead,
  position,
  total,
  onOpenFull,
  onScheduleMeeting,
  onOpenMeeting,
  senderName,
}) => {

  // Notes are fetched per lead, not with the queue. Pulling three stream rows
  // for 548 leads to show three of them is the kind of request nobody
  // notices writing and everybody notices loading.
  const { data: notes = [], isLoading: notesLoading } = useQuery({
    queryKey: ["calling-notes", lead?.id],
    queryFn: () => fetchLeadNotes(lead?.id, 3),
    enabled: Boolean(lead?.id),
    staleTime: 5 * 60 * 1000,
  });

  // Planned meetings still to come, so the caller sees one is already booked
  // before making another. One small request for the card in front of them.
  const { data: upcomingMeetings = [] } = useUpcomingMeetings(lead?.id);

  if (!lead) return null;

  const meta = BUCKET_META[lead._bucket];
  const tone = meta?.tone || "var(--color-primary)";
  const phone = digitsOf(lead.phoneNumber);
  const attempts = attemptsOf(lead);
  const maxAttempts = DEFAULTS.maxAttempts;

  // The timing chip beside the bucket. Which clock matters depends on the
  // rung: a new lead is measured from when it arrived, everything else from
  // the time it was promised.
  const timing =
    lead._bucket === BUCKET.NEW || lead._backlog
      ? ago(lead.createdAt)
      : ago(lead.cNextContact);

  // Spec: "One automatic WhatsApp after attempt 3." Until the backend can
  // send it, the card flags the one call where it is due, so it is not missed
  // and not repeated on every call after.
  const nudgeWhatsApp = phone && attempts === DEFAULTS.whatsappAfterAttempt;
  const waLink = whatsappLink(lead, senderName);

  const onLadder = isLadderStatus(lead.status);
  const round = attempts < DEFAULTS.round1Attempts ? "Round 1" : "Round 2";

  return (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-card"
      // An old (90+ day) lead gets its colour on the whole card, not just the
      // top edge, so it never reads as part of the normal queue.
      style={
        lead._backlog
          ? { borderColor: `${tone}66`, backgroundColor: `${tone}0d` }
          : undefined
      }
    >
      {/* Why this lead — the queue chose it, so it owes an explanation. The
          bucket's colour runs along the top edge as a constant reminder of
          which rung is being served. */}
      <div className="h-1 w-full" style={{ backgroundColor: tone }} />

      <div className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              title={lead._reason}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{ backgroundColor: `${tone}1f`, color: tone }}
            >
              <Icon name="Flag" size={11} />
              {meta?.label || "Queued"}
            </span>
            {lead._missed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-semibold text-destructive">
                <Icon name="AlertCircle" size={11} />
                Missed promise
              </span>
            )}
            {timing && (
              <span className="rounded-full bg-muted px-2 py-1 text-[11px] text-muted-foreground">
                {timing}
              </span>
            )}
          </div>

          {Number.isFinite(position) && Number.isFinite(total) && (
            <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold tabular-nums text-muted-foreground">
              #{position} of {total}
            </span>
          )}
        </div>

        <p className="-mt-1 mb-3 text-[12.5px] text-muted-foreground">
          {lead._reason}
        </p>

        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[15px] font-bold"
            style={{ backgroundColor: `${tone}26`, color: tone }}
          >
            {initialsOf(lead.name)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xl font-bold leading-tight text-foreground sm:text-[22px]">
              {lead.name || "Unnamed lead"}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${getStatusTheme(lead.status).pill}`}
              >
                {lead.status || "No status"}
              </span>
              {(lead.source || lead.campaignName) && (
                <span className="truncate text-[11.5px] text-muted-foreground">
                  via {[lead.source, lead.campaignName].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* The number gets its own row at a tappable size — this is the one
            thing on the card the caller must be able to hit without looking.
            The labelled buttons share the row below it. */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <a
            href={phone ? `tel:${phone}` : undefined}
            aria-disabled={!phone}
            className={`inline-flex h-14 min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-primary-foreground transition-transform active:scale-[0.98] ${
              phone
                ? "bg-primary hover:brightness-110"
                : "pointer-events-none bg-muted text-muted-foreground"
            }`}
          >
            <Icon name="Phone" size={17} />
            <span className="truncate">
              {phone ? lead.phoneNumber : "No number"}
            </span>
          </a>

          {phone && (
            <>
              <a
                href={waLink || `https://wa.me/${phone}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Message on WhatsApp"
                title="Message on WhatsApp"
                className={`relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border text-emerald-600 transition-colors hover:bg-muted dark:text-emerald-400 ${
                  nudgeWhatsApp
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : "border-border"
                }`}
              >
                <Icon name="MessageCircle" size={18} />
                <span className="text-[10.5px] font-medium leading-none">WhatsApp</span>
                {nudgeWhatsApp && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-card"
                  />
                )}
              </a>

              <a
                href={`tel:${phone}`}
                aria-label="Call"
                title="Call"
                className="flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border text-blue-600 transition-colors hover:bg-muted dark:text-blue-400"
              >
                <Icon name="Phone" size={17} />
                <span className="text-[10.5px] font-medium leading-none">Call</span>
              </a>
            </>
          )}

          {onScheduleMeeting && (
            <button
              type="button"
              onClick={onScheduleMeeting}
              aria-label="Schedule meeting"
              title={
                upcomingMeetings.length
                  ? `${upcomingMeetings.length} meeting(s) already scheduled`
                  : "Schedule meeting"
              }
              className="relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border text-violet-600 transition-colors hover:bg-muted dark:text-violet-400"
            >
              <Icon name="CalendarPlus" size={17} />
              <span className="text-[10.5px] font-medium leading-none">Meeting</span>
              {upcomingMeetings.length > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-card"
                >
                  {upcomingMeetings.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenFull}
            aria-label="Open full lead"
            title="Open full lead"
            className="flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Icon name="ExternalLink" size={17} />
            <span className="text-[10.5px] font-medium leading-none">Open</span>
          </button>
        </div>

        {nudgeWhatsApp && (
          <p className="mt-2 text-[11.5px] text-emerald-700 dark:text-emerald-300">
            3 attempts and no contact — the WhatsApp message is due now. The
            green button opens it already written.
          </p>
        )}

        <UpcomingMeetingChip
          className="mt-3"
          meetings={upcomingMeetings}
          onOpen={onOpenMeeting}
        />

        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4 sm:grid-cols-3">
          <Fact icon="Building2" label="Project">
            {lead.cProject}
          </Fact>
          <Fact icon="Layers" label="Sector">
            {lead.cSector}
          </Fact>
          <Fact icon="Target" label="Status">
            {lead.status}
          </Fact>

          {/* Attempts is the number that decides when this lead is called
              next and when it stops being called at all, so it is shown
              against its ceiling rather than on its own. */}
          <Fact
            icon="PhoneOutgoing"
            label="Attempts"
            tone={
              attempts >= maxAttempts - 1
                ? "text-destructive"
                : attempts >= DEFAULTS.whatsappAfterAttempt
                  ? "text-amber-600 dark:text-amber-300"
                  : undefined
            }
          >
            <span className="tabular-nums">
              {attempts} <span className="text-muted-foreground">/ {maxAttempts}</span>
              {onLadder && attempts > 0 && (
                <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                  · {round}
                </span>
              )}
            </span>
          </Fact>
          <Fact icon="CalendarClock" label="Next call">
            {lead.cNextContact ? formatWhen(lead.cNextContact) : "Not set"}
          </Fact>
          <Fact icon="Clock" label="Last touched">
            {formatWhen(lead.modifiedAt)}
          </Fact>
        </div>

        {/* --- Recent notes ------------------------------------------------
            The Lead's own `description` holds ONE note and is overwritten on
            every save, so the history has to come from the stream. Three is
            the right number: it covers "what did we agree last time" and the
            call before it, without turning the card into a log file. */}
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Icon name="FileText" size={12} />
              Recent notes (last 3)
            </p>
            <button
              type="button"
              onClick={onOpenFull}
              className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-primary transition-colors hover:brightness-110"
            >
              Open full lead
              <Icon name="ArrowUpRight" size={12} />
            </button>
          </div>

          {notesLoading ? (
            <div className="space-y-2">
              <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          ) : notes.length || lead.description ? (
            <ol className="space-y-2">
              {notes.map((n) => (
                <li key={n.id} className="flex gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tone }}
                  />
                  <div className="min-w-0">
                    <p className="line-clamp-4 whitespace-pre-line text-[13px] leading-snug text-foreground [overflow-wrap:anywhere]">
                      {n.text}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                      {formatWhen(n.at)}
                      {n.by ? ` · ${n.by}` : ""}
                    </p>
                  </div>
                </li>
              ))}

              {/* The record's own note is shown only when the stream gave us
                  nothing — otherwise it is the same text twice. */}
              {!notes.length && lead.description && (
                <li className="flex gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tone }}
                  />
                  <p className="line-clamp-3 min-w-0 text-[13px] leading-snug text-foreground [overflow-wrap:anywhere]">
                    {lead.description}
                  </p>
                </li>
              )}
            </ol>
          ) : (
            <p className="text-[12.5px] text-muted-foreground">
              No notes yet — this is the first conversation on record.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default LeadCard;
