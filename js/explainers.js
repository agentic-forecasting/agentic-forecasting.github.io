// Explainers: why finding information matters (an interactive version of the error
// decomposition, with made-up numbers), a run day, how each kind of agent spends a run day
// (with continual agents' own words, quoted from their reports), and how a day is archived and
// replayed (methods page).
import { dayLabel, h, logo, md, redraws, segmented, systemCell } from "./util.js";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Calls `start` once, when `el` first scrolls into view. */
function whenSeen(el, start) {
  if (!("IntersectionObserver" in window)) { start(); return; }
  const seen = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); start(); }
  }, { threshold: 0.35 });
  seen.observe(el);
}

// A made-up daily series: a weekly cycle and a slow trend, then a week to forecast in which an
// event (a cold snap, an outage) lifts the value. History alone cannot see it coming.
const PAST = 35, AHEAD = 7;
const seasonal = (i) => 50 + 7 * Math.sin((2 * Math.PI * i) / 7) + 0.12 * i;
const wobble = (i) => 2.2 * Math.sin(i * 2.7) + 1.4 * Math.cos(i * 1.3);
const EVENT = [0, 3, 9, 13, 10, 4, 1];
const MISS = [-6, -8, -5, -9, -7, -8, -6]; // a weak model's error, whatever its information
const past = d3.range(PAST).map((i) => ({ i, v: seasonal(i) + wobble(i) }));
const ahead = d3.range(AHEAD).map((j) => ({ i: PAST + j, j }));
const truth = ahead.map(({ i, j }) => seasonal(i) + EVENT[j] + 0.6 * wobble(i));

/** The forecast week for information `info` and model quality `model`, both in [0, 1]. */
function forecastWeek(info, model) {
  return ahead.map(({ i, j }) => {
    const best = seasonal(i) + info * EVENT[j];             // the best forecast from this information
    const spread = 2.5 + 0.5 * j + (1 - info) * 8;          // what even the best one cannot know
    return { i, best, spread, mine: best + (1 - model) * MISS[j], truth: truth[j] };
  });
}

/** Squared error split in two: estimation (model) and information. */
function errors(week) {
  const estimation = d3.mean(week, (d) => (d.mine - d.best) ** 2);
  const information = d3.mean(week, (d) => (d.spread / 1.28) ** 2); // the 10–90% band's variance
  return { estimation, information };
}
const WORST = (() => { const e = errors(forecastWeek(0, 0)); return e.estimation + e.information; })();

export function twoWays() {
  const state = { info: 0.15, model: 0.25 };
  const chart = h("div", { class: "chart ways-chart" });
  const parts = h("div", { class: "ways-parts" });
  let timer = null;

  const inputs = {};
  const slider = (key, label, hint, cls) => {
    const input = inputs[key] = h("input", { type: "range", min: 0, max: 100, step: 1, "aria-label": label,
      oninput: () => { stop(); state[key] = input.value / 100; draw(); } });
    return h("label", { class: `ways-slider ${cls}` }, h("span", { class: "ways-label" }, label, h("span", { class: "note" }, hint)), input);
  };
  const modelSlider = slider("model", "Better model", "makes better use of the same information", "est");
  const infoSlider = slider("info", "More information", "knows more about what is coming", "inf");

  function stop() { if (timer) { timer.stop(); timer = null; } }
  function animate(to) {
    stop();
    const from = { ...state };
    timer = d3.timer((elapsed) => {
      const k = d3.easeCubicInOut(Math.min(1, elapsed / 1100));
      for (const key of Object.keys(to)) state[key] = from[key] + (to[key] - from[key]) * k;
      draw();
      if (k >= 1) stop();
    });
  }

  function drawParts() {
    const { estimation, information } = errors(forecastWeek(state.info, state.model));
    const pct = (v) => `${(v / WORST) * 100}%`;
    parts.replaceChildren(
      h("div", { class: "ways-total" }, h("span", {}, "Expected error"), h("span", { class: "note" }, "the sum of the two parts")),
      h("div", { class: "ways-bar" },
        h("div", { class: "seg est", style: { width: pct(estimation) } }),
        h("div", { class: "seg inf", style: { width: pct(information) } })),
      h("div", { class: "ways-key" },
        h("div", {}, h("span", { class: "dot est" }), h("strong", {}, "Estimation error"), h("span", { class: "note" }, "A better model reduces it.")),
        h("div", {}, h("span", { class: "dot inf" }), h("strong", {}, "Information error"), h("span", { class: "note" }, "Only more information reduces it."))));
  }

  function drawChart() {
    const width = Math.max(300, chart.clientWidth || 600), height = 220;
    const m = { top: 14, right: 12, bottom: 22, left: 12 };
    const week = forecastWeek(state.info, state.model);
    const x = d3.scaleLinear().domain([PAST - 21, PAST + AHEAD - 1]).range([m.left, width - m.right]);
    const y = d3.scaleLinear().domain([30, 85]).range([height - m.bottom, m.top]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
      .attr("aria-label", "A series, the range of uncertainty for the next week, the best possible forecast with the available information, a system's forecast and the actual values");
    const now = x(PAST - 0.5);
    svg.append("rect").attr("class", "window").attr("x", now).attr("y", m.top - 6).attr("width", width - m.right - now).attr("height", height - m.bottom - m.top + 6);
    svg.append("text").attr("x", now + 6).attr("y", m.top + 6).text("Next week");
    svg.append("text").attr("x", now - 6).attr("y", m.top + 6).attr("text-anchor", "end").text("Today");
    svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", height - m.bottom).attr("y2", height - m.bottom);
    const line = d3.line().x((d) => x(d.i)).y((d) => y(d.v)).curve(d3.curveMonotoneX);
    svg.append("path").datum(past.filter((d) => d.i >= PAST - 21)).attr("d", line).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.6);
    const last = past.at(-1);
    const joined = [{ i: last.i, best: last.v, spread: 0, mine: last.v }, ...week];
    svg.append("path").datum(joined).attr("class", "ways-band")
      .attr("d", d3.area().x((d) => x(d.i)).y0((d) => y(d.best - d.spread)).y1((d) => y(d.best + d.spread)).curve(d3.curveMonotoneX));
    svg.append("path").datum(joined).attr("d", d3.line().x((d) => x(d.i)).y((d) => y(d.best)).curve(d3.curveMonotoneX))
      .attr("fill", "none").attr("stroke", "var(--series-2)").attr("stroke-width", 1.5).attr("stroke-dasharray", "4 3");
    svg.append("path").datum(joined).attr("d", d3.line().x((d) => x(d.i)).y((d) => y(d.mine)).curve(d3.curveMonotoneX))
      .attr("fill", "none").attr("stroke", "var(--series-1)").attr("stroke-width", 2.2);
    svg.append("g").selectAll("circle").data(week).join("circle").attr("cx", (d) => x(d.i)).attr("cy", (d) => y(d.truth)).attr("r", 3)
      .attr("fill", "var(--surface-1)").attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
    chart.replaceChildren(svg.node());
  }

  function draw() {
    for (const [key, input] of Object.entries(inputs)) {
      input.value = Math.round(state[key] * 100);
      input.style.setProperty("--v", `${state[key] * 100}%`);
    }
    drawChart();
    drawParts();
  }
  redraws.push(drawChart);

  const preset = (text, to, title) => h("button", { type: "button", class: "chip", title, onclick: () => animate(to) }, text);
  const card = h("div", { class: "card ways" },
    h("div", { class: "ways-main" },
      h("div", { class: "ways-legend" },
        h("span", {}, h("span", { class: "swatch line" }), "A system's forecast"),
        h("span", {}, h("span", { class: "swatch dash" }), "Best possible forecast with its information"),
        h("span", {}, h("span", { class: "swatch band" }), "Remaining uncertainty"),
        h("span", {}, h("span", { class: "swatch dot" }), "Actual values")),
      chart,
      h("div", { class: "ways-controls" }, modelSlider, infoSlider)),
    h("div", { class: "ways-side" }, parts,
      h("div", { class: "ways-presets" },
        h("span", { class: "facet-label" }, "Examples"),
        preset("Fixed-input benchmark", { info: 0.15, model: 1 }, "Every system receives the same information, so only the model can improve"),
        preset("Agent that searches", { info: 0.9, model: 0.75 }, "An agent can also search for more information"),
        h("button", { type: "button", class: "link-button", onclick: () => animate({ info: 0.15, model: 0.25 }) }, "Reset"))));
  draw();
  return card;
}

/** A run in four steps; the line fills in once it is on screen. */
export function runDay() {
  const steps = [
    ["Start", "The latest actual value has been published. Each agent starts in a new sandbox with open internet access and a 90-minute time limit."],
    ["Deadline", "Forecasts are due: nine quantiles for each target date. The next issue of the official forecast is kept for comparison."],
    ["Outcome", "When the actual value is published, every forecast is scored against it. Later revisions are ignored."],
    ["Replay", "The run is archived as an offline task, built from the sources the agents saved."],
  ];
  const el = h("ol", { class: "day-strip" }, steps.map(([title, text], i) =>
    h("li", { style: { "--i": i } }, h("span", { class: "step-n" }, String(i + 1)), h("strong", {}, title), h("p", {}, text))));
  if (reduced()) el.classList.add("played");
  else whenSeen(el, () => el.classList.add("played"));
  return el;
}

// Small line icons for the explainers' steps, drawn here so they follow the text color.
const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  search: ["M10.5 3.5a7 7 0 1 1 0 14a7 7 0 1 1 0-14z", "M15.6 15.6 20.5 20.5"],
  model: ["M3 20.5h18", "M4 16.5l4.5-5 4 3 7.5-9"],
  layers: ["M12 3.5l8.5 4.5-8.5 4.5-8.5-4.5z", "M3.5 12.5l8.5 4.5 8.5-4.5", "M3.5 16.5l8.5 4.5 8.5-4.5"],
  decide: ["M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z", "M12 7.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9z", "M12 11.3a.7.7 0 1 1 0 1.4a.7.7 0 1 1 0-1.4z"],
  back: ["M4 12a8 8 0 1 0 2.4-5.7", "M4 3.5v4.5h4.5", "M12 8v4.5l3 1.8"],
  globe: ["M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z", "M3 12h18", "M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3z"],
  agent: ["M3 5h18v14H3z", "M7 10l3 2-3 2", "M12.5 14.5h4.5"],
  archive: ["M3 4.5h18v4H3z", "M5 8.5V20h14V8.5", "M10 12.5h4"],
  lock: ["M6 11h12v9.5H6z", "M8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  cut: ["M6 6l12 12", "M18 6 6 18"],
};
export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

// One run of each kind of agent, as steps, and what it keeps for its next run.
const DAY = [
  ["search", "Gather", "Searches the web for the history of the series, relevant news and any official forecast."],
  ["model", "Model", "Builds its own method, such as statistical models, regressions or simple rules."],
  ["decide", "Decide", "Weighs its models against what it has read, and submits a forecast range for each target date."],
];
const ARMS = {
  fresh: {
    label: "Fresh",
    text: "The baseline: every run starts with a new agent in an empty sandbox.",
    steps: [...DAY, ["back", "Review", "Has nothing to review, because nothing is kept from the previous run.", true]],
    carry: null,
    gone: "The next run starts from an empty sandbox, with no files and no memory",
  },
  continual: {
    label: "Continual",
    text: "Continues from the workspace and conversation of its previous run, and is asked to learn from its own track record.",
    steps: [...DAY, ["back", "Review", "In the next run, compares its earlier forecasts with the actual values published since."]],
    carry: "Keeps its workspace, its conversation and what it has learned for the next run",
  },
  tsfm: {
    label: "Continual + TSFMs",
    text: "A continual agent that is also asked to run the time-series foundation models evaluated in this benchmark, and to improve on their forecasts.",
    steps: [
      ["search", "Gather", "Finds the history of the series and builds covariates for the models, such as weather, calendar effects and related series."],
      ["layers", "Model", "Runs Chronos-2 and TimesFM with these covariates, alongside its own models."],
      ["decide", "Decide", "Combines their forecasts and adjusts them for information the models cannot see."],
      ["back", "Review", "Checks each model's errors against the actual values, and improves its covariates and the way it combines the models."],
    ],
    carry: "Keeps its models, its covariates and what it has learned for the next run",
  },
};
// What continual agents wrote in their own reports in those runs, verbatim apart from
// omissions marked "…" (each episode's trajectory.json in the results dataset).
const QUOTES = {
  continual: [
    { system: "claude-code-claude-sonnet-5-5-continual", task: "gb_gas_demand", day: "2026-11-21",
      text: "My forecast for 20 November (median 250 mcm) came in 20 mcm too low against the first published value of 270.0 mcm. … This was my largest miss so far, so I trimmed the Saturday-to-Sunday cut to 4% and kept the spread wide." },
    { system: "claude-code-claude-sonnet-5-5-continual", task: "kp_index_daily_max", day: "2026-11-13",
      text: "Nov 12 peaked at 1.67, so my median of 2.0 was slightly high. I lowered both medians to 1.67, in line with NOAA's peaks." },
    { system: "claude-code-claude-sonnet-5-5-continual", task: "ercot_peak_load", day: "2026-11-12",
      text: "Nov 11's actual peak was 56,145 MW, 1.7% below my median of 57,131. ERCOT's own 06:30 forecast for that day was 56,243, only 0.2% above the actual." },
    { system: "codex-cli-gpt-6.1-sol-continual", task: "toronto_aqhi", day: "2026-11-11",
      text: "Reviewed earlier forecasts against newly published observations and updated the calibration." },
  ],
  tsfm: [
    { system: "claude-code-claude-sonnet-5-5-continual-tsfm", task: "toronto_aqhi", day: "2026-11-08",
      text: "The covariates were Open-Meteo PM2.5, NO2, ozone, wind, boundary-layer height and temperature, known ahead for the forecast window. A backtest on 24 past days showed the covariates helped: daily-max error (MAE) fell from about 0.6 to about 0.3 for tomorrow's lead. Both models had a low bias of about 0.15, which I added back." },
    { system: "codex-cli-gpt-6.1-sol-continual-tsfm", task: "ercot_peak_load", day: "2026-11-08",
      text: "Ran Chronos-2 and TimesFM 3.0 on CPU, with load history, weather, and calendar covariates; compared retrospective forecasts and adjusted for bias and weather uncertainty." },
    { system: "claude-code-claude-sonnet-5-5-continual-tsfm", task: "lax_daily_tmax", day: "2026-11-08",
      text: "With covariates: both essentially pass through the weather models' highs and come out about 2–3°F too hot. Open-Meteo's forecasts ran only about 0.5°F above the actual LAX highs on Nov 5–7, but the models added a bias learned from its reanalysis data, which runs cooler than the airport." },
  ],
};

/** How each kind of agent spends a run, and whether it keeps anything for the next: a picker,
 * the run's steps with a loop back (or a break), and the agents' own words. */
export function continualLoop(index) {
  const titles = new Map(index.tasks.map((t) => [t.id, t.title]));
  let arm = "continual", quote = 0, lit = 0, auto = true, parts = [];
  const picker = h("div", { class: "loop-picker" });
  const intro = h("p", { class: "loop-intro" });
  const diagram = h("div", { class: "loop-diagram" });
  const said = h("div", { class: "loop-said" });

  function drawQuote() {
    const list = QUOTES[arm];
    if (!list) {
      said.replaceChildren(h("div", { class: "loop-quote none" },
        h("p", {}, "A fresh agent has no earlier runs to review. In every run it finds the data again and rebuilds its method from scratch.")));
      return;
    }
    const q = list[quote % list.length];
    said.replaceChildren(h("figure", { class: "loop-quote" },
      h("figcaption", { class: "eyebrow" }, "In the agent's own words"),
      h("blockquote", {}, `“${q.text}”`),
      h("div", { class: "loop-cite" }, systemCell(q.system),
        h("a", { href: `#/t/${q.task}/${q.day}` }, `${titles.get(q.task) || q.task}, ${dayLabel(q.day)}`)),
      h("div", { class: "loop-dots" }, list.map((_, i) => h("button", { type: "button", "aria-label": `Quote ${i + 1} of ${list.length}`,
        "aria-pressed": String(i === quote % list.length), onclick: () => { quote = i; auto = false; drawQuote(); } })))));
  }
  function draw() {
    const a = ARMS[arm];
    picker.replaceChildren(segmented(Object.entries(ARMS).map(([key, v]) => [key, v.label]), arm,
      (key) => { arm = key; quote = 0; lit = 0; draw(); }, "Kind of agent"));
    intro.textContent = a.text;
    const steps = a.steps.map(([name, title, text, off]) => h("li", { class: `loop-step${off ? " off" : ""}` },
      h("span", { class: "loop-icon" }, icon(name)), h("strong", {}, title), h("p", {}, text)));
    const arc = h("div", { class: `loop-arc ${a.carry ? "kept" : "broken"}` },
      h("span", { class: "loop-arc-label" }, a.carry ? [h("span", { class: "loop-turn", "aria-hidden": "true" }, "↺"), a.carry] : [icon("cut"), a.gone]));
    parts = [...steps.filter((li) => !li.classList.contains("off")), arc];
    diagram.replaceChildren(h("ol", { class: "loop-steps" }, steps), arc);
    drawQuote();
  }
  draw();
  const el = h("div", { class: "card loop" }, h("div", { class: "loop-top" }, picker, intro), diagram, said);
  if (!reduced()) {
    whenSeen(el, () => {
      // the run's steps light up in turn; the quotes change until the reader picks one
      const steps = setInterval(() => {
        if (!el.isConnected) { clearInterval(steps); return; }
        parts.forEach((part, i) => part.classList.toggle("on", i === lit % parts.length));
        lit += 1;
      }, 1100);
      const quotes = setInterval(() => {
        if (!el.isConnected) { clearInterval(quotes); return; }
        if (auto && QUOTES[arm]) { quote += 1; drawQuote(); }
      }, 9000);
    });
  }
  return el;
}

/** How a run is archived and replayed: in a live run the agents search the internet and save
 * the sources they used; in a replay they have no network access and read only that archive. */
export function archiveReplay(index) {
  let mode = "live";
  const agents = index.systems.filter((s) => s.kind === "agent" && !s.stopped && !/-continual(-tsfm)?$/.test(s.id));
  const picker = h("div");
  const caption = h("p", { class: "ar-caption" });
  const flow = h("div", { class: "ar-flow" });
  const CAPTION = {
    live: "During a live run, agents search the open internet until the deadline, and each saves the sources it used. Their forecasts are scored once the actual values are published.",
    replay: "Later, the same agents forecast the same run again without network access, using only the archive. Because the information is fixed, any difference in accuracy comes from how each agent uses it.",
  };
  const node = (cls, name, title, items, extra) => h("div", { class: `ar-node ${cls}` },
    h("div", { class: "ar-head" }, icon(name), h("strong", {}, title)), h("ul", {}, items), extra);
  const link = (cls, label) => h("div", { class: `ar-link ${cls}` },
    h("span", { class: "ar-line" }, h("span", { class: "ar-dot" }), h("span", { class: "ar-dot second" }), h("span", { class: "ar-x" }, icon("cut"))),
    h("span", { class: "ar-label" }, label));
  function draw() {
    picker.replaceChildren(segmented([["live", "Live run"], ["replay", "Offline replay"]], mode, (m) => { mode = m; draw(); }, "Mode"));
    caption.textContent = CAPTION[mode];
    flow.className = `ar-flow ${mode}`;
    flow.replaceChildren(
      node("web", "globe", "The open internet", ["Official data and reports", "Forecasts and notices", "News"].map((x) => h("li", {}, x)),
        h("span", { class: "ar-badge cut" }, icon("cut"), "No network access")),
      link("l1", mode === "live" ? "search" : "no access"),
      node("agents", "agent", "AI agents", agents.map((s) => h("li", {}, logo(s.id), (s.baseLabel || s.label).split(" · ")[0]))),
      link("l2", mode === "live" ? "save their sources" : "read only the archive"),
      node("archive", "archive", "Archive of the run", ["Data files", "Saved web pages", "From every agent"].map((x) => h("li", {}, x)),
        h("span", { class: "ar-badge seal" }, icon("lock"), "Sealed at the deadline")));
  }
  draw();
  const checks = [
    ["Sealed before the outcome is known.", "The archive contains only what the agents saved before the deadline, so it cannot include the actual values."],
    ["No other information.", "A replay runs without network access and with hosted web search turned off."],
    ["The same task.", "A replay uses the same instruction, dates and deadline as the live run. Only the internet is replaced by the archive."],
    ["Curated input withheld.", "The curated input $X_d$ is never given to the agents being evaluated."],
  ];
  return h("div", { class: "card ar" },
    h("div", { class: "ar-top" }, picker, caption),
    flow,
    h("ul", { class: "ar-checks" }, checks.map(([title, text]) =>
      h("li", {}, h("span", { class: "ar-check" }, icon("check")), h("div", {}, h("strong", {}, title), h("span", {}, md(text)))))));
}

/** The kinds of system this benchmark compares, ordered by how much information each chooses
 * for itself: from the history of the series to anything a general-purpose agent can find. The
 * official forecast is the reference. Static: nothing moves. */
export function lineup(index) {
  const live = index.systems.filter((s) => !s.stopped && !/-continual(-tsfm)?$/.test(s.id));
  const of = (kind) => live.filter((s) => s.kind === kind);
  const short = (s) => (s.baseLabel || s.label).split(" · ")[0];
  const unique = (list) => [...new Map(list.map((s) => [short(s), s])).values()];
  const who = (list) => h("div", { class: "lu-who" }, unique(list).map((s) => h("span", {}, logo(s.id), short(s))));
  const stats = of("statistical");
  const experts = index.tasks.filter((t) => t.baseline && !/no-change/i.test(t.baseline));
  const column = (cls, title, gets, ...rest) => h("div", { class: `lu-col ${cls}` }, h("h3", {}, title), h("p", { class: "lu-gets" }, ...gets), ...rest);
  return h("figure", { class: "card lineup" },
    h("div", { class: "lu-axis", title: "How much information each kind of system chooses for itself" },
      h("span", {}, "Uses only the history of the series"), h("span", { class: "lu-ramp" }), h("span", {}, "Uses any information it can find")),
    h("div", { class: "lu-cols" },
      column("stat", "Statistical models", [h("b", {}, "The history of the series only."), " Each model is fitted again in every run."],
        h("div", { class: "lu-who" }, h("span", {}, logo(stats[0]?.id || "stat"), `${stats.length} classical models`)),
        h("span", { class: "note" }, stats.map(short).join(", "))),
      column("tsfm", "Time-series foundation models", [h("b", {}, "The history and covariates selected by a person,"), " such as weather forecasts."], who(of("tsfm"))),
      column("coming", "Forecasting agents", [h("b", {}, "The same data, with forecasting tools built in."), " These agents are designed specifically for forecasting."],
        h("div", { class: "lu-who" }, h("span", {}, "To be added"))),
      column("focus", "General-purpose AI agents", [h("b", {}, "Only the question."), " They find the data and context themselves, and build their own method with code, statistical models or foundation models."],
        who(of("agent")))),
    h("div", { class: "lu-bar" }, logo(of("expert")[0]?.id || "expert"), h("strong", {}, "Reference: the official forecast."),
      ` On ${experts.length} of the ${index.tasks.length} tasks, every system is also compared with the forecast that an agency or a group of experts publishes for the same series, such as ERCOT's load forecast, the NWS river forecast and the CDC FluSight ensemble.`));
}
