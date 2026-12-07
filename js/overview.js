// Overview: the title beside one real run, the research questions, what the benchmark covers
// (the taxonomy as a disc, disc.js), the kinds of system it compares (explainers.js lineup), the
// leaderboard across tasks, then the ideas behind it as pictures (why information matters, a
// live run, continual agents).
// The formal setup, research questions and related work are on the methods page.
import { overall } from "./board.js";
import { fanChart, trendChart } from "./charts.js";
import { RESULTS } from "./config.js";
import { load } from "./data.js";
import { coverageGroups, taxonomyDisc } from "./disc.js";
import { domainResults } from "./domains.js";
import { continualLoop, lineup, runDay, twoWays } from "./explainers.js";
import { teamSection } from "./team.js";
import { acrossTasks, ratioDays } from "./trend.js";
import {
  bySystem, color, dayLabel, empty, fmt, h, keyLine, KIND_LABEL, kindToggles, leaderboard, OVERALL, parseDay, redraws, sectionHead,
  medal, rank, segmented, setSystems, system, systemCell,
} from "./util.js";

// calendar days from the first live run day of any task to the latest
const daysLive = (tasks) => {
  const first = d3.min(tasks, (t) => t.live_since), last = d3.max(tasks, (t) => t.latest_run);
  return first && last ? Math.round((parseDay(last) - parseDay(first)) / 864e5) + 1 : 0;
};

// Across tasks, the official forecasts of all tasks count as one system.
const EXPERT = { id: "expert", kind: "expert", label: "Official forecast", description: "The official forecast of each task, such as ERCOT's load forecast or the NWS river forecast" };

/** Each scored task's live pairs, with its expert forecast under EXPERT's id, and its
 * continual comparisons. */
async function liveTasks(index) {
  const tasks = await Promise.all(index.tasks.filter((t) => t.leaderboard.length).map((t) => load(`tasks/${t.id}.json`)));
  return tasks.map((t) => {
    const systems = {}, expert = Object.keys(t.pairs.live.systems).find((id) => system(id).kind === "expert");
    for (const [id, rows] of Object.entries(t.pairs.live.systems)) systems[id === expert ? EXPERT.id : id] = rows;
    return { id: t.id, title: t.spec.title, keys: t.pairs.keys, data: { systems }, windows: t.pairs.windows, expert,
      continual: t.continual || [], runDays: t.run_days || [] };
  }).filter((t) => Object.keys(t.data.systems).length);
}

const scrollTo = (id) => (event) => { event.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };

/** One real run beside the title: a task's latest run whose target dates are all published,
 * with the actual values and the forecast of the best system of each kind. The agent's
 * forecast also shows its 10–90% and 30–70% prediction intervals. */
function keyFigure(index) {
  const pick = index.tasks.find((t) => t.id === "ercot_peak_load" && t.leaderboard.length)
    || index.tasks.filter((t) => t.leaderboard.length).sort((a, b) => b.run_days - a.run_days)[0];
  const chart = h("div", { class: "chart" });
  const legend = h("ul", { class: "mast-legend" });
  const caption = h("figcaption", {});
  const note = h("p", { class: "note" });
  const figure = h("figure", { class: "mast-figure" }, caption, chart, legend, note);
  if (!pick) return figure;
  const rank = new Map(pick.leaderboard.filter((r) => r.sql != null).sort((a, b) => a.sql - b.sql).map((r, i) => [r.system, i]));
  load(`tasks/${pick.id}.json`).then(async (t) => {
    // the task's leading system of each kind, and the latest run day with every date published
    // on which all of them forecast (else the latest with any published date)
    const eligible = (id) => !system(id).stopped && !/-continual$|-expert$/.test(id);
    const leaders = ["agent", "tsfm", "expert", "statistical"].map((kind) => [...rank.keys()].find((id) => system(id).kind === kind && eligible(id))).filter(Boolean);
    const complete = t.run_days.filter((d) => d.resolved === d.target_dates);
    const day = complete.find((d) => leaders.every((id) => d.scores.live[id])) || complete[0] || t.run_days.find((d) => d.resolved > 0);
    if (!day) return;
    const detail = await load(`tasks/${pick.id}/${day.run_date}.json`);
    const usable = detail.forecasts.filter((f) => f.mode === "live" && f.on_time && f.values.length >= day.resolved && eligible(f.system));
    const best = (kind) => usable.filter((f) => system(f.system).kind === kind)
      .sort((a, b) => (rank.get(a.system) ?? 99) - (rank.get(b.system) ?? 99))[0];
    const chosen = ["agent", "tsfm", "expert", "statistical"].map(best).filter(Boolean);
    if (!chosen.length) return;
    const agent = chosen.find((f) => system(f.system).kind === "agent");
    caption.replaceChildren(h("strong", {}, t.spec.title), `: forecasts made on ${dayLabel(detail.run_date, "dow")} and the actual values. `,
      h("a", { href: `#/t/${pick.id}/${detail.run_date}` }, "View this run"));
    legend.replaceChildren(
      h("li", {}, h("span", { class: "key-line", style: { background: "var(--ink)" } }), "Actual"),
      ...chosen.map((f) => h("li", {}, keyLine(f.system), system(f.system).label, h("span", { class: "kind" }, KIND_LABEL[system(f.system).kind]))));
    note.textContent = `The best system of each type on this task.${agent ? " Shaded bands: the agent's 30–70% and 10–90% prediction intervals." : ""}`;
    const draw = () => fanChart(chart, { title: t.spec.title, unit: t.spec.unit, runDate: detail.run_date, truth: detail.truth, forecasts: chosen,
      visible: new Set(chosen.map((f) => f.system)), focus: agent?.system, dimOthers: false, lookback: 14, height: 300 });
    redraws.push(draw);
    draw();
  }).catch(() => {});
  return figure;
}

/** The title set like a paper's, what the benchmark does in two sentences, and one real run. */
function hero(index) {
  const { tasks } = index;
  const next = h("span", {});
  const tick = () => {
    const now = Date.now();
    const upcoming = tasks.map((t) => ({ t, at: new Date(t.next_run).getTime() })).filter((x) => x.at > now).sort((a, b) => a.at - b.at)[0];
    if (!upcoming) { next.textContent = ""; return; }
    const minutes = Math.round((upcoming.at - now) / 6e4);
    const wait = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
    next.replaceChildren(`Next run: ${upcoming.t.title}, in `, h("strong", {}, wait), ".");
  };
  tick();
  const clock = setInterval(() => (next.isConnected ? tick() : clearInterval(clock)), 30e3);
  return h("section", { class: "masthead" },
    h("div", { class: "mast-text" },
      h("h1", {}, "Forecasting the Real World", h("br"), "with AI Agents"),
      h("p", { class: "standfirst" },
        `Every day, AI agents forecast ${tasks.length} real-world time series across ${domainCount(index)} domains of the economy and society. Their forecasts are scored against the actual values and compared with forecasting models and official forecasts.`),
      h("p", { class: "mast-status" }, h("span", { class: "live-dot", "aria-hidden": "true" }), `Running for ${daysLive(tasks)} days. `, next)),
    keyFigure(index));
}

// domains with a live task now, retiring ones included (the masthead counts what runs today)
const domainCount = (index) => coverageGroups(index, false).filter((g) => g.items.some((t) => t.live)).length;

/** The research questions, each leading to where the site answers it. */
function asks() {
  const items = [
    ["How accurate are AI agents?", "We compare them with time-series foundation models, statistical models and official forecasts on the same tasks.", "Leaderboard", "#/?at=leaderboard", "leaderboard"],
    ["Where do they do well, and why?", "Results are reported for every domain, with the sources each agent used and the methods it built.", "Tasks by domain", "#/tasks"],
    ["Do they improve with experience?", "Continual agents keep their work between runs and review their own past forecasts.", "Continual agents", "#/?at=continual", "continual"],
    ["What makes a good forecasting agent?", "We compare newer and older models, and general-purpose agents with agents built for forecasting.", "What we compare", "#/?at=forecasters", "forecasters"],
  ];
  return h("nav", { class: "asks", "aria-label": "Research questions" }, items.map(([question, how, label, href, id]) =>
    h("a", { class: "ask", href, onclick: id ? scrollTo(id) : null }, h("strong", {}, question), h("span", {}, how), h("span", { class: "ask-link" }, label))));
}

/** What the benchmark covers: the taxonomy as a disc, one slot per task. */
function coverage(index) {
  const groups = coverageGroups(index);
  const tasks = groups.flatMap((g) => g.items);
  const domains = groups.filter((g) => g.items.length).length;
  return h("section", { class: "section" },
    sectionHead("coverage", "What we forecast",
      `${tasks.length} tasks across ${domains} domains of the economy and society. Every series is published by an authoritative source, and its forecast matters for real decisions.`,
      h("a", { class: "button", href: "#/tasks" }, "Browse all tasks")),
    taxonomyDisc(index));
}

/** Every kind of system, by how much information it chooses for itself. */
function forecasters(index) {
  return h("section", { class: "section" },
    sectionHead("forecasters", "What we compare",
      "Every forecaster receives the same question at the same time and submits its forecast before the outcome is known."),
    lineup(index));
}

/** Shared Overall, By domain and By task controls; each task has equal weight. */
export function leaderboardPanel(index, loaded, params = new URLSearchParams(), scoped = false) {
  const body = h("div", {}, h("div", { class: "card" }, h("p", { class: "note" }, "Loading tasks…")));
  const state = { view: "overall", sort: "skill_score", more: false, selection: null };
  loaded.then((tasks) => {
    setSystems([...index.systems, EXPERT]);
    // Overall requires two tasks; a domain may have only one scored task.
    const seen = d3.rollup(tasks.flatMap((t) => Object.keys(t.data.systems)), (v) => v.length, (id) => id);
    const ids = [...seen].filter(([, n]) => n >= (scoped ? 1 : 2)).map(([id]) => id).sort(bySystem);
    // by default the agents still run and the seasonal naive forecast, on every task they share,
    // and each other system still run that forecast all of those tasks
    const defaults = ids.filter((id) => !system(id).stopped && (system(id).kind === "agent" || id === "seasonal-naive"));
    const reach = overall(tasks, defaults).used.length;
    for (const id of ids) {
      if (!defaults.includes(id) && !system(id).stopped && id !== EXPERT.id && overall(tasks, [...defaults, id]).used.length === reach) defaults.push(id);
    }
    const requested = params.has("systems") ? params.get("systems").split(",").filter((id) => ids.includes(id)) : null;
    state.selection = requested ?? [...defaults];
    const set = (selection) => {
      state.selection = selection;
      if (scoped) {
        const query = new URLSearchParams(location.hash.split("?")[1] || "");
        query.set("systems", selection.join(","));
        history.replaceState(null, "", `${location.hash.split("?")[0]}?${query}`);
      }
      draw();
    };
    const draw = () => {
      const res = overall(tasks, state.selection);
      const ticked = state.selection;
      const stuck = ticked.length > 1 && !res.used.length ? ticked.map((id) => ({ id, kept: overall(tasks, ticked.filter((x) => x !== id)).used.length }))
        .sort((a, b) => b.kept - a.kept || bySystem(a.id, b.id))
        .map(({ id, kept }) => ({ id, on: true, note: kept ? `Deselect it to compare the others on ${kept} tasks.` : "" })) : [];
      const others = ids.filter((id) => !ticked.includes(id)).map((id) => {
        const r = overall(tasks, [...ticked, id]);
        return { id, on: false, note: stuck.length ? "" : `Adding it reduces the comparison to ${r.used.length} of ${res.used.length} tasks.` };
      });
      const changed = ticked.length !== defaults.length || ticked.some((id) => !defaults.includes(id));
      const note = res.rows.length
        ? `Based on ${fmt.int(res.pairs)} forecasts that all selected systems made, across ${res.used.length} tasks. Each task has equal weight. `
        : stuck.length ? `The ${ticked.length} selected systems have no task in common. Deselect one of them. ` : null;
      const table = state.view === "domains" ? byDomain(index, tasks, res, ticked)
        : state.view === "tasks" ? byTask(tasks, res, ticked, scoped ? null : index)
        : h("div", {},
          leaderboard(res.rows, "", state.sort, { metrics: OVERALL, onSort: (key) => { state.sort = key; draw(); }, stuck, others: state.more ? others : [],
            onTick: (id) => set(ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id]) }),
          others.length ? h("button", { type: "button", class: "link-button more-systems", onclick: () => { state.more = !state.more; draw(); } },
            state.more ? "Hide other systems" : `Show ${others.length} more system${others.length > 1 ? "s" : ""} (they cover fewer tasks)`) : null);
      body.replaceChildren(h("div", { class: "card" },
        h("div", { class: "board-bar" },
          segmented((scoped ? [["overall", "Overall"], ["tasks", "By task"]] : [["overall", "Overall"], ["domains", "By domain"], ["tasks", "By task"]]), state.view, (v) => { state.view = v; draw(); }, "Leaderboard view"),
          kindToggles(ids, ticked, set)),
        h("p", { class: "note board-note" }, note,
          changed ? h("button", { type: "button", class: "link-button", onclick: () => set([...defaults]) }, "Reset selection") : null),
        table));
    };
    draw();
  }).catch((error) => body.replaceChildren(h("div", { class: "card" }, empty(`Tasks could not be loaded: ${error.message}`))));
  return h("section", { class: "section" },
    sectionHead("leaderboard", "Leaderboard",
      "Systems are ranked by skill score: the percentage by which a system's error is lower than that of the seasonal naive baseline, which repeats the most recent value for the same day of the week. Higher is better, and 0% matches the baseline."),
    body);
}

// Task and domain summaries share the same table and selection/link behavior.
export function comparisonTable(entries, selection, label, href) {
  if (!entries.length) return empty(`No ${label.toLowerCase()} has forecasts from all selected systems.`);
  const agents = selection.filter((id) => system(id).kind === "agent").sort(bySystem);
  const pct = (v) => (v == null ? "—" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`);
  const value = (row) => row?.skill_score;
  return h("div", { class: "table-wrap" }, h("table", { class: "board by-task" },
    h("thead", {}, h("tr", {}, h("th", {}, label),
      agents.map((id) => h("th", { class: "num sys-head" }, systemCell(id))), h("th", {}, "Best other system"))),
    h("tbody", {}, entries.map((entry) => {
      const ranked = rank(entry.rows, "skill_score", OVERALL).filter((r) => r.skill_score != null);
      const best = ranked[0]?.skill_score;
      const other = ranked.find((r) => system(r.system).kind !== "agent");
      // a medal before a score in the row's top three; a plain place number beside a score
      // reads as part of it ("4 87.2%"), so lower places show the score alone
      const cell = (row) => {
        const badge = row?.skill_score != null ? medal(ranked.indexOf(row) + 1) : null;
        return badge ? [badge, " ", pct(value(row))] : pct(value(row));
      };
      return h("tr", { class: entry.group ? "group-row" : null },
        h("td", {}, h("a", { href: entry.href ?? href(entry) }, entry.title), h("span", { class: "cell-sub" }, entry.note)),
        agents.map((id) => {
          const row = entry.rows.find((r) => r.system === id);
          return h("td", { class: `num${row?.skill_score != null && row.skill_score === best ? " best" : ""}` }, cell(row));
        }),
        h("td", { class: "nowrap" }, other ? [h(other.skill_score === best ? "strong" : "span", {}, cell(other)), " ",
          systemCell(other.system)] : "—"));
    }))),
  h("p", { class: "note", style: { marginTop: "8px" } }, `Skill score by ${label.toLowerCase()}.${entries.some((e) => e.group) ? " Each domain row combines its tasks with equal weight, as Overall does." : ""} The best score in each row is in bold, and medals mark the row's top three of all selected systems. Opening a ${label.toLowerCase()} keeps the same systems selected.`));
}

/** One row per task; with `index`, the tasks are grouped by domain under a row that combines them. */
export function byTask(tasks, res, ticked, index = null) {
  const taskEntry = (u) => ({ ...u, title: tasks.find((t) => t.id === u.id).title, note: `${u.n} forecasts`, rows: u.rows });
  const link = (entry) => {
    const t = tasks.find((x) => x.id === entry.id);
    const picked = ticked.map((id) => id === EXPERT.id ? t.expert : id).filter(Boolean);
    return `#/t/${t.id}?systems=${picked.map(encodeURIComponent).join(",")}`;
  };
  if (!index) return comparisonTable(res.used.map(taskEntry), ticked, "Task", link);
  const shared = new Set(res.used.map((t) => t.id));
  const domains = domainResults(index, tasks.filter((t) => shared.has(t.id)), ticked);
  const entries = domains.flatMap((d) => [
    { ...d, group: true, href: `#/d/${d.id}?systems=${ticked.map(encodeURIComponent).join(",")}` },
    ...d.used.map((u) => taskEntry(res.used.find((r) => r.id === u.id) ?? u)).sort((a, b) => a.title.localeCompare(b.title)),
  ]);
  return comparisonTable(entries, ticked, "Task", link);
}

export function byDomain(index, tasks, res, ticked) {
  const shared = new Set(res.used.map((t) => t.id));
  const entries = domainResults(index, tasks.filter((t) => shared.has(t.id)), ticked);
  return comparisonTable(entries, ticked, "Domain", (entry) =>
    `#/d/${entry.id}?systems=${ticked.map(encodeURIComponent).join(",")}`);
}

/** The same aggregate scorer and controls as Overall, restricted to one domain. */
export async function domainPage(app, index, id, params) {
  const domain = coverageGroups(index, false).find((d) => d.id === id);
  if (!domain) { app.replaceChildren(empty("Unknown domain.")); return; }
  const ids = new Set(domain.items.filter((t) => t.live).map((t) => t.id));
  const scopedIndex = { ...index, tasks: index.tasks.filter((t) => ids.has(t.id)) };
  const loaded = liveTasks(scopedIndex);
  app.replaceChildren(
    h("header", { class: "page-head" }, h("span", { class: "eyebrow" }, "Domain"), h("h1", {}, domain.name),
      h("p", { class: "lead" }, "Results aggregated across the domain’s tasks, with equal weight per task. Comparisons use only forecasts shared by the selected systems."),
      h("a", { href: "#/?at=leaderboard" }, "Back to the leaderboard")),
    leaderboardPanel(scopedIndex, loaded, params, true));
  await loaded;
}

function why() {
  return h("section", { class: "section" },
    sectionHead("why", "Why information matters",
      "A forecast can be wrong for two reasons: the model made poor use of its information, or the information was not sufficient. Benchmarks that give every system the same information test only the first. An agent decides what to look up, so it can improve on both."),
    twoWays(),
    h("p", { class: "note section-foot" }, "An illustration with made-up numbers. ", h("a", { href: "#/methods?at=idea" }, "See the formal decomposition.")));
}

function live() {
  return h("section", { class: "section" },
    sectionHead("live", "How a run works",
      "Every task runs on a fixed schedule. Agents submit their forecasts before the outcome is known, so no information about the outcome can leak into a forecast."),
    h("div", { class: "card" }, runDay()),
    h("p", { class: "note section-foot" }, h("a", { href: "#/methods?at=definition" }, "How run times are set"), ". ",
      h("a", { href: "#/methods?at=replay" }, "How runs are archived and replayed"), "."));
}

/** Per continual agent still run: over the tasks where it and its comparison agent share forecasts, the
 * geometric mean of the ratio of their SQL, and on how many tasks it was lower. */
function continualResults(tasks) {
  const out = new Map();
  for (const t of tasks) {
    for (const c of t.continual) {
      const rows = new Map(c.rows.map((r) => [r.system, r]));
      const a = rows.get(c.continual)?.sql, b = rows.get(c.fresh)?.sql;
      if (!(a > 0 && b > 0) || system(c.continual).stopped) continue;
      if (!out.has(c.continual)) out.set(c.continual, { id: c.continual, twin: c.fresh, logs: [], wins: 0 });
      const o = out.get(c.continual);
      o.logs.push(Math.log(a / b));
      o.wins += a < b;
    }
  }
  return [...out.values()].map((o) => ({ ...o, tasks: o.logs.length, change: Math.exp(d3.mean(o.logs)) - 1 }));
}

/** Each continual agent against its twin over time, across tasks: the ratio of their SQL on
 * the run days both completed, over the last 7 days, each task counting once. Renders into
 * `mount`. */
function continualTrend(mount, tasks) {
  const body = h("div", {});
  const change = (v) => (Math.abs(v - 1) < 0.005 ? "same" : `${v < 1 ? "−" : "+"}${Math.abs(100 * (v - 1)).toFixed(0)}%`);
  const bases = [...new Set(tasks.flatMap((t) => t.continual.map((c) => c.fresh)))].filter((id) => !system(id).stopped).sort(bySystem);
  let paint = () => {};
  redraws.push(() => paint());
  const draw = () => {
    const series = bases.map((id) => (
      { label: system(id).label, color: color(id), raw: acrossTasks(tasks.map((t) => ratioDays(t.runDays, `${id}-continual`, id))), smooth: [] }
    )).filter((s) => s.raw.length >= 2);
    const chart = h("div", { class: "chart" });
    body.replaceChildren(
      h("div", { class: "card-head" },
        h("div", {}, h("div", { class: "card-title" }, "Over time"),
          h("p", { class: "secondary small" }, "The error of each continual agent relative to the same agent starting fresh, in the same runs. A falling line means that the agent is benefiting from experience."))),
      ...(series.length ? [h("div", { class: "trend-legend" }, series.map((s) => h("span", {}, h("span", { class: "key-line", style: { background: s.color } }), s.label))), chart]
        : [empty("Not enough completed runs yet.")]),
      h("p", { class: "note" }, "Each point is a 7-day average: the geometric mean across tasks of the SQL ratio, with equal weight for each task and at least 3 tasks. Only runs whose target dates have all been published are included, so the lines end about a week before today. Results are preliminary."));
    paint = series.length ? () => trendChart(chart, { series, log: true, format: change, height: 250,
      reference: { value: 1, above: "worse than the fresh agent", below: "better than the fresh agent" },
      label: "Continual agents compared with fresh agents over time, across tasks" }) : () => {};
    paint();
  };
  mount.replaceChildren(h("div", { class: "card" }, body));
  draw();
}

function continualSection(index, loaded) {
  const results = h("div", { class: "card cont-results" }, h("p", { class: "note" }, "Loading…"));
  const trend = h("div", {});
  loaded.then((tasks) => {
    continualTrend(trend, tasks);
    const all = continualResults(tasks).filter((r) => r.tasks >= 3);
    const agents = [...new Set(all.map((r) => r.id.replace(/-continual$/, "")))].sort(bySystem);
    if (!agents.length) { results.replaceChildren(empty("No results for continual agents yet.")); return; }
    const change = (c) => (Math.abs(c) < 0.005 ? h("span", { class: "delta" }, "no change")
      : h("span", { class: `delta ${c < 0 ? "good" : "bad"}` }, `${c < 0 ? "−" : "+"}${Math.abs(c * 100).toFixed(0)}% error`));
    const line = (label, r) => h("div", { class: "cont-line" }, h("span", { class: "secondary" }, label), r
      ? [change(r.change),
        h("span", { class: "note" }, `lower error on ${r.wins} of ${r.tasks} tasks`)]
      : h("span", { class: "muted" }, "not enough runs yet"));
    results.replaceChildren(
      h("div", { class: "card-title" }, "Results so far"),
      h("div", { class: "cont-agents" }, agents.map((id) => h("div", { class: "cont-agent" },
        systemCell(id, { link: true }),
        line("Continual vs. fresh", all.find((r) => r.id === `${id}-continual`))))),
      h("p", { class: "note" }, "Change in SQL relative to the comparison agent, on the forecasts that both made (geometric mean across tasks). Results are preliminary."));
  }).catch(() => results.replaceChildren(empty("Results for continual agents could not be loaded.")));
  return h("section", { class: "section" },
    sectionHead("continual", "Do agents improve with experience?",
      "In every run, an agent gathers information, builds a model and submits a forecast. A continual agent also keeps its workspace and conversation from the previous run, compares its earlier forecasts with the actual values, and is asked to improve. It decides for itself what to change."),
    h("div", { class: "cont-wrap" }, continualLoop(index), results),
    trend,
    h("p", { class: "note section-foot" }, h("a", { href: "#/methods?at=continual" }, "How continual agents work"), "."));
}

export function overview(app, index) {
  const loaded = liveTasks(index);
  app.replaceChildren(
    hero(index),
    asks(),
    coverage(index),
    forecasters(index),
    leaderboardPanel(index, loaded),
    why(),
    live(),
    continualSection(index, loaded),
    h("section", { class: "section closing" },
      h("div", { class: "card" },
        h("h3", {}, "Open data"),
        h("p", { class: "secondary" }, "Every forecast, actual value and agent trajectory is public. Each task is a self-contained Orbit task with its own data-collection script."),
        h("div", { class: "cta" },
          h("a", { class: "button primary", href: "#/methods" }, "Read the methods"),
          h("a", { class: "button", href: `https://huggingface.co/datasets/${RESULTS}`, target: "_blank", rel: "noopener" }, "Results dataset ↗")))),
    teamSection());
}
