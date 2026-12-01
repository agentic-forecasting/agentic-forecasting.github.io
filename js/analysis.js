// The Analysis page: what the trajectories of the agent sessions show. Its text is analysis.html
// and its layout analysis.css, both loaded when the page first opens. Its numbers are
// js/analysis-data.js, which scripts/analysis/site_data.py writes from the website's JSON with
// the leaderboards' scoring (af.metrics.task_scores).
import { ANALYSIS as A } from "./analysis-data.js";
import { trendChart } from "./charts.js";
import { color, dayLabel, h, hideTooltip, redraws, segmented, showTooltip, system } from "./util.js";

const S = A.systems;
const PATH = "#/analysis";
const pct = (v) => (v == null ? "—" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(0)}%`);
// one system's error relative to another's, as on the task pages
const change = (ratio) => (ratio == null ? "—" : Math.abs(ratio - 1) < 0.005 ? "same" : `${ratio < 1 ? "−" : "+"}${Math.abs(100 * (ratio - 1)).toFixed(0)}%`);
const geo = (values) => (values.length ? Math.exp(values.reduce((sum, v) => sum + Math.log(v), 0) / values.length) : null);
const AGENT = { codex: S.codex, claude: S.claude };
const SETTING = { continual: "Continual", "continual-tsfm": "Continual + TSFMs" };

/** Adds a stylesheet to the document once; resolves when it has loaded (or failed). */
function stylesheet(id, href) {
  const existing = document.getElementById(id);
  if (existing) return existing.ready;
  const link = h("link", { id, rel: "stylesheet", href });
  link.ready = new Promise((resolve) => { link.onload = resolve; link.onerror = resolve; });
  document.head.append(link);
  return link.ready;
}

let text;  // analysis.html, fetched once
export async function analysisPage(app, index, params) {
  text ??= fetch("analysis.html", { cache: "no-cache" }).then((response) => {
    if (!response.ok) throw new Error(`analysis.html: HTTP ${response.status}`);
    return response.text();
  });
  const [html] = await Promise.all([text, stylesheet("an-css", "analysis.css")]);
  const page = document.createRange().createContextualFragment(html).querySelector(".an");
  app.replaceChildren(page);

  page.querySelector("#an-asof").textContent =
    `Scores as of ${new Date(A.generated_at).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}. Trajectories read: runs of October 16 to November 30, 2026.`;
  // a task this deployment does not have is named without a link
  const known = new Set(index.tasks.map((t) => t.id));
  for (const a of page.querySelectorAll('a[href^="#/t/"]')) if (!known.has(a.getAttribute("href").slice(4))) a.replaceWith(...a.childNodes);

  pickers(page);
  timelines(page);
  const charts = { overview, covariates, horizon, "versus-official": versusOfficial, chain, "continual-table": continualTable, arms, change: changeChart };
  for (const el of page.querySelectorAll("[data-chart]")) charts[el.dataset.chart]?.(el, page);
  outline(page);
  // a section opened from a link may be inside an expander
  reveal(document.getElementById(params.get("at")));
}

/* Navigation: an outline of the page on the left, which follows the reader. Links inside the
 * page keep the route and only move the view (main.js routes on a change of path). */
function reveal(target) {
  for (let d = target?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
}
function go(id) {
  const target = document.getElementById(id);
  if (!target) return;
  reveal(target);
  target.scrollIntoView({ block: "start" });
  history.replaceState(null, "", `${PATH}?at=${id}`);
}
function outline(page) {
  const nav = page.querySelector("#an-outline");
  const items = [];
  const link = (id, label, sub, num) => {
    const a = h("a", { href: `${PATH}?at=${id}`, "data-at": id, class: sub ? "sub" : null }, sub ? null : h("i", {}, num || ""), label);
    items.push({ id, a, sub });
    return a;
  };
  nav.replaceChildren(h("div", { class: "an-k an-outline-title" }, "On this page"),
    ...[...page.querySelectorAll("section[data-title]")].flatMap((section) => {
      const head = section.querySelector(":scope > header[id]");
      const subs = [...section.querySelectorAll("h3[data-nav]")].filter((h3) => !h3.closest("details"));
      return [link(head.id, section.dataset.title, false, section.dataset.num),
        h("div", { class: "an-subs" }, subs.map((h3) => link(h3.id, h3.dataset.nav, true)))];
    }));
  page.addEventListener("click", (event) => {
    const a = event.target.closest("a[data-at]");
    if (!a || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    go(a.dataset.at);
  });
  const mark = () => {
    if (!nav.isConnected) { window.removeEventListener("scroll", onScroll); return; }
    const line = 110;
    const passed = items.filter((item) => document.getElementById(item.id).getBoundingClientRect().top <= line);
    const section = passed.filter((item) => !item.sub).at(-1) || items[0];
    const sub = passed.at(-1)?.sub ? passed.at(-1) : null;
    for (const item of items) item.a.setAttribute("aria-current", item === section || item === sub ? "true" : "false");
    for (const group of nav.querySelectorAll(".an-subs")) group.hidden = group.previousElementSibling !== section.a;
  };
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; mark(); });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  mark();
}

/* A list beside a panel: [data-picker] holds [data-tab="title"] panels, and gets a numbered list
 * of their titles; selecting one shows its panel. Arrow keys, Home and End move the selection. */
function pickers(page) {
  for (const box of page.querySelectorAll("[data-picker]")) {
    const panels = [...box.querySelectorAll(":scope > [data-tab]")];
    const base = `an-pick-${[...page.querySelectorAll("[data-picker]")].indexOf(box)}`;
    const buttons = panels.map((panel, i) => {
      panel.setAttribute("role", "tabpanel");
      panel.id = `${base}-panel-${i}`;
      panel.setAttribute("aria-labelledby", `${base}-tab-${i}`);
      return h("button", { type: "button", role: "tab", id: `${base}-tab-${i}`, "aria-controls": panel.id,
        onclick: () => select(i), onkeydown: (event) => keys(event, i) }, h("span", {}, String(i + 1)), panel.dataset.tab);
    });
    const select = (k) => panels.forEach((panel, i) => {
      panel.hidden = i !== k;
      buttons[i].setAttribute("aria-selected", String(i === k));
      buttons[i].tabIndex = i === k ? 0 : -1;
    });
    const keys = (event, i) => {
      const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: panels.length - 1 }[event.key];
      if (to == null) return;
      event.preventDefault();
      const k = (to + panels.length) % panels.length;
      select(k);
      buttons[k].focus();
    };
    box.prepend(h("div", { class: "an-picker-list", role: "tablist", "aria-label": box.dataset.picker, "aria-orientation": "vertical" }, buttons));
    select(0);
  }
}
function timelines(page) {
  const mount = page.querySelector("#an-timeline-switch");
  const lists = [...page.querySelectorAll("[data-timeline]")];
  if (!mount || !lists.length) return;
  const show = (label) => {
    for (const list of lists) list.hidden = list.dataset.timeline !== label;
    mount.replaceChildren(switcher(lists.map((l) => [l.dataset.timeline, l.dataset.timeline]), label, show, "Example"));
  };
  show(lists[0].dataset.timeline);
}
const switcher = (options, current, onChange, label) => {
  const el = segmented(options, current, onChange, label);
  el.classList.add("wrap");
  return el;
};

/* Dot rows: one row per task on a shared axis, one mark per system. Marks are HTML, so the
 * task names wrap and link like text. `series` are { id, label, color, shape }, a row's
 * `marks` are { id, v } in drawing order (the last one on top), `lanes` stacks marks. */
const key = (s) => h("span", { class: `an-mark an-key ${s.shape || ""}`, style: { "--c": s.color } });
function dotRows(el, o) {
  const [lo, hi] = o.domain;
  const pos = o.log ? (v) => 100 * Math.log(v / lo) / Math.log(hi / lo) : (v) => 100 * (v - lo) / (hi - lo);
  const at = (v) => `${Math.max(0, Math.min(100, pos(v)))}%`;
  const series = new Map(o.series.map((s) => [s.id, s]));
  const lines = () => [
    o.ticks.map((t) => h("span", { class: "an-tick", style: { left: at(t) } })),
    o.reference != null ? h("span", { class: "an-tick an-ref", style: { left: at(o.reference) } }) : null];
  const axis = h("div", { class: "an-row an-axis", "aria-hidden": "true" }, h("span", {}),
    h("div", { class: "an-track" }, o.ticks.map((t) => h("span", { class: "an-tick-label", style: { left: at(t) } }, o.format(t)))));
  const row = (r) => {
    const marks = r.marks.filter((m) => m.v != null && series.has(m.id));
    const lanes = o.lanes || 1;
    const top = (m) => `${100 * ((m.lane || 0) + 1) / (lanes + 1)}%`;
    const spans = d3.groups(marks, (m) => m.lane || 0).filter(([, list]) => list.length > 1).map(([, list]) => {
      const [a, b] = d3.extent(list, (m) => Math.max(0, Math.min(100, pos(m.v))));
      return h("span", { class: "an-span", style: { left: `${a}%`, width: `${b - a}%`, top: top(list[0]) } });
    });
    const tip = () => h("div", {}, h("div", { class: "tt-title" }, r.label),
      marks.map((m) => h("div", { class: "tt-row" }, key(series.get(m.id)), h("strong", {}, o.format(m.v)), h("span", {}, m.label || series.get(m.id).label))),
      r.note ? h("div", { class: "tt-band an-tt-note" }, r.note) : null);
    const label = r.href ? h("a", { class: "an-row-label", href: r.href }, r.label) : h("span", { class: "an-row-label" }, r.label);
    return h("div", { class: "an-row", role: "listitem",
      "aria-label": `${r.label}: ${marks.map((m) => `${m.label || series.get(m.id).label} ${o.format(m.v)}`).join(", ")}`,
      onpointermove: (event) => showTooltip(event, tip()), onpointerleave: hideTooltip },
      label,
      h("div", { class: "an-track", style: { height: `${lanes > 1 ? 16 * lanes + 10 : 28}px` } }, lines(), spans,
        marks.map((m) => {
          const off = pos(m.v) < 0 || pos(m.v) > 100;  // beyond the axis: drawn at its edge, with the value
          return [h("span", { class: `an-mark ${series.get(m.id).shape || ""}`, style: { left: at(m.v), top: top(m), "--c": series.get(m.id).color } }),
            off ? h("span", { class: "an-off", style: { left: at(m.v), top: top(m) } }, o.format(m.v)) : null];
        })));
  };
  el.replaceChildren(h("div", { class: "an-rows", role: "list" }, axis,
    o.groups.flatMap((g) => [g.label ? h("div", { class: "an-group an-k" }, g.label) : null, ...g.rows.map(row)])));
}
const fixedLegend = (series) => h("div", { class: "legend" }, series.map((s) => h("span", { class: "legend-fixed" }, key(s), s.label)));
const taskHref = (task) => `#/t/${task}`;

/* Results at a glance: skill score on each task, by what exists online beyond the history. */
function overview(el) {
  const series = [
    { id: "codex", label: system(S.codex).label, color: color(S.codex) },
    { id: "openclaw", label: system(S.openclaw).label, color: color(S.openclaw), extra: true },
    { id: "claude", label: system(S.claude).label, color: color(S.claude), extra: true },
    { id: "official", label: "Official forecast", color: "var(--series-7)", shape: "diamond" },
    { id: "tsfm", label: system(S.tsfm).label, color: color(S.tsfm) },
    { id: "history", label: "Best history-only model", color: "var(--ink-2)", shape: "tick" },
  ];
  // drawn in this order, so Codex is over the other dots and the thin tick stays visible
  const z = ["tsfm", "official", "claude", "openclaw", "codex", "history"];
  const on = new Set(series.filter((s) => !s.extra).map((s) => s.id));
  const legend = h("div", { class: "legend" });
  const body = h("div", {});
  const draw = () => {
    const shown = z.map((id) => series.find((s) => s.id === id)).filter((s) => on.has(s.id));
    legend.replaceChildren(...series.map((s) => h("button", { type: "button", "aria-pressed": String(on.has(s.id)),
      title: on.has(s.id) ? "Hide" : "Show", onclick: () => { on.has(s.id) ? on.delete(s.id) : on.add(s.id); draw(); } }, key(s), s.label)));
    const low = d3.min(A.overview.flatMap((r) => shown.map((s) => r[s.id]).filter((v) => v != null))) ?? 0;
    const lo = Math.min(0, 20 * Math.floor(low / 20));
    const groups = d3.groups(A.overview, (r) => r.group).map(([label, rows]) => ({ label,
      rows: rows.map((r) => ({ label: r.title, href: taskHref(r.task),
        marks: shown.map((s) => ({ id: s.id, v: r[s.id],
          label: s.id === "history" ? `Best history-only model (${system(r.history_model).label})` : s.id === "official" ? system(r.official_id).label : null })),
        note: `${r.n} forecasts scored for every system${on.has("claude") || on.has("openclaw") ? ", except the other agents" : ""}` })) }));
    dotRows(body, { groups, series: shown, domain: [lo, 100], ticks: d3.range(lo, 101, 20), format: pct });
  };
  el.replaceChildren(legend, body, h("div", { class: "an-axis-title" }, "Skill score (higher is better; 0% is the seasonal naive baseline)"));
  draw();
}

/* What the previous official forecast adds to a foundation model. */
function covariates(el) {
  const series = [
    { id: "tsfm", label: system(S.tsfm).label, color: color(S.tsfm) },
    { id: "tsfm_official", label: system(S.tsfm_official).label, color: color(S.tsfm_official) },
    { id: "codex", label: system(S.codex).label, color: color(S.codex) },
  ];
  const body = h("div", {});
  el.replaceChildren(fixedLegend(series), body, h("div", { class: "an-axis-title" }, "Skill score"));
  dotRows(body, { series, domain: [0, 100], ticks: d3.range(0, 101, 20), format: pct,
    groups: [{ rows: A.covariates.map((r) => ({ label: r.title, href: taskHref(r.task), marks: series.map((s) => ({ id: s.id, v: r[s.id] })) })) }] });
}

/* Codex against the official forecast: the whole forecast (SQL) and the median alone (MAE). */
function versusOfficial(el) {
  const c = color(S.codex);
  const series = [
    { id: "sql_ratio", label: "Full forecast, with its prediction interval (SQL)", color: c, shape: "hollow" },
    { id: "mae_ratio", label: "Median forecast only (MAE)", color: c },
  ];
  const body = h("div", {});
  el.replaceChildren(fixedLegend(series), body,
    h("div", { class: "an-axis-title" }, "Error of Codex relative to the official forecast, on the same forecasts (left of the dashed line: Codex is more accurate)"));
  dotRows(body, { series, log: true, domain: [0.45, 1.6], ticks: [0.5, 0.67, 0.8, 1, 1.25, 1.5], reference: 1, format: change,
    groups: [{ rows: A.versus_official.map((r) => ({ label: r.title, href: taskHref(r.task), marks: series.map((s) => ({ id: s.id, v: r[s.id] })),
      note: `${system(r.official).label}, ${r.n} forecasts` })) }] });
}

/* Skill score at each horizon on one task: where the single official line falls behind. */
function horizon(el) {
  const order = [S.codex, S.official, S.tsfm].filter((id) => A.horizon.systems[id]);
  const name = (id) => (id === S.official ? `Official forecast (${system(id).label})` : system(id).label);
  const chart = h("div", { class: "chart" });
  el.replaceChildren(h("div", { class: "trend-legend" }, order.map((id) => h("span", {}, h("span", { class: "key-line", style: { background: color(id) } }), name(id)))), chart);
  redraws.push(() => {
    const width = Math.max(340, chart.clientWidth || 600), height = 280;
    const m = { top: 16, right: 20, bottom: 40, left: 48 };
    const hs = A.horizon.horizons;
    const x = d3.scalePoint().domain(hs).range([m.left, width - m.right]).padding(0.4);
    const y = d3.scaleLinear().domain([0, 100]).range([height - m.bottom, m.top]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img").attr("aria-label", `${A.horizon.title}: skill score by horizon`);
    chart.replaceChildren(svg.node());
    for (const tick of y.ticks(5)) {
      svg.append("line").attr("class", "grid-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(tick)).attr("y2", y(tick));
      svg.append("text").attr("x", m.left - 10).attr("y", y(tick)).attr("dy", "0.32em").attr("text-anchor", "end").text(pct(tick));
    }
    for (const hz of hs) svg.append("text").attr("x", x(hz)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text(hz);
    svg.append("text").attr("x", (m.left + width - m.right) / 2).attr("y", height - 4).attr("text-anchor", "middle").text("Horizon (days)");
    const value = (id, hz) => A.horizon.systems[id][hz];
    for (const id of [...order].reverse()) {
      const points = hs.filter((hz) => value(id, hz) != null);
      svg.append("path").attr("d", d3.line().x((hz) => x(hz)).y((hz) => y(Math.max(0, value(id, hz))))(points))
        .attr("fill", "none").attr("stroke", color(id)).attr("stroke-width", 2).attr("stroke-linejoin", "round");
      for (const hz of points) svg.append("circle").attr("cx", x(hz)).attr("cy", y(Math.max(0, value(id, hz)))).attr("r", 4)
        .attr("fill", color(id)).attr("stroke", "var(--surface-1)").attr("stroke-width", 2);
    }
    const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top).attr("y2", height - m.bottom).style("display", "none");
    svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom).attr("fill", "transparent")
      .on("pointermove", (event) => {
        const [px] = d3.pointer(event);
        const hz = d3.least(hs, (d) => Math.abs(x(d) - px));
        cross.style("display", null).attr("x1", x(hz)).attr("x2", x(hz));
        showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, `Horizon of ${hz} day${hz > 1 ? "s" : ""}`),
          order.map((id) => h("div", { class: "tt-row" }, h("span", { class: "key-line", style: { background: color(id) } }), h("strong", {}, pct(value(id, hz))), h("span", {}, name(id))))));
      })
      .on("pointerleave", () => { cross.style("display", "none"); hideTooltip(); });
  });
}

/* One continual agent against the same agent started fresh, run by run, on one task. */
function chain(el, page) {
  const tasks = Object.entries(A.continual.tasks).sort((a, b) => a[1].title.localeCompare(b[1].title));
  const state = { task: A.continual.tasks.ercot_peak_load ? "ercot_peak_load" : tasks[0][0], agent: "codex", setting: "continual" };
  const controls = page.querySelector("#an-chain-switch");
  const chart = h("div", { class: "chart" });
  const read = h("p", { class: "trend-read" });
  let paint = () => {};
  redraws.push(() => paint());
  const draw = () => {
    const points = A.continual.tasks[state.task][`${state.agent}:${state.setting}`] || [];
    const id = AGENT[state.agent];
    controls.replaceChildren(
      h("select", { class: "an-select", "aria-label": "Task", onchange: (event) => { state.task = event.target.value; draw(); } },
        tasks.map(([task, t]) => h("option", { value: task, selected: task === state.task }, t.title))),
      segmented(Object.entries(AGENT).map(([name, agent]) => [name, system(agent).label]), state.agent, (v) => { state.agent = v; draw(); }, "Agent"),
      segmented(Object.entries(SETTING), state.setting, (v) => { state.setting = v; draw(); }, "Setting"));
    const later = points.filter((p) => p.continued);
    const wins = later.filter((p) => p.ratio < 1).length;
    read.replaceChildren(...(later.length
      ? [`${system(id).label}, ${SETTING[state.setting].toLowerCase()}: more accurate than the fresh agent in `, h("strong", {}, `${wins} of ${later.length}`),
        " runs that continued from an earlier run. SQL relative to the fresh agent in those runs: ", h("strong", {}, change(geo(later.map((p) => p.ratio)))), "."]
      : ["No completed runs to compare yet."]));
    paint = points.length ? () => trendChart(chart, {
      series: [{ label: `${system(id).label}, ${SETTING[state.setting].toLowerCase()}`, color: color(id), raw: points.map((p) => ({ date: p.date, v: p.ratio })), smooth: [] }],
      log: true, format: change, height: 250, marks: points.slice(1).filter((p) => !p.continued).map((p) => p.date),
      reference: { value: 1, above: "Worse than the fresh agent", below: "Better than the fresh agent" },
      label: `${A.continual.tasks[state.task].title}: SQL of the ${SETTING[state.setting].toLowerCase()} agent relative to the fresh agent, by run` })
      : () => chart.replaceChildren();
    paint();
  };
  el.replaceChildren(chart, read);
  draw();
}

/* The numbers behind the continual results: every agent and setting, then task by task. */
function continualTable(el) {
  const cell = (ratio) => h("td", { class: `num ${ratio == null || Math.abs(ratio - 1) < 0.005 ? "" : ratio < 1 ? "good" : "bad"}` }, change(ratio));
  const wins = (part) => h("td", { class: "num" }, part.runs ? `${part.wins} of ${part.runs}` : "—");
  const summary = Object.entries(A.continual.summary).map(([name, s]) => {
    const [agent, setting] = name.split(":");
    return h("tr", {}, h("td", { class: "sys" }, system(`${AGENT[agent]}-${setting}`).label), wins(s.continued), cell(s.continued.ratio), wins(s.restarts), cell(s.restarts.ratio));
  });
  const by = d3.group(A.continual.by_task.filter((r) => r.arm === "continual"), (r) => r.task);
  const part = (r) => (r ? [h("td", { class: "num" }, `${r.continued_wins} of ${r.continued_runs}`), cell(r.continued_ratio)] : [h("td", { class: "num" }, "—"), h("td", { class: "num" }, "—")]);
  const rows = [...by].sort((a, b) => a[1][0].title.localeCompare(b[1][0].title)).map(([task, list]) =>
    h("tr", {}, h("td", {}, h("a", { href: taskHref(task) }, list[0].title)), part(list.find((r) => r.agent === "codex")), part(list.find((r) => r.agent === "claude"))));
  const better = "More accurate than fresh", sql = "SQL vs. fresh";
  const head = (label) => h("th", { class: "num wrap-head" }, label);
  el.replaceChildren(
    h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", { class: "group-head" }, h("th", {}), h("th", { colspan: 2, class: "num" }, "Runs that continued"), h("th", { colspan: 2, class: "num" }, "Runs that started again")),
        h("tr", {}, h("th", {}, "System"), head(better), head(sql), head(better), head(sql))),
      h("tbody", {}, summary))),
    h("p", { class: "note" }, "All tasks that run every day, on runs whose target dates are all published. SQL vs. fresh is the geometric mean over runs of the agent's SQL divided by the fresh agent's SQL in the same run. A negative value means the agent was more accurate than the fresh agent. A run that started again is the first run after an interruption: the agent had no earlier run to continue from."),
    h("p", { class: "an-k an-table-title" }, "Continual setting, task by task (runs that continued)"),
    h("div", { class: "table-wrap" }, h("table", { class: "an-by-task" },
      h("thead", {}, h("tr", { class: "group-head" }, h("th", {}), h("th", { colspan: 2, class: "num" }, system(S.codex).label), h("th", { colspan: 2, class: "num" }, system(S.claude).label)),
        h("tr", {}, h("th", {}, "Task"), head(better), head(sql), head(better), head(sql))),
      h("tbody", {}, rows))));
}

/* Continual and continual + TSFMs against the fresh agent, task by task. */
function arms(el) {
  const state = { agent: "codex" };
  const body = h("div", {});
  const head = h("div", { class: "an-chart-controls" });
  const draw = () => {
    const c = color(AGENT[state.agent]);
    const series = [
      { id: "continual", label: "Continual", color: c, shape: "hollow" },
      { id: "continual-tsfm", label: "Continual + TSFMs", color: c },
    ];
    head.replaceChildren(segmented(Object.entries(AGENT).map(([name, agent]) => [name, system(agent).label]), state.agent, (v) => { state.agent = v; draw(); }, "Agent"), fixedLegend(series));
    const by = d3.group(A.continual.by_task.filter((r) => r.agent === state.agent), (r) => r.task);
    const rows = [...by].sort((a, b) => a[1][0].title.localeCompare(b[1][0].title)).map(([task, list]) => ({ label: list[0].title, href: taskHref(task),
      marks: series.map((s) => ({ id: s.id, v: list.find((r) => r.arm === s.id)?.ratio })),
      note: list.map((r) => `${SETTING[r.arm]}: ${r.runs} runs`).join(", ") }));
    dotRows(body, { series, log: true, domain: [0.55, 1.8], ticks: [0.6, 0.8, 1, 1.25, 1.5], reference: 1, format: change, groups: [{ rows }] });
  };
  el.replaceChildren(head, body, h("div", { class: "an-axis-title" }, "SQL relative to the fresh agent (left of the dashed line: more accurate than the fresh agent)"));
  draw();
}

/* Each fresh agent before and after the Claude Code update, on its own forecasts. */
function changeChart(el) {
  const agents = [["claude", 0], ["codex", 1]];
  const series = agents.flatMap(([name]) => [
    { id: `${name}:before`, label: `${system(AGENT[name]).label}, before ${dayLabel(A.change_date)}`, color: color(AGENT[name]), shape: "hollow" },
    { id: `${name}:after`, label: `${system(AGENT[name]).label}, from ${dayLabel(A.change_date)}`, color: color(AGENT[name]) },
  ]);
  const rows = d3.groups(A.change, (r) => r.task).map(([task, list]) => ({ label: list[0].title, href: taskHref(task),
    marks: agents.flatMap(([name, lane]) => {
      const r = list.find((x) => x.agent === name);
      return r ? [{ id: `${name}:before`, v: r.before, lane }, { id: `${name}:after`, v: r.after, lane }] : [];
    }) }));
  const body = h("div", {});
  el.replaceChildren(fixedLegend(series), body, h("div", { class: "an-axis-title" }, "Skill score"));
  dotRows(body, { series, lanes: 2, domain: [-40, 100], ticks: d3.range(-40, 101, 20), reference: 0, format: pct, groups: [{ rows }] });
}
