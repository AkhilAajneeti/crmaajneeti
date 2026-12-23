/**
 * Lead Analysis — grouping. Pure functions, no React, no fetch.
 *
 * The CRM has ~18 statuses. Eighteen slices tell nobody anything, so they are
 * folded into seven stages that answer "where are our leads stuck?". A status
 * nobody listed lands in "Other" and is still counted — never dropped.
 */

export const STAGES = [
  {
    key: "new",
    label: "New",
    hint: "Not worked yet",
    color: "#3B82F6",
    statuses: ["new"],
  },
  {
    key: "trying",
    label: "Trying to reach",
    hint: "Not picked, not connecting, call later",
    color: "#F59E0B",
    statuses: ["call later", "call not connecting", "call not picked"],
  },
  {
    key: "working",
    label: "In progress",
    hint: "In process, follow up, future prospect, webinar",
    color: "#8B5CF6",
    statuses: ["in process", "follow up", "future prospect", "webinar"],
  },
  {
    key: "hot",
    label: "Hot",
    hint: "Interested, proposal shared, qualified",
    color: "#10B981",
    statuses: ["interested", "proposal shared", "qualified"],
  },
  {
    key: "converted",
    label: "Converted",
    hint: "Won",
    color: "#15803D",
    statuses: ["converted"],
  },
  {
    key: "lost",
    label: "Lost",
    hint: "Not interested, dead, low budget",
    color: "#EF4444",
    statuses: ["not interested", "dead", "low budget"],
  },
  {
    key: "junk",
    label: "Junk",
    hint: "Invalid, duplicate, old imports",
    color: "#94A3B8",
    statuses: ["invalid", "duplicate", "z old leads"],
  },
];

export const OTHER_STAGE = {
  key: "other",
  label: "Other",
  hint: "Status outside the list above",
  color: "#CBD5E1",
  statuses: [],
};

const norm = (v) => String(v ?? "").trim().toLowerCase();

/**
 * Stage for a status. Exact match first, then prefix ("low budget | low
 * intent" → lost). Prefix, not substring: "not interested" must never match
 * the hot "interested".
 */
export const stageOf = (status) => {
  const s = norm(status);
  if (!s) return OTHER_STAGE;
  for (const stage of STAGES) {
    if (stage.statuses.includes(s)) return stage;
  }
  for (const stage of STAGES) {
    if (stage.statuses.some((x) => s.startsWith(x))) return stage;
  }
  return OTHER_STAGE;
};

const emptyStages = () =>
  Object.fromEntries([...STAGES, OTHER_STAGE].map((s) => [s.key, 0]));

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

/**
 * Conversion rate that cannot be gamed: junk is bad data, not a lost deal, so
 * it leaves the denominator. Lost leads stay in — they are real outcomes.
 */
const conversionOf = (stages, total) => pct(stages.converted, total - stages.junk);

const sectorsOf = (lead) => {
  const v = lead?.cSector;
  if (Array.isArray(v)) return v.length ? v : [null];
  return [v];
};

/** Group rows by a key, with the stage split and rates for each group. */
const groupBy = (rows, keyOf, labelOf) => {
  const map = new Map();
  for (const lead of rows) {
    const keys = [].concat(keyOf(lead));
    for (const rawKey of keys) {
      const key = rawKey || "__none__";
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: labelOf(lead, rawKey),
          total: 0,
          stages: emptyStages(),
          statusCounts: new Map(),
        });
      }
      const g = map.get(key);
      g.total += 1;
      g.stages[stageOf(lead.status).key] += 1;
      const name = lead.status || "No status";
      g.statusCounts.set(name, (g.statusCounts.get(name) || 0) + 1);
    }
  }
  return [...map.values()]
    .map(({ statusCounts, ...g }) => ({
      ...g,
      // Raw statuses for this group, biggest first: [[name, count], ...]
      statuses: [...statusCounts.entries()].sort((a, b) => b[1] - a[1]),
      hot: g.stages.hot,
      converted: g.stages.converted,
      hotRate: pct(g.stages.hot + g.stages.converted, g.total - g.stages.junk),
      conversion: conversionOf(g.stages, g.total),
      junkRate: pct(g.stages.junk, g.total),
    }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
};

/**
 * Plain-language takeaways, so the panel says what the charts mean instead of
 * leaving everyone to read bars. Groups under `minSize` leads are ignored —
 * "100% conversion" on 2 leads is noise, not a finding.
 */
export const buildInsights = (result, { minSize = 20, exact = null } = {}) => {
  const out = [];
  const { kpis, stages, sources, users } = result;
  // `exact` = server counts { total, lost, junk, new } over EVERY matching
  // lead. When given, the count-based insights use it instead of the sample.
  const total = exact ? exact.total : kpis.total;
  const outOfPlay = exact ? exact.lost + exact.junk : stages.lost + stages.junk;
  const untouched = exact ? exact.new : kpis.untouched;
  if (!total) return out;

  const leak = pct(outOfPlay, total);
  if (leak >= 30) {
    out.push({
      key: "leak",
      icon: "TrendingDown",
      tone: "#EF4444",
      title: `${leak}% lost or junk`,
      text: `${outOfPlay.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} leads are out of play.`,
    });
  }

  const bigSources = sources.filter((s) => s.total >= minSize && s.key !== "__none__");
  const bestSource = [...bigSources].sort(
    (a, b) => b.conversion - a.conversion || b.hotRate - a.hotRate,
  )[0];
  if (bestSource && (bestSource.conversion > 0 || bestSource.hotRate > 0)) {
    out.push({
      key: "bestSource",
      icon: "Trophy",
      tone: "#10B981",
      title: `Best source: ${bestSource.label}`,
      text: `${bestSource.conversion}% conversion, ${bestSource.hotRate}% hot or better.`,
    });
  }

  const junkiest = [...bigSources].sort((a, b) => b.junkRate - a.junkRate)[0];
  if (junkiest && junkiest.junkRate >= 20) {
    out.push({
      key: "junkSource",
      icon: "Trash2",
      tone: "#64748B",
      title: `${junkiest.label} brings junk`,
      text: `${junkiest.junkRate}% of its leads are invalid or duplicate.`,
    });
  }

  const bigUsers = users.filter((u) => u.total >= minSize && u.key !== "__none__");
  const topUser = [...bigUsers].sort(
    (a, b) => b.conversion - a.conversion || b.hot - a.hot,
  )[0];
  if (topUser && (topUser.conversion > 0 || topUser.hot > 0)) {
    out.push({
      key: "topUser",
      icon: "Sparkles",
      tone: "#8B5CF6",
      title: `Top performer: ${topUser.label}`,
      text: `${topUser.hot} hot, ${topUser.conversion}% conversion on ${topUser.total} leads.`,
    });
  }

  if (untouched > 0) {
    out.push({
      key: "untouched",
      icon: "Hourglass",
      tone: "#3B82F6",
      title: `${untouched.toLocaleString("en-IN")} never worked`,
      text: "Still in New — nobody has called these yet.",
    });
  }

  return out.slice(0, 4);
};

/**
 * Everything the panel draws, from one pass over the rows.
 */
export const analyseLeads = (rows = []) => {
  const total = rows.length;
  const stages = emptyStages();
  const statusCounts = new Map();

  for (const lead of rows) {
    const stage = stageOf(lead.status);
    stages[stage.key] += 1;
    const name = lead.status || "No status";
    statusCounts.set(name, (statusCounts.get(name) || 0) + 1);
  }

  const funnel = [...STAGES, OTHER_STAGE]
    .map((s) => ({
      ...s,
      count: stages[s.key],
      share: pct(stages[s.key], total),
      breakdown: [...statusCounts.entries()]
        .filter(([name]) => stageOf(name).key === s.key)
        .sort((a, b) => b[1] - a[1]),
    }))
    .filter((s) => s.key !== "other" || s.count > 0);

  return {
    total,
    stages,
    kpis: {
      total,
      hot: stages.hot,
      hotShare: pct(stages.hot, total),
      converted: stages.converted,
      conversion: conversionOf(stages, total),
      untouched: stages.new,
      junk: stages.junk,
      junkShare: pct(stages.junk, total),
    },
    funnel,
    users: groupBy(
      rows,
      (l) => l.assignedUserId,
      (l, key) => (key ? l.assignedUserName || "Unknown user" : "Unassigned"),
    ),
    sources: groupBy(
      rows,
      (l) => l.source,
      (l, key) => key || "No source",
    ),
    campaigns: groupBy(
      rows,
      (l) => l.campaignId,
      (l, key) => (key ? l.campaignName || "Unnamed campaign" : "No campaign"),
    ),
    sectors: groupBy(rows, sectorsOf, (l, key) => key || "No sector"),
  };
};

/**
 * The exact stored status values that make up a stage, for API `in` filters
 * (which match whole values, not the prefix rule stageOf uses in memory).
 */
export const statusValuesOf = (stageKey, options) =>
  options.map((o) => o.value).filter((v) => stageOf(v).key === stageKey);
