import React from "react";
import Icon from "components/AppIcon";
import { useIsMobile } from "hooks/useIsMobile";
import { NOT_INTERESTED, NOT_PICKED, num, pct, sourceLabel } from "../utils/buildReport";
import { ArrivalChart, BarList, Bones, Empty, Highlights, Panel, Section, Tile } from "./ReportParts";
import LiquidSources from "./LiquidSources";
import PeopleTable from "./PeopleTable";

const FAILED = "Could not load. Use the refresh button above to try again.";
const NONE = "Not available";

/**
 * Two halves on purpose: what CAME IN during the period, and what the team DID
 * during it — most of a day's calls are on older leads, so mixing the two
 * would make both numbers wrong.
 */
const ReportSummary = ({ period, report, loading, isSwitching, filters, onDrill, onPerson }) => {
  // Two cards per row leave room for about nine letters of title on a phone.
  const isMobile = useIsMobile();
  const { leads, calls, meetings, followUps, people, highlights } = report;
  // While a new period loads the old numbers stay, dimmed; the new period's
  // comparison must not be printed next to them.
  const versus = isSwitching ? undefined : period.prev?.label;
  const ofLeads = (n) => (leads?.stageTotal ? `${pct(n, leads.stageTotal)}% of new leads` : "Of the new leads");
  const count = (n) => (leads?.hasStages ? num(n) : null);

  const openStage = (key) => {
    const s = leads.stages.find((x) => x.key === key);
    if (s?.statuses.length) onDrill({ label: s.label, statusIn: s.statuses });
  };

  const narrowed = [filters.source && sourceLabel(filters.source), filters.sector].filter(Boolean).join(" · ");
  const sources = leads
    ? leads.sources.map((s) => ({
        ...s,
        key: s.key || "none",
        canOpen: Boolean(s.value) && !filters.source,
        hint: `${s.hot} hot or converted`,
      }))
    : [];
  // Two rows of three: six sources, or five and the rest together.
  const topSources = sources.slice(0, sources.length > 6 ? 5 : 6);
  const restCount = sources.slice(topSources.length).reduce((n, s) => n + s.count, 0);
  if (restCount) topSources.push({ key: "rest", label: "Others", count: restCount, canOpen: false });

  return (
    <div className={`transition-opacity duration-200 ${isSwitching ? "opacity-50" : ""}`} aria-busy={isSwitching}>
      <Section title="New leads" note={narrowed ? `Only ${narrowed}` : "Leads that came in during this period"}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Tile
            title="New leads" icon="Users" iconColor="#8C1226"
            value={leads ? num(leads.total) : null} isLoading={loading.leads}
            delta={leads?.delta} versus={versus}
            description={versus ? undefined : isSwitching ? "Loading…" : "Came in during this period"}
            onOpen={() => onDrill(null)} openLabel="Show these leads"
          />
          <Tile
            title="Hot" icon="Flame" iconColor="#2F7D53"
            value={count(leads?.stage("hot"))} isLoading={loading.leads}
            description={ofLeads(leads?.stage("hot"))}
            onOpen={() => openStage("hot")} openLabel="Show hot leads"
          />
          <Tile
            title="Not picked" icon="PhoneOff" iconColor="#C2760C"
            value={count(leads?.notPicked)} isLoading={loading.leads}
            description={ofLeads(leads?.notPicked)}
            onOpen={() => onDrill({ label: "Not picked", statusIn: NOT_PICKED })} openLabel="Show leads that did not pick up"
          />
          <Tile
            title={isMobile ? "Declined" : "Not interested"} icon="XCircle" iconColor="#6B7280"
            value={count(leads?.notInterested)} isLoading={loading.leads}
            description={isMobile ? "Not interested" : ofLeads(leads?.notInterested)}
            onOpen={() => onDrill({ label: "Not interested", statusIn: NOT_INTERESTED })} openLabel="Show leads that are not interested"
          />
        </div>

        {leads?.capped && (
          <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
            <Icon name="Info" size={15} className="mt-0.5 shrink-0" />
            Lead sources below are from the newest {num(leads.counted)} of {num(leads.total)} leads. Choose a shorter period or one person for the rest.
          </p>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Panel title="Where they are now" note="Click a row to see those leads">
            {loading.leads ? <Bones rows={7} /> : !leads ? <Empty>{FAILED}</Empty> : !leads.total ? <Empty>No new leads in this period.</Empty> : (
              <BarList
                items={leads.stages.map((s) => ({ ...s, canOpen: s.statuses.length > 0 }))}
                total={leads.stageTotal}
                onOpen={(s) => openStage(s.key)}
              />
            )}
          </Panel>
          <Panel title="Where they came from" note="Share of new leads by source">
            {loading.leads ? <Bones rows={7} /> : !leads ? <Empty>{FAILED}</Empty> : !leads.total ? <Empty>No new leads in this period.</Empty> : (
              <LiquidSources
                items={topSources} total={leads.counted}
                onOpen={(s) => onDrill({ label: s.label, source: s.value })}
              />
            )}
          </Panel>
          <Panel
            title="When they came in"
            note={leads?.arrivals?.unit === "day" ? "New leads per day" : "New leads per hour"}
            className="lg:col-span-2 2xl:col-span-1"
          >
            {loading.leads ? <Bones rows={5} /> : !leads ? <Empty>{FAILED}</Empty> : !leads.total ? <Empty>No new leads in this period.</Empty> : leads.arrivals ? (
              <ArrivalChart bars={leads.arrivals.bars} />
            ) : (
              <Empty>Choose a shorter period to see this.</Empty>
            )}
          </Panel>
        </div>
      </Section>

      <Section
        title="Work done"
        note={narrowed ? "On all leads. Source and sector do not apply here" : "On all leads, old and new"}
      >
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Tile
            title="Calls" icon="PhoneCall" iconColor="#1F6F7A"
            value={calls ? `${num(calls.calls)}${calls.truncated ? "+" : ""}` : null} isLoading={loading.calls}
            delta={calls?.delta} versus={versus}
            description={!calls && !loading.calls ? NONE : calls?.delta != null && versus ? undefined : isSwitching ? "Loading…" : "Saved in Calling List"}
          />
          <Tile
            title="Connected" icon="CheckCircle" iconColor="#2F7D53"
            value={calls ? `${num(calls.connected)}${calls.truncated ? "+" : ""}` : null} isLoading={loading.calls}
            description={
              !calls && !loading.calls ? NONE : !calls?.calls ? "Calls that were answered"
                : `${calls.rate}% of calls${calls.prevRate == null || calls.truncated ? "" : `, was ${calls.prevRate}%`}`
            }
          />
          <Tile
            title="Meetings" icon="CalendarDays" iconColor="#6B2D5C"
            value={meetings ? num(meetings.total) : null} isLoading={loading.meetings}
            description={!meetings && !loading.meetings ? NONE : meetings?.total ? `${num(meetings.held)} held, ${num(meetings.planned)} planned` : "By meeting date"}
          />
          <Tile
            title={isMobile ? "Pending" : "Follow-ups left"} icon="AlarmClock" iconColor="#B3261E"
            value={followUps ? num(followUps.total) : null} isLoading={loading.followUps}
            description={followUps ? `${isMobile ? "Follow-ups: " : ""}${num(followUps.dueToday)} due today, ${num(followUps.late)} overdue` : loading.followUps ? "As of now" : NONE}
          />
        </div>

        <div className="mt-4 grid gap-4 2xl:grid-cols-3">
          <Panel title="Person by person" note="Calls count once saved in Calling List. Follow-ups are what is left right now." className="2xl:col-span-2">
            <PeopleTable
              people={people} calls={calls} meetings={meetings} followUps={followUps}
              leadsCapped={!leads || leads.capped}
              isLoading={loading.leads || loading.calls}
              assignUser={filters.assignUser} onPerson={onPerson}
            />
          </Panel>
          <Panel title="Worth a look">
            {Object.values(loading).some(Boolean) ? <Bones rows={5} /> : <Highlights items={highlights} onOpenStage={openStage} />}
          </Panel>
        </div>
      </Section>
    </div>
  );
};

export default ReportSummary;
