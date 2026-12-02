// One task: what is forecast, how systems score, the forecast history, inputs, case studies, files.
// Every task renders from the same template; nothing here knows a particular target.
import { GITHUB } from "./config.js";
import { anchorStrip, fanChartWithLegend, historyChart, horizonChart, trendChart, versusChartWithLegend } from "./charts.js";
import { fileUrl, load } from "./data.js";
import { atHorizon, score, shared } from "./board.js";
import { completeDays, halves, ratioDays, restarts, trailing, windowFor } from "./trend.js";
import {
  bySystem, color, dayLabel, empty, fmt, h, KIND_GROUP, KINDS, kindToggles, leaderboard, md, METRICS,
  more, redraws, sectionHead, segmented, sourceLink, system, systemCell, timeIn,
} from "./util.js";

const MODES = [["live", "Live"], ["mock", "Offline replay"]];
const RUN_DAYS_SHOWN = 10;

export function areaName(index, key) {
  const [domainId, leafId] = (key || "").split("/");
  const domain = index.taxonomy.domains.find((d) => d.id === domainId);
  const leaf = domain?.leaves.find((l) => l.id === leafId);
  return { domain, leaf };
}

function head(index, t) {
  const s = t.spec;
  const { domain, leaf } = areaName(index, s.taxonomy);
  const tz = s.schedule.timezone;
  const cadence = s.schedule.every_days === 1 ? "daily" : s.schedule.every_days === 7 ? "weekly" : `every ${s.schedule.every_days} days`;
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })
    .formatToParts(new Date(t.status.next_run)).find((p) => p.type === "timeZoneName")?.value;
  const fact = (label, value) => h("span", {}, h("b", {}, label), value);
  const sections = [["target", "Target"], ["results", "Results"], ["run-days", "Forecast history"], ["inputs", "Inputs"],
    ...(t.case_studies.length ? [["cases", "Case studies"]] : []), ["files", "Task files"]];
  return h("header", { class: "page-head" },
    h("div", { class: "crumbs" }, h("a", { href: "#/tasks" }, "Tasks"), "›",
      domain ? h("a", { href: `#/tasks?area=${domain.id}` }, domain.name) : null, leaf ? "›" : null,
      leaf ? h("a", { href: `#/tasks?area=${s.taxonomy}` }, leaf.name) : null),
    h("h1", {}, s.title),
    h("p", { class: "lead" }, s.question),
    h("div", { class: "facts" },
      fact("Region", s.region), fact("Unit", s.unit),
      fact("Horizon", `${d3.min(s.horizons)}–${d3.max(s.horizons)} days ahead`),
      fact("Forecast", `${s.quantiles.length} quantiles per date`),
      fact("Deadline", `${s.schedule.cutoff} ${zone}, ${cadence}`),
      fact("Running since", `${dayLabel(t.status.live_since, "day")} (${t.status.run_days} ${t.status.run_days === 1 ? "run" : "runs"})`),
      fact("Next run", timeIn(t.status.next_run, tz, true))),
    h("nav", { class: "anchors", "aria-label": "Sections" }, sections.map(([id, text]) =>
      h("a", { href: `#${id}`, onclick: (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); } }, text))));
}

function targetSection(t) {
  const s = t.spec;
  const chart = h("div", { class: "chart" });
  redraws.push(() => historyChart(chart, { truth: t.truth, runDays: t.run_days.map((d) => d.run_date), unit: s.unit, title: s.title }));
  return h("section", { class: "section" },
    sectionHead("target", "Target"),
    h("div", { class: "card split" },
      h("div", { class: "target-text" },
        h("p", { class: "def-main" }, s.summary),
        h("dl", { class: "def" },
          h("dt", {}, "Definition"), h("dd", {}, s.y.definition),
          h("dt", {}, "Scored against"), h("dd", {}, s.y.settlement),
          h("dt", {}, "Source"), h("dd", {}, sourceLink(s.y.source)))),
      h("div", {}, chart, h("p", { class: "note" }, `First published values. The ticks along the axis mark the run dates.`))));
}

const ahead = (x) => (x == null ? "" : x === 1 ? " 1 day ahead" : ` ${x} days ahead`);
const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/** The leaderboard's controls: which horizon it scores, and which kinds of system it compares
 * (a row's box adds or removes one system). */
function boardBar(t, state, ids, selection, set, rerender) {
  const scored = new Set(t.pairs.keys.map((k) => k[2]));
  const horizons = t.spec.horizons.length > 1 ? h("div", { class: "bar-group" },
    h("span", { class: "facet-label" }, "Horizon"),
    h("div", { class: "segmented wrap", role: "group", "aria-label": "Forecast horizon in days" },
      [null, ...t.spec.horizons].map((x) => h("button", { type: "button", "aria-pressed": String(x === state.horizon),
        disabled: x != null && !scored.has(x), title: x == null ? "All horizons, with equal weight" : scored.has(x) ? `Only forecasts made ${x} day${x > 1 ? "s" : ""} ahead` : "No scored forecasts yet",
        onclick: () => { state.horizon = x; rerender(); } }, x == null ? "All" : `${x} d`)))) : null;
  return h("div", { class: "board-bar" }, horizons, kindToggles(ids, selection, set));
}

function resultsSection(t, state, rerender) {
  const data = t.pairs[state.mode];
  const selection = state.selection[state.mode] ??= [...data.default];
  const set = (ids) => { state.selection[state.mode] = ids; rerender(); };
  const ids = Object.keys(data.systems).sort(bySystem);
  const board = score(t.pairs.keys, data, t.pairs.windows, selection, state.horizon);
  const overall = state.horizon == null ? board : score(t.pairs.keys, data, t.pairs.windows, selection);
  const chart = h("div", { class: "chart" });
  const order = [...new Set(overall.byHorizon.map((r) => r.system))].sort(bySystem);
  const pick = (x) => { state.horizon = x; rerender(); };
  const several = t.spec.horizons.length > 1;
  if (overall.byHorizon.length && several) {
    redraws.push(() => horizonChart(chart, { rows: overall.byHorizon, naive: overall.naiveByHorizon, order, selected: state.horizon, onPick: pick }));
  }
  // ticked systems that share no forecast (say, an agent stopped before another started): what
  // unticking each would leave; then the systems not compared, and what ticking one would leave
  const systems = atHorizon(t.pairs.keys, data.systems, state.horizon);
  const ticked = selection.filter((id) => systems[id]);
  const disjoint = ticked.length > 1 && !board.n;
  const stuck = disjoint ? ticked.map((id) => ({ id, kept: shared(systems, ticked.filter((x) => x !== id)).size }))
    .sort((a, b) => b.kept - a.kept || bySystem(a.id, b.id))
    .map(({ id, kept }) => ({ id, on: true, note: kept ? `Deselect it to compare the others on ${kept} forecasts.` : "" })) : [];
  const compared = new Set([...board.rows.map((r) => r.system), ...stuck.map((o) => o.id)]);
  const others = ids.filter((id) => !compared.has(id)).map((id) => {
    if (!systems[id]) return { id, on: selection.includes(id), note: "No scored forecasts at this horizon." };
    const kept = shared(systems, [...ticked, id]).size;
    return { id, on: false, note: disjoint ? "" : !board.n ? `Adding it gives ${kept} forecasts to compare.` : kept === board.n
      ? `Adding it keeps all ${board.n} forecasts.` : `Adding it reduces the comparison to ${kept} of ${board.n} forecasts.` };
  });
  const changed = !sameSet(selection, data.default);
  const tick = (id) => set(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
  const population = board.rows.length
    ? [`All rows use the same ${board.n} forecasts${ahead(state.horizon)}: those made by all ${board.rows.length} selected systems for target dates whose actual values have been published. `,
      state.horizon == null && board.horizons.length > 1 ? `The ${board.horizons.length} horizons have equal weight. ` : ""]
    : disjoint ? [`The ${ticked.length} selected systems never forecast the same target date in the same run, so they cannot be compared. Deselect one of them. `] : [];
  return h("section", { class: "section" },
    sectionHead("results", "Results",
      state.mode === "live"
        ? "Live forecasts, scored once the actual values are published."
        : "Agents repeating each run offline, using only the sources saved by the live agents. The foundation models and the official forecast are the same as in the live run.",
      segmented(MODES, state.mode, (mode) => { state.mode = mode; rerender(); }, "Mode")),
    h("div", { class: "card" },
      ids.length ? [
        boardBar(t, state, ids, selection, set, rerender),
        h("p", { class: "board-lede" }, h("strong", {}, "Skill score"),
          `: the percentage by which a system's error is lower than that of the seasonal naive baseline, which repeats the most recent value${t.spec.schedule.every_days === 7 ? "" : " for the same day of the week"}. Higher is better, and 0% matches the baseline.`),
        leaderboard(board.rows, t.spec.unit, state.sort, { onSort: (key) => { state.sort = key; rerender(); }, onTick: tick, stuck, others,
          units: { open: state.units, toggle: () => { state.units = !state.units; rerender(); } } }),
        h("p", { class: "note board-note" }, ...population,
          h("a", { href: "#/methods?at=scoring" }, "How scoring works"),
          changed ? [" ", h("button", { type: "button", class: "link-button", onclick: () => set([...data.default]) }, "Reset selection")] : null),
      ] : empty("No forecasts have been scored yet."),
      overall.byHorizon.length && several ? h("div", { class: "horizon-card" },
        h("div", { class: "card-title" }, "SQL by forecast horizon ", h("span", { class: "note" }, "(lower is better)")),
        chart,
        h("p", { class: "note" }, "Each point shows the SQL at one horizon, for the forecasts used in the table. A system's overall SQL is the mean of its points, shown on the right. The dashed line is the seasonal naive baseline. Click a horizon to rank the systems at that horizon only.")) : null),
    state.mode === "live" ? trendCard(t, state, rerender) : null,
    state.mode === "live" ? continualCard(t.continual, "Continual vs. fresh agents",
      "A continual agent continues from the sandbox and conversation of its previous run, sees its earlier forecasts and is asked to improve. It is compared with the same agent starting fresh, on the same forecasts.",
      ["Fresh", "Continual"], "No forecasts from continual agents have been scored yet.") : null,
    state.mode === "live" ? continualCard(t.continual_tsfm, "Continual + TSFMs vs. continual agents",
      "A second continual agent is also asked, in every run, to run the benchmark's time-series foundation models with covariates it finds itself and to adjust their forecasts. It is compared with the continual agent on the same forecasts.",
      ["Continual", "Continual + TSFMs"], "No forecasts from continual + TSFMs agents have been scored yet.") : null);
}

const change = (ratio) => (Math.abs(ratio - 1) < 0.005 ? "same" : `${ratio < 1 ? "−" : "+"}${Math.abs(100 * (ratio - 1)).toFixed(0)}%`);

/** Do continual agents improve over time? One panel per agent still run: its fresh, continual
 * and continual + TSFMs variants on the runs whose target dates are all published, each run's
 * SQL as a thin line and the average of the most recent runs as a thick line; or the two
 * continual variants relative to the fresh agent. Dotted rules mark the runs in which the
 * continual agent was restarted. */
function trendCard(t, state, rerender) {
  const bases = [...new Set([...(t.continual || []), ...(t.continual_tsfm || [])].map((c) => c.continual.replace(/-continual(-tsfm)?$/, "")))]
    .filter((id) => !system(id).stopped).sort(bySystem);
  const relative = state.trend === "relative";
  const drawn = bases.map((id) => {
    const arms = [[id, "Fresh", "var(--muted)", null], [`${id}-continual`, "Continual", color(id), null], [`${id}-continual-tsfm`, "Continual + TSFMs", color(id), "5 4"]];
    const own = arms.map(([arm, label, stroke, dash]) => ({ arm, label, color: stroke, dash, raw: completeDays(t.run_days, arm) }));
    if (own[1].raw.length < 3 && own[2].raw.length < 3) return null;
    const versus = own.slice(1).map((s) => ({ ...s, raw: ratioDays(t.run_days, s.arm, id) }));
    const series = (relative ? versus : own).filter((s) => s.raw.length)
      .map((s) => ({ ...s, smooth: trailing(s.raw, windowFor(s.raw.length), relative) }));
    return series.length ? { id, own, versus, series } : null;
  }).filter(Boolean);
  // every panel shares one date axis
  const dates = d3.extent(drawn.flatMap((p) => p.series.flatMap((s) => s.raw.map((q) => q.date))));
  const panels = drawn.map(({ id, own, versus, series }) => {
    const half = halves(versus[0].raw);
    const chart = h("div", { class: "chart" });
    redraws.push(() => trendChart(chart, { series, dates, log: relative, format: relative ? change : fmt.ratio,
      tickFormat: relative ? null : d3.format(".3~g"),
      reference: relative ? { value: 1, above: "Worse than the fresh agent", below: "Better than the fresh agent" } : null,
      marks: restarts(t.run_days, `${id}-continual`, own[1].raw.map((p) => p.date)),
      label: `${system(id).label}: ${relative ? "SQL relative to the fresh agent" : "SQL"} by run` }));
    return h("div", { class: "trend-panel" },
      h("div", { class: "trend-head" }, systemCell(id, { link: true })),
      chart,
      h("p", { class: "trend-read" }, half
        ? ["Continual vs. fresh: ", h("strong", {}, change(half.first)), " in the first half of these runs and ",
          h("strong", {}, change(half.second)), " in the second half. ",
          Math.abs(half.second - half.first) < 0.02 ? "No clear change." : half.second < half.first ? "The continual agent improved relative to the fresh agent." : "The continual agent got worse relative to the fresh agent."]
        : "Not enough completed runs to compare the two halves."));
  });
  if (!panels.length) return null;
  const key = (cls, text) => h("span", {}, h("span", { class: `trend-key ${cls}` }), text);
  return h("div", { class: "card" },
    h("div", { class: "card-head" },
      h("div", {}, h("div", { class: "card-title" }, "Do continual agents improve over time?"),
        h("p", { class: "secondary small" }, relative
          ? "The SQL of each continual agent relative to the same agent starting fresh, in the same run. Values below the dashed line mean that the continual agent was more accurate."
          : "SQL for each run (lower is better). If a continual agent is learning, its line should fall below the fresh agent's line and stay there.")),
      segmented([["sql", "SQL"], ["relative", "Relative to fresh"]], relative ? "relative" : "sql", (v) => { state.trend = v; rerender(); }, "Trend view")),
    h("div", { class: "trend-legend" }, relative ? null : key("fresh", "Fresh"), key("solid", "Continual"), key("dashed", "Continual + TSFMs"),
      key("mark", "Continual agent restarted"), h("span", { class: "note" }, "Thin lines: individual runs. Thick lines: average of the most recent runs (up to 7).")),
    h("div", { class: "trend-grid" }, panels),
    h("p", { class: "note" }, "Only runs whose target dates have all been published are included, so the lines end before the most recent runs. Results are preliminary."));
}

/** A continual arm against its twin, on the live forecasts both made: continual agents against
 * the fresh agent of the same harness and model, continual + TSFMs agents against the continual
 * agent. `p.fresh` is the twin, `p.continual` the arm's agent. */
function continualCard(arm, title, text, [twinHead, armHead], none) {
  if (!arm?.length) return null;
  const pairs = arm.filter((p) => p.rows.length === 2 && p.rows.every((r) => r.sql != null));
  const score = (rows, id) => rows.find((r) => r.system === id);
  return h("div", { class: "card" },
    h("div", { class: "card-title" }, title),
    h("p", { class: "secondary small", style: { marginBottom: "10px" } }, text),
    pairs.length
      ? h("div", { class: "table-wrap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Agent"), h("th", { class: "num" }, `${twinHead} SQL`), h("th", { class: "num" }, `${armHead} SQL`),
          h("th", { class: "num" }, "Change in SQL"), h("th", { class: "num" }, "Forecasts"))),
        h("tbody", {}, pairs.map((p) => {
          const twin = score(p.rows, p.fresh), cont = score(p.rows, p.continual);
          const change = cont.sql / twin.sql - 1;
          return h("tr", {}, h("td", {}, systemCell(p.continual.replace(/-continual(-tsfm)?$/, ""))),
            h("td", { class: "num" }, fmt.ratio(twin.sql)), h("td", { class: "num" }, fmt.ratio(cont.sql)),
            h("td", { class: `num ${Math.abs(change) < 0.005 ? "" : change < 0 ? "good" : "bad"}`, title: `${armHead} SQL divided by ${twinHead} SQL, minus 1. A negative value means that ${armHead} was more accurate.` },
              Math.abs(change) < 0.005 ? "0%" : `${change > 0 ? "+" : "−"}${Math.abs(100 * change).toFixed(0)}%`),
            h("td", { class: "num" }, String(twin.n)));
        }))))
      : h("p", { class: "note" }, none));
}

/** The forecasts a mode shows: live, or the replaying agents next to the live non-agents. */
export function inMode(forecasts, mode) {
  return forecasts.filter((f) => (mode === "live" ? f.mode === "live" : f.mode === "mock" || system(f.system).kind !== "agent"))
    .sort((a, b) => bySystem(a.system, b.system));
}

function runDaysSection(t, state) {
  const shown = state.allDays ? t.run_days : t.run_days.slice(0, RUN_DAYS_SHOWN);
  // Columns: every non-reference system the mode shows (replaying agents plus the live others).
  const columns = [...new Set(t.run_days.flatMap((d) => [...d.submitted[state.mode], ...d.submitted.live.filter((id) => system(id).kind !== "agent")]))]
    .filter((id) => system(id).kind !== "reference" && (state.mode === "live" || system(id).kind !== "agent" || t.run_days.some((d) => d.submitted.mock.includes(id))))
    .sort(bySystem);
  // A forecast's values stay hidden until their dates are published, so the chart shows the
  // newest run day whose dates are all published, else the newest with any.
  const shownDay = t.run_days.find((d) => d.resolved === d.target_dates) || t.run_days.find((d) => d.resolved > 0);
  const chart = h("div", { class: "chart" });
  const legend = h("div", { class: "legend", role: "group", "aria-label": "Systems" });
  if (shownDay) {
    load(`tasks/${t.id}/${shownDay.run_date}.json`).then((day) => {
      const draw = fanChartWithLegend(chart, legend, { title: t.spec.title, unit: t.spec.unit, runDate: day.run_date,
        truth: day.truth, forecasts: inMode(day.forecasts, state.mode), lookback: 21, height: 320 }, state.pick);
      redraws.push(draw);
      draw();
    });
  }
  // one row per system, grouped by kind, and one column per run day, newest first
  const days = shown.map((d) => {
    const scores = { ...d.scores.live, ...(state.mode === "mock" ? d.scores.mock : {}) };
    if (state.mode === "mock") for (const id of Object.keys(d.scores.live)) if (system(id).kind === "agent" && !(id in d.scores.mock)) delete scores[id];
    const best = d3.min(columns, (id) => scores[id]?.sql);
    return { ...d, scores, best, partial: d.resolved > 0 && d.resolved < d.target_dates,
      href: `#/t/${t.id}/${d.run_date}${state.mode === "mock" ? "?mode=mock" : ""}` };
  });
  const groups = KINDS.map((kind) => [kind, columns.filter((id) => system(id).kind === kind)]).filter(([, members]) => members.length);
  const cell = (id, d) => {
    const v = d.scores[id]?.sql;
    const submitted = (system(id).kind === "agent" ? d.submitted[state.mode] : d.submitted.live).includes(id);
    const cls = ["num", v != null && v === d.best ? "best" : null, d.partial ? "partial" : null].filter(Boolean).join(" ");
    return h("td", { class: cls }, v != null ? fmt.ratio(v) : h("span", { class: "muted" }, submitted ? "pending" : "—"));
  };
  const table = h("div", { class: "table-wrap" }, h("table", { class: "days" },
    h("thead", {}, h("tr", {}, h("th", {}, "System"), days.map((d) => h("th", { class: `num${d.partial ? " partial" : ""}` },
      h("a", { href: d.href, title: `View the run of ${dayLabel(d.run_date, "long")}` }, dayLabel(d.run_date, "day")),
      h("span", { class: "cell-sub", title: "Target dates with a published actual value, out of all target dates in this run" },
        d.resolved === d.target_dates ? "complete" : `${d.resolved} of ${d.target_dates}`))))),
    h("tbody", {}, groups.map(([kind, members]) => [
      h("tr", { class: "group" }, h("td", { colspan: days.length + 1 }, KIND_GROUP[kind])),
      members.map((id) => h("tr", {}, h("td", { class: "sys" }, systemCell(id)), days.map((d) => cell(id, d)))),
    ]),
    h("tr", { class: "group" }, h("td", { colspan: days.length + 1 }, "Saved sources ", h("span", { class: "group-note" }, "(number of files)"))),
    h("tr", {}, h("td", { class: "muted" }, "All agents"), days.map((d) => {
      const files = d3.sum(Object.values(d.materials), (m) => m.files);
      return h("td", { class: "num muted" }, files ? String(files) : "—");
    })))));
  const complete = shownDay && shownDay.resolved === shownDay.target_dates;
  // every forecast made a fixed number of days ahead, against what happened
  const scored = [...new Set(t.pairs.keys.map((k) => k[2]))].sort((a, b) => a - b);
  const ahead = scored.includes(state.versus) ? state.versus : scored.includes(state.horizon) ? state.horizon : scored[0];
  const versus = h("div", { class: "chart" });
  const versusLegend = h("div", { class: "legend", role: "group", "aria-label": "Systems" });
  if (scored.length) {
    load(`tasks/${t.id}/history.json`).then((history) => {
      const live = history.live || {};
      const pool = state.mode === "live" ? live
        : { ...Object.fromEntries(Object.entries(live).filter(([id]) => system(id).kind !== "agent")), ...(history.mock || {}) };
      const series = Object.entries(pool).filter(([, by]) => by[ahead]?.length).map(([id, by]) => ({ system: id, points: by[ahead] }))
        .sort((a, b) => bySystem(a.system, b.system));
      const data = t.pairs[state.mode];
      const lead = score(t.pairs.keys, data, t.pairs.windows, data.default).rows
        .filter((r) => system(r.system).kind === "agent" && r.sql != null).sort((a, b) => a.sql - b.sql)[0]?.system;
      const draw = versusChartWithLegend(versus, versusLegend, { title: t.spec.title, unit: t.spec.unit, truth: t.truth, series, lead,
        horizon: ahead, step: t.spec.schedule.every_days }, state.versusPick);
      redraws.push(draw);
      draw();
    }).catch(() => versus.replaceChildren(empty("Forecast history could not be loaded.")));
  }
  return h("section", { class: "section" },
    sectionHead("run-days", "Forecast history",
      `Past ${state.mode === "live" ? "live" : "offline replay"} forecasts compared with the actual values. A forecast is shown only after the actual value for its target date has been published, so that it cannot be copied.`),
    scored.length ? h("div", { class: "card" },
      h("div", { class: "card-head" },
        h("div", { class: "card-title" }, "Forecasts and actual values ",
          h("span", { class: "note" }, `(forecasts made ${ahead} day${ahead === 1 ? "" : "s"} ahead)`)),
        scored.length > 1 ? h("div", { class: "bar-group" }, h("span", { class: "facet-label" }, "Horizon"),
          h("div", { class: "segmented wrap", role: "group", "aria-label": "Forecast horizon in days" },
            scored.map((x) => h("button", { type: "button", "aria-pressed": String(x === ahead), onclick: () => { state.versus = x; state.rerender(); } }, `${x} d`)))) : null),
      versusLegend, versus,
      h("p", { class: "note" }, `Black line: actual values. Each colored line connects one system's forecasts, all made ${ahead} day${ahead === 1 ? "" : "s"} before the target date; a gap marks a missing run. The shaded band is the highlighted agent's 10–90% prediction interval. Click a system to highlight it, click again to show all, and double-click to hide it.`)) : null,
    shownDay ? h("div", { class: "card" },
      h("div", { class: "card-title" }, `A single run: forecasts made on ${dayLabel(shownDay.run_date, "long")} `,
        h("span", { class: "note" }, complete ? "(the latest run with all actual values published)" : `(${shownDay.resolved} of ${shownDay.target_dates} actual values published so far)`)),
      legend, chart,
      h("p", { class: "note" }, "Black line: actual values. Colored lines: each system's median forecast. Shaded bands: the highlighted agent's 10–90% and 30–70% prediction intervals. Click a system to highlight it, click again to show all, and double-click to hide it."))
      : h("div", { class: "card" }, empty("No actual values have been published yet.")),
    h("div", { class: "card" },
      h("div", { class: "card-title" }, "SQL by run ", h("span", { class: "note" }, "(lower is better)")),
      h("p", { class: "note", style: { margin: "-4px 0 8px" } }, "Each value covers the target dates published so far. The best value in each run is in bold. Shaded columns are runs with target dates that are still to be published."),
      t.run_days.length ? table : empty("No runs yet."),
      t.run_days.length > RUN_DAYS_SHOWN
        ? h("div", { style: { marginTop: "10px" } }, h("button", { type: "button", class: "link-button", onclick: () => { state.allDays = !state.allDays; state.rerender(); } },
          state.allDays ? "Show fewer runs" : `Show all ${t.run_days.length} runs`))
        : null));
}

function inputsSection(t) {
  const s = t.spec;
  const b = s.baseline;
  const x = s.x;
  const latest = t.status.latest_run;
  const notes = t.latest_x?.covariate_notes || {};
  const noteRows = Object.entries(notes).map(([key, value]) =>
    [h("dt", {}, key), h("dd", {}, typeof value === "string" ? value : Object.entries(value).map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`).join(" · "))]);
  const files = ["series.csv", "task.json", "MANIFEST.json"];
  return h("section", { class: "section" },
    sectionHead("inputs", "Inputs", "The inputs given to the comparison systems. Agents receive none of them: they get only the task instruction, the run date and open internet access."),
    h("div", { class: "grid-2" },
      b ? h("div", { class: "card" },
        h("div", { class: "eyebrow" }, b.reference ? "Reference forecast" : "Official forecast"),
        h("h3", { style: { fontSize: "16px", margin: "6px 0 8px" } }, b.name),
        h("p", { class: "secondary small" }, b.method),
        h("dl", { class: "def", style: { marginTop: "12px" } },
          h("dt", {}, "Format"), h("dd", {}, b.kind === "point" ? "Point forecast (scored by its absolute error)" : "Quantile forecast"),
          h("dt", {}, "Visible to agents"), h("dd", {}, b.visible_to_agents ? "Yes. It is published while the agents are running." : "No. It is published after the deadline."),
          h("dt", {}, "Source"), h("dd", {}, sourceLink(b.source))))
        : h("div", { class: "card" },
          h("div", { class: "eyebrow" }, "Official forecast"),
          h("p", { class: "secondary small", style: { margin: "6px 0 0" } }, "No official or expert forecast is published for this series, so systems are compared with each other and with the seasonal naive baseline.")),
      h("div", { class: "card" },
        h("div", { class: "eyebrow" }, "Covariates given to the foundation models"),
        h("p", { class: "secondary small", style: { margin: "6px 0 10px" } },
          md(`Selected by the task author and recorded before each run as the curated input $X_d$. The history starts on ${dayLabel(x.history_start, "long")}.`)),
        h("div", { class: "covariates" }, x.groups.map((g) => h("div", { class: "covariate" },
          h("h4", {}, g.name),
          g.what ? h("p", { class: "what" }, g.what) : null,
          g.why ? h("p", { class: "why" }, g.why) : null,
          h("p", { class: "src" }, g.url ? h("a", { href: g.url, target: "_blank", rel: "noopener" }, g.source) : g.source)))),
        more("Columns, notes and downloads",
          h("dl", { class: "def" },
            h("dt", {}, "Columns"), h("dd", {}, h("div", { class: "chips" }, x.groups.flatMap((g) => g.columns.map((c) => h("code", {}, c))))),
            ...noteRows.flat(),
            h("dt", {}, md("Also in $X_d$")), h("dd", {}, x.raw.join("; "))),
          latest ? h("div", { class: "downloads", style: { marginTop: "10px" } },
            h("span", { class: "note" }, md(`$X_d$ for the run of ${dayLabel(latest, "day")}:`)),
            files.map((name) => h("a", { href: fileUrl(`runs/${t.id}/${latest}/x/${name}`), target: "_blank", rel: "noopener" }, `${name} ↓`))) : null))));
}

const STEP_KIND = { model: "Model", reference: "Reference", combine: "Combine", uncertainty: "Uncertainty" };

function caseBody(t, cs, day) {
  const value = (f, date) => f.values.find((v) => v.target_date === date);
  const actualOf = (date) => day.truth.find((d) => d.date === date)?.value;
  const actual = actualOf(cs.focus_date);
  const components = Object.fromEntries(cs.agents.map((a) => [a.system, a.components]));
  const live = day.forecasts.filter((f) => f.mode === "live").sort((a, b) => bySystem(a.system, b.system));
  const replay = day.forecasts.filter((f) => f.mode === "mock").sort((a, b) => bySystem(a.system, b.system));
  const strip = h("div", { class: "chart" });
  const rows = live.map((f) => {
    const v = value(f, cs.focus_date);
    return { system: f.system, point: v.point, q10: v.quantiles?.["0.1"], q90: v.quantiles?.["0.9"], components: components[f.system] };
  });
  if (actual != null) redraws.push(() => anchorStrip(strip, { rows, actual, unit: t.spec.unit }));
  const resolved = [...new Set(live.flatMap((f) => f.values.filter((v) => v.crps != null).map((v) => v.target_date)))].sort();
  const best = Object.fromEntries(resolved.map((d) => [d, d3.min([...live, ...replay], (f) => value(f, d)?.crps)]));
  const scoreRow = (f, suffix) => h("tr", {},
    h("td", {}, systemCell(f.system), suffix ? h("span", { class: "cell-sub" }, suffix) : null),
    resolved.map((d) => {
      const c = value(f, d)?.crps;
      return h("td", { class: `num${c != null && c === best[d] ? " best" : ""}` }, fmt.value(c));
    }));
  return h("div", { class: "case-body" },
    h("div", { class: "chips" }, cs.context.map((c) => h("span", { class: "chip", title: c.note }, `${c.label}: ${c.value}`))),
    actual != null ? h("div", {}, h("div", { class: "card-title" }, `Forecasts for ${dayLabel(cs.focus_date, "dow")} and the actual value`), strip) : null,
    h("div", { class: "case-agents" }, cs.agents.map((a) => h("div", { class: "card" },
      h("h3", { class: "card-title" }, systemCell(a.system)),
      h("div", { class: "chips", style: { marginBottom: "8px" } }, [
        `${a.effort.minutes} min`, `${a.effort.commands} shell commands`, `${a.effort.searches} web searches`,
        a.effort.images ? `${a.effort.images} charts viewed` : null,
      ].filter(Boolean).map((text) => h("span", { class: "chip" }, text))),
      h("p", { style: { fontWeight: 600, marginBottom: "10px" } }, a.headline),
      h("ol", { class: "case-steps" }, a.steps.map((step) => h("li", {},
        h("strong", {}, `${STEP_KIND[step.kind] || step.kind}: ${step.title}. `), h("span", { class: "secondary" }, step.text),
        step.formula ? h("div", { class: "formula" }, step.formula) : null,
        step.facts ? h("div", { class: "chips", style: { marginTop: "4px" } }, step.facts.map((fact) => h("span", { class: "chip" }, fact))) : null)))))),
    resolved.length ? h("div", {}, h("div", { class: "card-title" }, `CRPS (${t.spec.unit}) by target date`),
      h("div", { class: "table-wrap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "System"), resolved.map((d) => h("th", { class: "num" }, dayLabel(d, "dow"))))),
        h("tbody", {},
          h("tr", { class: "group" }, h("td", { colspan: resolved.length + 1 }, "Live")), live.map((f) => scoreRow(f)),
          replay.length ? [h("tr", { class: "group" }, h("td", { colspan: resolved.length + 1 }, "Offline replay of the same run")), replay.map((f) => scoreRow(f, "replay"))] : null,
          h("tr", {}, h("td", { class: "muted" }, "Actual"), resolved.map((d) => h("td", { class: "num muted" }, fmt.value(actualOf(d))))))))) : null,
    h("div", {}, h("div", { class: "card-title" }, "Takeaways"), h("ul", { class: "secondary" }, cs.takeaways.map((text) => h("li", {}, text)))));
}

function casesSection(t) {
  if (!t.case_studies.length) return null;
  return h("section", { class: "section" },
    sectionHead("cases", "Case studies", "Detailed accounts of single runs: what the agents found, how they built their forecasts, and how accurate they were."),
    h("div", { class: "cases" }, [...t.case_studies].reverse().map((cs) => {
      const body = h("div");
      const details = h("details", { class: "card case" },
        h("summary", {}, h("span", { class: "eyebrow" }, `Run of ${dayLabel(cs.run_date, "long")}`), h("h3", {}, cs.title),
          h("p", { class: "secondary small" }, cs.summary), h("span", { class: "open" }, "Read the case study ▸")),
        body);
      details.addEventListener("toggle", async () => {
        if (!details.open || body.childElementCount) return;
        const day = await load(`tasks/${t.id}/${cs.run_date}.json`);
        body.replaceChildren(caseBody(t, cs, day));
        redraws.forEach((draw) => draw());
      }, { once: false });
      return details;
    })));
}

function filesSection(t) {
  const link = (href, text, note) => h("div", {}, h("a", { href, target: "_blank", rel: "noopener" }, `${text} ↗`), h("span", { class: "note" }, note));
  return h("section", { class: "section" },
    sectionHead("files", "Task files"),
    h("div", { class: "card files" },
      GITHUB ? link(t.links.live_task, "Live task", ": the Orbit task that agents run, with its data-collection script") : null,
      GITHUB ? link(t.links.mock_tasks, "Replay tasks", ": one offline task for each run") : null,
      link(t.links.results, "Run records", ": forecasts, actual values and all agent trajectories")));
}

export async function taskPage(app, index, id, params) {
  const t = await load(`tasks/${id}.json`);
  const state = { mode: params.get("mode") === "mock" ? "mock" : "live", allDays: false, selection: {}, pick: {}, versusPick: {}, units: false, trend: "sql" };
  // a shared link keeps its ticked systems and ranking
  const picked = (params.get("systems") || "").split(",").filter((id) => t.pairs[state.mode].systems[id]);
  if (picked.length) state.selection[state.mode] = picked;
  state.sort = METRICS.some((m) => m.key === params.get("rank")) ? params.get("rank") : "skill_score";
  const ahead = Number(params.get("h"));
  state.horizon = params.has("h") && t.spec.horizons.includes(ahead) ? ahead : null;
  const results = h("div");
  const runDays = h("div");
  state.rerender = () => {
    redraws.length = 0;
    results.replaceChildren(resultsSection(t, state, state.rerender));
    runDays.replaceChildren(runDaysSection(t, state));
    staticDraws.forEach((d) => redraws.push(d));
    redraws.forEach((draw) => draw());
    const query = [];
    if (state.mode === "mock") query.push("mode=mock");
    const selection = state.selection[state.mode];
    if (selection && !sameSet(selection, t.pairs[state.mode].default)) query.push(`systems=${selection.map(encodeURIComponent).join(",")}`);
    if (state.horizon != null) query.push(`h=${state.horizon}`);
    if (state.sort !== "skill_score") query.push(`rank=${state.sort}`);
    history.replaceState(null, "", `#/t/${id}${query.length ? `?${query.join("&")}` : ""}`);
  };
  const target = targetSection(t);
  const staticDraws = [...redraws];
  results.replaceChildren(resultsSection(t, state, state.rerender));
  runDays.replaceChildren(runDaysSection(t, state));
  // a task without case studies has no such section; replaceChildren would print its null
  app.replaceChildren(...[head(index, t), target, results, runDays, inputsSection(t), casesSection(t), filesSection(t)].filter(Boolean));
}
