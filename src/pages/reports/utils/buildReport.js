/**
 * Report numbers from raw rows. Pure functions: no React, no fetch.
 * Any part may be null (still loading, failed, or not allowed); whatever
 * depends on it is null too, never a made-up zero.
 */
import { parseEspoUtc, localDay } from "utils/espoDate";
import { LEAD_STATUS_OPTIONS } from "utils/leadStatus";
import { spanSoFar } from "./reportPeriod";
import { isSkipRow } from "pages/callingList/services/callingList.service";
import {
  OTHER_STAGE,
  STAGES,
  stageOf,
  statusValuesOf,
} from "pages/deals/analysis/leadAnalysis.utils";

export const NOT_PICKED = ["Call Not Picked", "Call Not Connecting"];
export const NOT_INTERESTED = ["Not interested"];

const stageStatuses = (key) => statusValuesOf(key, LEAD_STATUS_OPTIONS);

/** Every number on the page that is a set of statuses, for exact counting. */
export const STATUS_GROUPS = {
  ...Object.fromEntries(STAGES.map((s) => [s.key, stageStatuses(s.key)])),
  notPicked: NOT_PICKED,
  notInterested: NOT_INTERESTED,
};

export const num = (n) => Number(n || 0).toLocaleString("en-IN");
export const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

const lower = (v) => String(v ?? "").trim().toLowerCase();
const isOneOf = (list) => {
  const set = new Set(list.map(lower));
  return (row) => set.has(lower(row.status));
};

/** "facebook" is how the CRM stores it; it is not how anyone writes it. */
export const sourceLabel = (source) => {
  const s = String(source || "").trim();
  if (!s) return "No source";
  return s[0].toUpperCase() + s.slice(1);
};

const hourText = (h) => {
  const hour = ((h + 11) % 12) + 1;
  return `${hour} ${h % 24 < 12 ? "AM" : "PM"}`;
};
export const hourSpan = (h) => `${hourText(h)} – ${hourText(h + 1)}`;

/** When leads came in: by hour for one day, by day up to two months. */
const buildArrivals = (rows, period, now) => {
  const dates = rows.map((r) => parseEspoUtc(r.createdAt)).filter(Boolean);

  if (period.days === 1) {
    const counts = Array(24).fill(0);
    dates.forEach((d) => (counts[d.getHours()] += 1));
    const used = counts.flatMap((c, h) => (c ? [h] : []));
    const first = Math.min(9, ...used);
    const last = Math.max(19, ...used);
    return {
      unit: "hour",
      bars: counts
        .map((count, h) => ({ key: h, count, tick: hourText(h), label: hourSpan(h) }))
        .slice(first, last + 1),
    };
  }

  if (period.days > 62) return null;
  const counts = new Map();
  dates.forEach((d) => counts.set(localDay(d), (counts.get(localDay(d)) || 0) + 1));
  const bars = [];
  for (
    let d = new Date(period.from);
    d < period.to && d <= now;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    bars.push({
      key: localDay(d),
      count: counts.get(localDay(d)) || 0,
      tick: period.days <= 7 ? d.toLocaleDateString("en-GB", { weekday: "short" }) : String(d.getDate()),
      label: d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }),
    });
  }
  return { unit: "day", bars };
};

export const buildLeadPart = (data, now = new Date()) => {
  if (!data) return null;
  const { rows, total, capped, prevTotal, period, exact } = data;

  const stageCounts = {};
  const sources = new Map();
  rows.forEach((lead) => {
    const stage = stageOf(lead.status).key;
    stageCounts[stage] = (stageCounts[stage] || 0) + 1;

    const key = lead.source || "";
    const s = sources.get(key) || { key, value: lead.source || null, label: sourceLabel(key), count: 0, hot: 0 };
    s.count += 1;
    if (stage === "hot" || stage === "converted") s.hot += 1;
    sources.set(key, s);
  });

  if (exact) {
    const known = STAGES.reduce((n, s) => n + exact[s.key], 0);
    STAGES.forEach((s) => (stageCounts[s.key] = exact[s.key]));
    stageCounts.other = Math.max(0, total - known);
  }

  const stages = [...STAGES, OTHER_STAGE]
    .map((s) => ({
      key: s.key,
      label: s.label,
      hint: s.key === "converted" ? "Came in during this period and is converted by now" : s.hint,
      color: s.color,
      count: stageCounts[s.key] || 0,
      statuses: stageStatuses(s.key),
    }))
    .filter((s) => s.key !== "other" || s.count);

  return {
    rows,
    total,
    counted: rows.length, // what the source split adds up to
    stageTotal: exact ? total : rows.length, // what the stage split adds up to
    hasStages: !capped || Boolean(exact),
    capped,
    delta: prevTotal == null ? null : total - prevTotal,
    stages,
    stage: (key) => stageCounts[key] || 0,
    notPicked: exact ? exact.notPicked : rows.filter(isOneOf(NOT_PICKED)).length,
    notInterested: exact ? exact.notInterested : rows.filter(isOneOf(NOT_INTERESTED)).length,
    noOwner: rows.filter((r) => !r.assignedUserId).length,
    sources: [...sources.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    // A sample's missing days would read as quiet days.
    arrivals: capped ? null : buildArrivals(rows, period, now),
  };
};

export const buildCallPart = (data) => {
  if (!data) return null;
  const rows = data.rows.filter((r) => !isSkipRow(r));
  const connected = rows.filter((r) => r.status === "Held").length;

  const hours = new Map();
  rows.forEach((r) => {
    const h = parseEspoUtc(r.dateStart)?.getHours();
    if (h == null) return;
    const slot = hours.get(h) || { hour: h, calls: 0, connected: 0 };
    slot.calls += 1;
    if (r.status === "Held") slot.connected += 1;
    hours.set(h, slot);
  });

  return {
    rows,
    calls: rows.length,
    connected,
    rate: pct(connected, rows.length),
    delta: data.prev && !data.truncated ? rows.length - data.prev.dialled : null,
    prevRate: data.prev?.dialled ? pct(data.prev.connected, data.prev.dialled) : null,
    truncated: data.truncated,
    hours: [...hours.values()],
  };
};

export const buildMeetingPart = (data) => {
  if (!data) return null;
  const rows = data.rows.filter((r) => r.status !== "Not Held");
  const held = rows.filter((r) => r.status === "Held").length;
  return { rows, total: rows.length, held, planned: rows.length - held };
};

export const buildFollowUpPart = (data, now = new Date()) => {
  if (!data) return null;
  const today = localDay(now);
  const rows = data.rows.map((r) => {
    const due = parseEspoUtc(r.cNextContact);
    return { ...r, late: !due || localDay(due) !== today };
  });
  const dueToday = rows.filter((r) => !r.late).length;
  const total = data.truncated ? data.total : rows.length;
  // Newest first, so today's are all in the rows even when the list is cut.
  return { rows, total, dueToday, late: total - dueToday, truncated: data.truncated };
};

/** One row per person, across everything that has a person on it. */
export const buildPeople = ({ leads, calls, meetings, followUps }) => {
  const people = new Map();
  const at = (id, name) => {
    const key = id || "";
    if (!people.has(key)) {
      people.set(key, {
        id: key,
        name: id ? name || "Unknown" : "No owner",
        leads: 0, hot: 0, converted: 0, calls: 0, connected: 0, meetings: 0, dueToday: 0, late: 0,
      });
    }
    const p = people.get(key);
    if (id && name && p.name === "Unknown") p.name = name;
    return p;
  };

  leads?.rows.forEach((l) => {
    const p = at(l.assignedUserId, l.assignedUserName);
    const stage = stageOf(l.status).key;
    p.leads += 1;
    if (stage === "hot") p.hot += 1;
    if (stage === "converted") p.converted += 1;
  });
  calls?.rows.forEach((c) => {
    const p = at(c.assignedUserId, c.assignedUserName);
    p.calls += 1;
    if (c.status === "Held") p.connected += 1;
  });
  meetings?.rows.forEach((m) => {
    at(m.assignedUserId, m.assignedUserName).meetings += 1;
  });
  followUps?.rows.forEach((f) => {
    const p = at(f.assignedUserId, f.assignedUserName);
    if (f.late) p.late += 1;
    else p.dueToday += 1;
  });

  return [...people.values()].sort(
    (a, b) =>
      !a.id - !b.id || // "No owner" is not a person; it goes last
      b.calls - a.calls ||
      b.leads - a.leads ||
      b.late + b.dueToday - (a.late + a.dueToday) ||
      a.name.localeCompare(b.name),
  );
};

/** What is worth acting on, in words. Small samples say nothing on purpose. */
export const buildHighlights = ({ period, leads, calls, followUps, people }) => {
  const out = [];
  const wide = !leads?.capped; // counts from a sample are not counts

  const fresh = leads?.stage("new") || 0;
  if (leads?.hasStages && fresh) {
    const oldest = leads.rows
      .filter((r) => stageOf(r.status).key === "new")
      .reduce((min, r) => Math.min(min, parseEspoUtc(r.createdAt)?.getTime() ?? min), Infinity);
    const hours = Math.floor((Date.now() - oldest) / 3600000);
    const wait = hours >= 48 ? `${Math.floor(hours / 24)} days` : hours >= 1 ? plural(hours, "hour") : null;
    out.push({
      key: "fresh",
      icon: "Hourglass",
      title: `${plural(fresh, "lead")} still marked New`,
      text: !wide ? "Nobody has worked on these yet." : wait ? `The oldest has been waiting ${wait}.` : "They came in within the last hour.",
      stage: "new",
      share: `${plural(fresh, "lead")} still marked New${wide && wait ? `, oldest waiting ${wait}` : ""}`,
    });
  }

  if (wide && leads?.noOwner) {
    out.push({
      key: "noOwner",
      icon: "UserX",
      title: `${plural(leads.noOwner, "lead")} with no owner`,
      text: "Nobody will call them until they are assigned.",
      share: `${plural(leads.noOwner, "lead")} with no owner`,
    });
  }

  if (calls && !calls.truncated && wide) {
    const idle = people.filter((p) => p.id && p.leads >= 3 && !p.calls);
    if (idle.length) {
      const names = idle.slice(0, 3).map((p) => p.name).join(", ");
      const more = idle.length > 3 ? ` and ${idle.length - 3} more` : "";
      out.push({
        key: "idle",
        icon: "PhoneOff",
        title: "New leads, but no calls logged",
        text: `${names}${more}. Only calls saved in Calling List are counted.`,
        share: `New leads but no calls logged: ${names}${more}`,
      });
    }
  }

  if (followUps?.late) {
    const [worst, second] = followUps.truncated ? [] : [...people].sort((a, b) => b.late - a.late);
    const named = worst?.id && second && worst.late > second.late && second.late;
    out.push({
      key: "late",
      icon: "AlarmClock",
      title: `${plural(followUps.late, "follow-up")} overdue`,
      share: named ? `Most overdue follow-ups: ${worst.name} (${num(worst.late)})` : null,
      text:
        named
          ? `${worst.name} has the most: ${num(worst.late)}.`
          : "The planned contact date has already passed.",
    });
  }

  const good = (leads?.sources || []).filter((s) => s.value && s.count >= 5 && s.hot);
  const best = [...good].sort((a, b) => b.hot / b.count - a.hot / a.count)[0];
  if (best && leads.sources.length > 1) {
    out.push({
      key: "source",
      icon: "Trophy",
      title: `${best.label} is bringing the best leads`,
      text: `${best.hot} of ${best.count} are hot or converted.`,
      share: `Best source: ${best.label}, ${best.hot} of ${best.count} hot or converted`,
    });
  }

  if (calls && calls.calls >= 20) {
    const slots = calls.hours.filter((h) => h.calls >= 8);
    const top = [...slots].sort((a, b) => b.connected / b.calls - a.connected / a.calls)[0];
    if (slots.length >= 3 && top.connected && pct(top.connected, top.calls) > calls.rate) {
      out.push({
        key: "hour",
        icon: "PhoneCall",
        title: `Calls connect best at ${hourSpan(top.hour)}`,
        text: `${pct(top.connected, top.calls)}% connected, against ${calls.rate}% over ${period.days === 1 ? "the day" : "the period"}.`,
        share: `Calls connect best at ${hourSpan(top.hour)} (${pct(top.connected, top.calls)}%)`,
      });
    }
  }

  return out.slice(0, 5);
};

const change = (delta) =>
  delta == null ? "" : delta === 0 ? "same" : `${delta > 0 ? "▲" : "▼"} ${num(Math.abs(delta))}`;

/**
 * The report as a WhatsApp message: numbers and staff names, no lead details.
 * Zeros are left out so what is there gets read. Plain symbols, no emoji:
 * WhatsApp links can turn emoji into "?" on some desktops.
 */
export const buildShareText = ({
  period, personName, scope, asOf = new Date(),
  leads, calls, meetings, followUps, people, highlights = [],
}) => {
  const versus = period.prev?.label;
  const blocks = [];
  const add = (...lines) => {
    const kept = lines.filter(Boolean);
    if (kept.length) blocks.push(kept.join("\n"));
  };

  const active = people.filter((p) => p.id && (p.calls || p.meetings || p.leads));
  // With one person the totals are already theirs; a team list would repeat them.
  const team = !personName && active.length > 1 ? active : [];
  const who = personName || (active.length === 1 ? active[0].name : "");
  const time = asOf.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  add(
    `*${period.title.toUpperCase()}*`,
    period.inProgress ? `${spanSoFar(period, asOf)}, till ${time}` : period.dates,
    who && `Person: ${who}`,
    scope,
  );

  if (leads) {
    const vs = versus && change(leads.delta);
    add(
      `*New leads: ${num(leads.total)}*`,
      vs && `${vs === "same" ? "Same as" : `${vs} vs`} ${versus}`,
      ...(leads.hasStages
        ? leads.stages.filter((s) => s.count).map((s) => `• ${s.label}: ${num(s.count)}`)
        : []),
    );
    if (leads.total && !leads.capped) {
      const top = leads.sources.slice(0, 5);
      const rest = leads.total - top.reduce((n, s) => n + s.count, 0);
      add(
        "*Came from*",
        ...top.map((s) => `• ${s.label}: ${num(s.count)} (${pct(s.count, leads.total)}%)`),
        rest > 0 && `• Others: ${num(rest)}`,
      );
    }
  }

  const plus = calls?.truncated ? "+" : "";
  const callChange = versus && calls ? change(calls.delta) : "";
  const work = [
    calls && `• Calls: ${num(calls.calls)}${plus}${callChange ? ` (${callChange})` : ""}`,
    calls?.calls > 0 && `• Connected: ${num(calls.connected)}${plus} (${calls.rate}%)`,
    meetings &&
      `• Meetings: ${num(meetings.total)}${meetings.total ? ` (${num(meetings.held)} held, ${num(meetings.planned)} planned)` : ""}`,
    followUps &&
      `• Follow-ups left: ${num(followUps.total)}${followUps.late ? ` (${num(followUps.late)} overdue)` : ""}`,
  ].filter(Boolean);
  if (work.length) add("*Work done*", ...work);

  if (team.length) {
    add(
      "*Team*",
      ...team.slice(0, 15).map((p, i) => {
        const left = followUps && !followUps.truncated ? p.dueToday + p.late : 0;
        const bits = [
          calls && (p.calls ? `${plural(p.calls, "call")}, ${num(p.connected)} connected` : "No calls"),
          !leads?.capped && p.leads > 0 && plural(p.leads, "new lead"),
          !leads?.capped && p.converted > 0 && `${num(p.converted)} converted`,
          meetings && p.meetings > 0 && plural(p.meetings, "meeting"),
          left > 0 && `${plural(left, "follow-up")} left`,
        ].filter(Boolean);
        return `${i + 1}. *${p.name}*\n    ${bits.join(" · ")}`;
      }),
      team.length > 15 && `+ ${team.length - 15} more`,
    );
  }

  // `share` is null where the message above already says it.
  const notes = highlights.map((h) => h.share).filter(Boolean);
  if (notes.length) add("*Worth a look*", ...notes.map((n) => `• ${n}`));

  return blocks.join("\n\n");
};
