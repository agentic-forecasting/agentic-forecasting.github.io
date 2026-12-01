// SVG charts. Thin marks, hairline grid, one y-axis, crosshair + tooltip on every plot.
import { color, fmt, h, hideTooltip, keyLine, parseDay, showTooltip, system } from "./util.js";

const compact = (v) => d3.format("~s")(v);

function frame(el, width, height, label) {
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img").attr("aria-label", label);
  el.replaceChildren(svg.node());
  return svg;
}

function yGrid(svg, y, x0, x1, format) {
  const g = svg.append("g");
  for (const tick of y.ticks(5)) {
    g.append("line").attr("class", "grid-line").attr("x1", x0).attr("x2", x1).attr("y1", y(tick)).attr("y2", y(tick));
    g.append("text").attr("x", x0 - 10).attr("y", y(tick)).attr("dy", "0.32em").attr("text-anchor", "end").text(format(tick));
  }
}

function ringDot(g, cx, cy, fill, r = 4) {
  return g.append("circle").attr("cx", cx).attr("cy", cy).attr("r", r).attr("fill", fill)
    .attr("stroke", "var(--surface-1)").attr("stroke-width", 2);
}

function quantile(value, level) {
  return value.quantiles ? value.quantiles[String(level)] : null;
}

/**
 * Actual series for the weeks before a run day, then every visible system's forecast for
 * the window after it. The focused system also shows its 10–90% and 30–70% bands.
 */
export function fanChart(el, o) {
  const width = Math.max(340, el.clientWidth || 900);
  const height = o.height || 400;
  const m = { top: 34, right: 24, bottom: 36, left: 60 };
  const run = parseDay(o.runDate);
  const targetDates = o.forecasts.flatMap((f) => f.values.map((v) => parseDay(v.target_date)));
  const end = d3.max(targetDates) || d3.utcDay.offset(run, 7);
  const start = d3.utcDay.offset(run, -(o.lookback || 28));
  const x = d3.scaleUtc().domain([start, d3.utcHour.offset(end, 12)]).range([m.left, width - m.right]);
  const truth = o.truth.map((d) => ({ date: parseDay(d.date), value: d.value })).filter((d) => d.date >= start);
  const shown = o.forecasts.filter((f) => o.visible.has(f.system));
  const values = [
    ...truth.map((d) => d.value),
    ...shown.flatMap((f) =>
      f.values.flatMap((v) => (f.system === o.focus && v.quantiles ? [quantile(v, 0.1), quantile(v, 0.9)] : [v.point])),
    ),
  ];
  const [lo, hi] = d3.extent(values);
  const pad = (hi - lo) * 0.08 || 1000;
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice(5).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, `${o.title}: actual values and forecasts made on ${o.runDate}`);

  // Forecast window and run-date marker
  svg.append("rect").attr("class", "window").attr("x", x(run)).attr("y", m.top - 22)
    .attr("width", x.range()[1] - x(run)).attr("height", height - m.bottom - m.top + 22).attr("rx", 6);
  yGrid(svg, y, m.left, width - m.right, compact);
  svg.append("text").attr("x", m.left - 10).attr("y", m.top - 18).attr("text-anchor", "end").text(o.unit);
  svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right)
    .attr("y1", height - m.bottom).attr("y2", height - m.bottom);
  for (const tick of x.ticks(d3.utcMonday.every(1))) {
    svg.append("text").attr("x", x(tick)).attr("y", height - m.bottom + 20).attr("text-anchor", "middle").text(fmt.day(tick));
  }
  svg.append("line").attr("class", "run-line").attr("x1", x(run)).attr("x2", x(run)).attr("y1", m.top - 22).attr("y2", height - m.bottom);
  svg.append("text").attr("class", "label-ink").attr("x", x(run) + 8).attr("y", m.top - 8)
    .text(`Forecasts made on ${fmt.day(run)}`);

  // Focused system's bands, under every line
  const band = (lowLevel, highLevel) =>
    d3.area().x((v) => x(parseDay(v.target_date))).y0((v) => y(quantile(v, lowLevel))).y1((v) => y(quantile(v, highLevel)))
      .curve(d3.curveMonotoneX);
  const focused = shown.find((f) => f.system === o.focus && f.values.every((v) => v.quantiles));
  if (focused) {
    for (const [a, b, opacity] of [[0.1, 0.9, 0.12], [0.3, 0.7, 0.16]]) {
      svg.append("path").datum(focused.values).attr("d", band(a, b)).attr("fill", color(focused.system)).attr("opacity", opacity);
    }
  }

  // Actual values
  const line = d3.line().x((d) => x(d.date)).y((d) => y(d.value)).curve(d3.curveMonotoneX);
  svg.append("path").datum(truth).attr("d", line).attr("fill", "none").attr("stroke", "var(--ink)")
    .attr("stroke-width", 2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
  const truthDots = svg.append("g");
  for (const d of truth) {
    if (d.date > run) ringDot(truthDots, x(d.date), y(d.value), "var(--ink)", 4.5);
  }
  const lastObserved = truth.filter((d) => d.date < run).at(-1);
  if (lastObserved) {
    ringDot(truthDots, x(lastObserved.date), y(lastObserved.value), "var(--ink)", 4);
    svg.append("text").attr("class", "label-ink").attr("x", x(lastObserved.date) - 8).attr("y", y(lastObserved.value) - 12)
      .attr("text-anchor", "end").text("Actual");
  }

  // Forecasts (medians for quantile systems, values for point systems)
  const forecastLine = d3.line().x((v) => x(parseDay(v.target_date))).y((v) => y(v.point)).curve(d3.curveMonotoneX);
  const order = [...shown].sort((a, b) => (a.system === o.focus) - (b.system === o.focus));
  for (const f of order) {
    const lead = o.dimOthers && f.system === o.focus;
    const g = svg.append("g").attr("opacity", o.focus && f.system !== o.focus && o.dimOthers ? 0.15 : 1);
    const isReference = system(f.system).kind === "reference";
    g.append("path").datum(f.values).attr("d", forecastLine).attr("fill", "none").attr("stroke", color(f.system))
      .attr("stroke-width", lead ? 3 : isReference ? 1.5 : 2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
    for (const v of f.values) ringDot(g, x(parseDay(v.target_date)), y(v.point), color(f.system), isReference ? 3 : 4);
  }

  // Hover: crosshair snaps to the nearest date with data
  const dates = [...new Set([...truth.map((d) => +d.date), ...targetDates.map(Number)])].sort((a, b) => a - b).map((t) => new Date(t));
  const truthByDate = new Map(truth.map((d) => [+d.date, d.value]));
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top - 22).attr("y2", height - m.bottom).style("display", "none");
  svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom)
    .attr("fill", "transparent")
    .on("pointermove", (event) => {
      const [px] = d3.pointer(event);
      const date = d3.least(dates, (d) => Math.abs(x(d) - px));
      if (!date) return;
      cross.style("display", null).attr("x1", x(date)).attr("x2", x(date));
      const horizon = Math.round((date - run) / 864e5);
      const rows = [];
      if (truthByDate.has(+date)) {
        rows.push(h("div", { class: "tt-row" }, h("span", { class: "key-line", style: { background: "var(--ink)" } }), h("strong", {}, fmt.value(truthByDate.get(+date))), h("span", {}, "Actual")));
      }
      for (const f of shown) {
        const v = f.values.find((value) => +parseDay(value.target_date) === +date);
        if (!v) continue;
        rows.push(h("div", { class: "tt-row" }, keyLine(f.system), h("strong", {}, fmt.value(v.point)), h("span", {}, system(f.system).label)));
        if (v.quantiles) rows.push(h("div", { class: "tt-band" }, `80% interval ${fmt.value(quantile(v, 0.1))} – ${fmt.value(quantile(v, 0.9))}`));
      }
      const title = horizon > 0 ? `${fmt.long(date)} · ${horizon} day${horizon > 1 ? "s" : ""} ahead` : fmt.long(date);
      showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, title), rows.length ? rows : h("div", { class: "muted" }, "No value yet")));
    })
    .on("pointerleave", () => { cross.style("display", "none"); hideTooltip(); });
}

/**
 * A fan chart with a legend of its systems. A click brings a system forward (its bands, a thicker line, the other
 * lines faded) and a second click shows all again; a double-click hides a system. Until a pick, the first agent shows
 * its bands and the statistical baselines are hidden. `pick` ({ picked, hidden }) holds the choice, so a caller that
 * keeps it keeps the choice across re-renders. Returns the draw function.
 */
export function fanChartWithLegend(chart, legend, o, pick) {
  pick.hidden ??= new Set(o.forecasts.filter((f) => system(f.system).kind === "statistical").map((f) => f.system));
  const draw = () => {
    const picked = o.forecasts.some((f) => f.system === pick.picked) ? pick.picked : null;
    const focus = picked || o.forecasts.find((f) => system(f.system).kind === "agent")?.system || o.forecasts[0]?.system;
    legend.replaceChildren(...o.forecasts.map((f) => h("button", {
      type: "button", "aria-pressed": String(!pick.hidden.has(f.system)), class: f.system === focus ? "focused" : null,
      title: "Click to highlight, click again to show all, double-click to hide",
      onclick: () => { pick.hidden.delete(f.system); pick.picked = pick.picked === f.system ? null : f.system; draw(); },
      ondblclick: () => { pick.hidden.add(f.system); if (pick.picked === f.system) pick.picked = null; draw(); },
    }, keyLine(f.system), system(f.system).label)));
    fanChart(chart, { ...o, visible: new Set(o.forecasts.map((f) => f.system).filter((id) => !pick.hidden.has(id))),
      focus, dimOthers: Boolean(picked) });
  };
  return draw;
}

const tickFormat = (v) => (Math.abs(v) >= 1000 ? compact(v) : d3.format(".3~g")(v));
// systems a chart of every forecast hides until asked for: baselines, variants and agents no
// longer run
const quiet = (id) => ["statistical", "reference"].includes(system(id).kind) || Boolean(system(id).stopped)
  || /-continual(-tsfm)?$|-expert$|-univariate$/.test(id);

/**
 * Every forecast made a fixed number of days ahead against what happened: the actual series in
 * ink, and one line per visible system whose every point is the forecast it made for that
 * date. The focused system also shows its 10–90% interval. `o.series` is [{ system, points:
 * [[date, median, 10% quantile, 90% quantile]] }]; a line breaks where a run day is missing
 * (`o.step` days lie between run days).
 */
export function versusChart(el, o) {
  const width = Math.max(340, el.clientWidth || 900);
  const height = o.height || 350;
  const m = { top: 30, right: 24, bottom: 34, left: 60 };
  const all = o.series.map((s) => ({ system: s.system, points: s.points.map(([date, point, lo, hi]) => ({ date: parseDay(date), point, lo, hi })) }));
  const dates = all.flatMap((s) => s.points.map((p) => p.date));
  if (!dates.length) { el.replaceChildren(); return; }
  const step = (o.step || 1) * 864e5;
  const [first, last] = d3.extent(dates);
  const start = new Date(+first - step / 2), end = new Date(+last + step / 2);
  const x = d3.scaleUtc().domain([start, end]).range([m.left, width - m.right]);
  const truth = o.truth.map((d) => ({ date: parseDay(d.date), value: d.value })).filter((d) => d.date >= start && d.date <= end);
  const shown = all.filter((s) => o.visible.has(s.system));
  const focused = shown.find((s) => s.system === o.focus && s.points.some((p) => p.lo != null));
  const values = [...truth.map((d) => d.value),
    ...shown.flatMap((s) => s.points.flatMap((p) => (s === focused ? [p.point, p.lo, p.hi] : [p.point])))].filter((v) => v != null);
  const [lo, hi] = d3.extent(values);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1;
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice(5).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, `${o.title}: actual values and the forecasts made ${o.horizon} days ahead`);
  yGrid(svg, y, m.left, width - m.right, tickFormat);
  svg.append("text").attr("x", 0).attr("y", 11).text(o.unit);
  svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", height - m.bottom).attr("y2", height - m.bottom);
  for (const tick of x.ticks(Math.max(3, Math.floor(width / 120)))) {
    svg.append("text").attr("x", x(tick)).attr("y", height - m.bottom + 20).attr("text-anchor", "middle").text(fmt.day(tick));
  }
  // a line breaks where the next point is more than a step and a half away
  const pieces = (points) => points.reduce((runs, p, i) => {
    if (i && +p.date - +points[i - 1].date <= step * 1.5) runs.at(-1).push(p);
    else runs.push([p]);
    return runs;
  }, []);
  const few = d3.max(all, (s) => s.points.length) <= 20;
  if (focused) {
    const band = d3.area().x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi));
    for (const run of pieces(focused.points.filter((p) => p.lo != null))) {
      svg.append("path").datum(run).attr("d", band).attr("fill", color(focused.system)).attr("opacity", 0.14);
    }
  }
  const actual = d3.line().x((d) => x(d.date)).y((d) => y(d.value));
  svg.append("path").datum(truth).attr("d", actual).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2.4).attr("stroke-linejoin", "round");
  if (few) for (const d of truth) ringDot(svg, x(d.date), y(d.value), "var(--ink)", 4);
  const line = d3.line().x((p) => x(p.date)).y((p) => y(p.point));
  for (const s of [...shown].sort((a, b) => (a === focused) - (b === focused))) {
    const lead = s.system === o.focus;
    const g = svg.append("g").attr("opacity", o.dimOthers && !lead ? 0.18 : 1);
    for (const run of pieces(s.points)) {
      g.append("path").datum(run).attr("d", line).attr("fill", "none").attr("stroke", color(s.system)).attr("stroke-width", lead ? 2.2 : 1.5)
        .attr("stroke-linejoin", "round").attr("stroke-dasharray", system(s.system).kind === "expert" ? "2 3" : null);
      if (few || run.length === 1) for (const p of run) ringDot(g, x(p.date), y(p.point), color(s.system), 3.5);
    }
  }
  const grid = [...new Set([...truth.map((d) => +d.date), ...dates.map(Number)])].sort((a, b) => a - b).map((t) => new Date(t));
  const truthAt = new Map(truth.map((d) => [+d.date, d.value]));
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top).attr("y2", height - m.bottom).style("display", "none");
  svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom).attr("fill", "transparent")
    .on("pointermove", (event) => {
      const [px] = d3.pointer(event);
      const date = d3.least(grid, (d) => Math.abs(x(d) - px));
      cross.style("display", null).attr("x1", x(date)).attr("x2", x(date));
      const value = truthAt.get(+date);
      const rows = shown.map((s) => ({ s, p: s.points.find((q) => +q.date === +date) })).filter((r) => r.p);
      showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, fmt.dow(date)),
        value != null ? h("div", { class: "tt-row" }, h("span", { class: "key-line", style: { background: "var(--ink)" } }), h("strong", {}, fmt.value(value)), h("span", {}, "Actual")) : null,
        rows.map(({ s, p }) => h("div", { class: "tt-row" }, keyLine(s.system), h("strong", {}, fmt.value(p.point)),
          h("span", {}, system(s.system).label, value != null ? ` · ${p.point >= value ? "+" : "−"}${fmt.value(Math.abs(p.point - value))}` : "")))));
    })
    .on("pointerleave", () => { cross.style("display", "none"); hideTooltip(); });
}

/** A versus chart with its legend of systems, as fanChartWithLegend: clicking a system brings
 * it forward with its interval, clicking it again shows all, double-clicking hides it.
 * Baselines, variants and agents no longer run start hidden, behind one button that lists
 * them. `o.lead` is the system whose interval shows until another is picked. Returns the draw
 * function. */
export function versusChartWithLegend(chart, legend, o, pick) {
  pick.hidden ??= new Set(o.series.map((s) => s.system).filter(quiet));
  const draw = () => {
    const picked = o.series.some((s) => s.system === pick.picked) ? pick.picked : null;
    const shownAgent = (id) => o.series.some((s) => s.system === id) && !pick.hidden.has(id);
    const focus = picked || (shownAgent(o.lead) ? o.lead : o.series.find((s) => system(s.system).kind === "agent" && !pick.hidden.has(s.system))?.system);
    const rest = o.series.filter((s) => pick.hidden.has(s.system)).length;
    legend.replaceChildren(
      h("span", { class: "legend-fixed" }, h("span", { class: "key-line", style: { background: "var(--ink)" } }), "Actual"),
      ...o.series.filter((s) => pick.all || !pick.hidden.has(s.system)).map((s) => h("button", {
        type: "button", "aria-pressed": String(!pick.hidden.has(s.system)), class: s.system === focus ? "focused" : null,
        title: "Click to highlight, click again to show all, double-click to hide",
        onclick: () => { pick.hidden.delete(s.system); pick.picked = pick.picked === s.system ? null : s.system; draw(); },
        ondblclick: () => { pick.hidden.add(s.system); if (pick.picked === s.system) pick.picked = null; draw(); },
      }, keyLine(s.system), system(s.system).label)),
      rest || pick.all ? h("button", { type: "button", class: "legend-more", onclick: () => { pick.all = !pick.all; draw(); } },
        pick.all ? "Show fewer systems" : `Show ${rest} more`) : null);
    versusChart(chart, { ...o, visible: new Set(o.series.map((s) => s.system).filter((id) => !pick.hidden.has(id))), focus, dimOthers: Boolean(picked) });
  };
  return draw;
}

/**
 * Lines over run days: each series' day-by-day values faint, and its trailing mean bold (a
 * series without one is drawn plain). `o.series` is [{ label, color, dash, raw: [{ date, v }],
 * smooth: [{ date, v }] }] with ISO dates. `o.log` puts ratios on a log axis; `o.reference`
 * ({ value, above, below }) is a dashed rule with a word for each side; `o.marks` are ISO
 * dates drawn as dotted rules;
 * `o.format` writes a value (`o.tickFormat` an axis tick); `o.dates` is the [first, last]
 * ISO date of the axis, for panels that share one.
 */
export function trendChart(el, o) {
  const width = Math.max(260, el.clientWidth || 600);
  const height = o.height || 210;
  const m = { top: 14, right: 14, bottom: 28, left: 48 };
  const format = o.format || fmt.ratio;
  const read = (points) => points.map((p) => ({ date: parseDay(p.date), v: p.v }));
  const series = o.series.map((s) => ({ ...s, raw: read(s.raw), smooth: read(s.smooth) }));
  const points = series.flatMap((s) => [...s.raw, ...s.smooth]);
  if (!points.length) { el.replaceChildren(); return; }
  let [from, to] = o.dates ? o.dates.map(parseDay) : d3.extent(points, (p) => p.date);
  if (+from === +to) { from = d3.utcDay.offset(from, -1); to = d3.utcDay.offset(to, 1); }
  const x = d3.scaleUtc().domain([from, to]).range([m.left, width - m.right]);
  let [lo, hi] = d3.extent(points, (p) => p.v);
  // a ratio axis always spans at least −20% to +25% around its reference, so small wiggles
  // are not blown up
  if (o.reference) { lo = Math.min(lo, o.reference.value * (o.log ? 0.8 : 1)); hi = Math.max(hi, o.reference.value * (o.log ? 1.25 : 1)); }
  const y = (o.log ? d3.scaleLog().domain([lo / 1.06, hi * 1.06]) : d3.scaleLinear().domain([0, hi * 1.08]).nice(4)).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, o.label || "Scores by run");
  const span = hi / lo;
  const steps = span < 2.2 ? [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] : span < 8 ? [0.2, 0.33, 0.5, 0.67, 1, 1.5, 2, 3, 5] : [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
  const ticks = o.log ? steps.filter((v) => v >= y.domain()[0] && v <= y.domain()[1]) : y.ticks(4);
  for (const tick of ticks) {
    svg.append("line").attr("class", "grid-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(tick)).attr("y2", y(tick));
    svg.append("text").attr("x", m.left - 8).attr("y", y(tick)).attr("dy", "0.32em").attr("text-anchor", "end").text((o.tickFormat || format)(tick));
  }
  for (const tick of x.ticks(Math.max(2, Math.floor(width / 110)))) {
    svg.append("text").attr("x", x(tick)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text(fmt.day(tick));
  }
  for (const mark of o.marks || []) {
    const at = x(parseDay(mark));
    svg.append("line").attr("class", "mark-line").attr("x1", at).attr("x2", at).attr("y1", m.top).attr("y2", height - m.bottom);
  }
  if (o.reference) {
    svg.append("line").attr("class", "ref-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", y(o.reference.value)).attr("y2", y(o.reference.value));
    // which side of the rule is which, in the plot's corners
    if (o.reference.above) svg.append("text").attr("x", m.left + 6).attr("y", m.top + 10).text(o.reference.above);
    if (o.reference.below) svg.append("text").attr("x", m.left + 6).attr("y", height - m.bottom - 7).text(o.reference.below);
  }
  const line = d3.line().x((p) => x(p.date)).y((p) => y(p.v));
  for (const s of series) {
    const plain = !s.smooth.length;
    svg.append("path").datum(s.raw).attr("d", line).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", plain ? 1.8 : 1)
      .attr("opacity", plain ? 1 : 0.32).attr("stroke-dasharray", plain ? s.dash || null : null).attr("stroke-linejoin", "round");
    if (plain || s.raw.length <= 12) for (const p of s.raw) svg.append("circle").attr("cx", x(p.date)).attr("cy", y(p.v)).attr("r", plain ? 3 : 2).attr("fill", s.color).attr("opacity", plain ? 1 : 0.45);
    if (!plain) svg.append("path").datum(s.smooth).attr("d", line).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", 2.3)
      .attr("stroke-dasharray", s.dash || null).attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
  }
  const dates = [...new Set(points.map((p) => +p.date))].sort((a, b) => a - b).map((t) => new Date(t));
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top).attr("y2", height - m.bottom).style("display", "none");
  svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom).attr("fill", "transparent")
    .on("pointermove", (event) => {
      const [px] = d3.pointer(event);
      const date = d3.least(dates, (d) => Math.abs(x(d) - px));
      cross.style("display", null).attr("x1", x(date)).attr("x2", x(date));
      const at = (list) => list.find((p) => +p.date === +date)?.v;
      const rows = series.map((s) => ({ s, raw: at(s.raw), smooth: at(s.smooth) })).filter((r) => r.raw != null || r.smooth != null);
      showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, fmt.dow(date)),
        rows.map(({ s, raw, smooth }) => h("div", { class: "tt-row" }, h("span", { class: "key-line", style: { background: s.color } }),
          h("strong", {}, format(raw ?? smooth)), h("span", {}, s.label, raw != null && smooth != null ? ` (recent average ${format(smooth)})` : "")))));
    })
    .on("pointerleave", () => { cross.style("display", "none"); hideTooltip(); });
}

/** A glance in the task index: the last weeks of actual values, one ink line. */
export function sparkline(el, { truth, height = 34, width = 120 }) {
  const m = { top: 3, right: 3, bottom: 3, left: 3 };
  const points = truth.map((d) => ({ date: parseDay(d.date), value: d.value }));
  if (points.length < 2) { el.replaceChildren(); return; }
  const x = d3.scaleUtc().domain(d3.extent(points, (d) => d.date)).range([m.left, width - m.right]);
  const y = d3.scaleLinear().domain(d3.extent(points, (d) => d.value)).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, "Recent actual values");
  svg.attr("width", width).attr("height", height).style("width", `${width}px`);
  svg.append("path").datum(points).attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d.value)).curve(d3.curveMonotoneX))
    .attr("fill", "none").attr("stroke", "var(--ink-2)").attr("stroke-width", 1.5).attr("stroke-linejoin", "round");
  const last = points.at(-1);
  ringDot(svg, x(last.date), y(last.value), "var(--ink)", 2.5);
}

/** Actual values over the last months, with a tick for every run day; crosshair + tooltip. */
export function historyChart(el, { truth, runDays, unit, title, height = 230 }) {
  const width = Math.max(320, el.clientWidth || 640);
  const m = { top: 24, right: 14, bottom: 30, left: 50 };
  const points = truth.map((d) => ({ date: parseDay(d.date), value: d.value }));
  if (!points.length) { el.replaceChildren(h("div", { class: "note" }, "No actual values have been published yet.")); return; }
  const x = d3.scaleUtc().domain(d3.extent(points, (d) => d.date)).range([m.left, width - m.right]);
  const [lo, hi] = d3.extent(points, (d) => d.value);
  const y = d3.scaleLinear().domain([lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06]).nice(4).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, `${title}: actual values`);
  yGrid(svg, y, m.left, width - m.right, compact);
  svg.append("text").attr("x", m.left - 10).attr("y", 8).attr("text-anchor", "end").text(unit);
  svg.append("line").attr("class", "axis-line").attr("x1", m.left).attr("x2", width - m.right).attr("y1", height - m.bottom).attr("y2", height - m.bottom);
  for (const tick of x.ticks(width < 520 ? 4 : 7)) {
    svg.append("text").attr("x", x(tick)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text(fmt.day(tick));
  }
  const runs = new Set(runDays);
  for (const d of runDays.map(parseDay).filter((d) => d >= x.domain()[0])) {
    svg.append("line").attr("x1", x(d)).attr("x2", x(d)).attr("y1", height - m.bottom).attr("y2", height - m.bottom - 6)
      .attr("stroke", "var(--accent)").attr("stroke-width", 2).attr("stroke-linecap", "round");
  }
  svg.append("path").datum(points).attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d.value)).curve(d3.curveMonotoneX))
    .attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2).attr("stroke-linejoin", "round");
  const last = points.at(-1);
  ringDot(svg, x(last.date), y(last.value), "var(--ink)", 4);
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top).attr("y2", height - m.bottom).style("display", "none");
  const dot = svg.append("circle").attr("r", 4).attr("fill", "var(--ink)").attr("stroke", "var(--surface-1)").attr("stroke-width", 2).style("display", "none");
  svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom).attr("fill", "transparent")
    .on("pointermove", (event) => {
      const [px] = d3.pointer(event);
      const d = d3.least(points, (p) => Math.abs(x(p.date) - px));
      cross.style("display", null).attr("x1", x(d.date)).attr("x2", x(d.date));
      dot.style("display", null).attr("cx", x(d.date)).attr("cy", y(d.value));
      const iso = d3.utcFormat("%Y-%m-%d")(d.date);
      showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, fmt.long(d.date)),
        h("div", { class: "tt-row" }, h("strong", {}, `${fmt.value(d.value)} ${unit}`), h("span", {}, "first published")),
        runs.has(iso) ? h("div", { class: "tt-band" }, "run day: forecasts made") : null));
    })
    .on("pointerleave", () => { cross.style("display", "none"); dot.style("display", "none"); hideTooltip(); });
}

/** Each system's SQL at each horizon, with the seasonal naive forecast's as a dashed line. A
 * system's SQL on the leaderboard is the mean of its points, shown at the right; clicking a
 * horizon scores only it (`onPick`, with null for every horizon). */
export function horizonChart(el, { rows, naive, order, selected = null, onPick = null }) {
  const width = Math.max(340, el.clientWidth || 600);
  const height = 280;
  const m = { top: 22, right: 24, bottom: 40, left: 52 };
  const data = rows.filter((r) => system(r.system).kind !== "reference" && r.sql != null);
  const horizons = [...new Set([...rows, ...naive].map((r) => r.horizon))].sort((a, b) => a - b);
  const avg = "avg";
  const x = d3.scalePoint().domain([...horizons, avg]).range([m.left, width - m.right]).padding(0.45);
  const top = d3.max([...data, ...naive], (r) => r.sql) || 1;
  const y = d3.scaleLinear().domain([0, top * 1.1]).nice(4).range([height - m.bottom, m.top]);
  const svg = frame(el, width, height, "SQL by forecast horizon");
  yGrid(svg, y, m.left, width - m.right, d3.format(".2f"));
  const step = x.step();
  if (selected != null && horizons.includes(selected)) {
    svg.append("rect").attr("class", "pick-band").attr("x", x(selected) - step / 2).attr("width", step)
      .attr("y", m.top - 6).attr("height", height - m.bottom - m.top + 6);
  }
  // the average column, set apart by a rule
  svg.append("line").attr("class", "axis-line").attr("x1", x(avg) - step / 2).attr("x2", x(avg) - step / 2).attr("y1", m.top - 6).attr("y2", height - m.bottom);
  const label = (hz) => svg.append("text").attr("class", `hz-label${onPick ? " pickable" : ""}${hz === selected ? " on" : ""}`)
    .attr("x", x(hz)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text(`${hz}`)
    .on("click", onPick ? () => onPick(hz === selected ? null : hz) : null);
  horizons.forEach(label);
  svg.append("text").attr("class", "label-ink").attr("x", x(avg)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text("Mean");
  svg.append("text").attr("x", (x(horizons[0]) + x(horizons.at(-1))) / 2).attr("y", height - 4).attr("text-anchor", "middle").text("Forecast horizon (days ahead)");
  const line = d3.line().x((r) => x(r.horizon)).y((r) => y(r.sql));
  const mean = (points) => d3.mean(points, (p) => p.sql);
  if (naive.length) {
    svg.append("path").datum(naive).attr("d", line).attr("class", "naive-line");
    svg.append("circle").attr("cx", x(avg)).attr("cy", y(mean(naive))).attr("r", 3.5).attr("class", "naive-dot");
    svg.append("text").attr("class", "label-ink").attr("x", x(naive.at(-1).horizon)).attr("y", y(naive.at(-1).sql) - 8)
      .attr("text-anchor", "middle").text("Seasonal naive");
  }
  const bySystem = d3.group(data, (r) => r.system);
  for (const id of order.filter((s) => bySystem.has(s))) {
    const points = bySystem.get(id).sort((a, b) => a.horizon - b.horizon);
    svg.append("path").datum(points).attr("d", line).attr("fill", "none").attr("stroke", color(id)).attr("stroke-width", 2).attr("stroke-linejoin", "round");
    for (const p of points) ringDot(svg, x(p.horizon), y(p.sql), color(id));
    ringDot(svg, x(avg), y(mean(points)), color(id), 4.5);
  }
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.top).attr("y2", height - m.bottom).style("display", "none");
  svg.append("rect").attr("x", m.left).attr("y", 0).attr("width", width - m.left - m.right).attr("height", height - m.bottom).attr("fill", "transparent")
    .style("cursor", onPick ? "pointer" : null)
    .on("click", (event) => {
      if (!onPick) return;
      const [px] = d3.pointer(event);
      const hz = d3.least([...horizons, avg], (d) => Math.abs(x(d) - px));
      onPick(hz === avg || hz === selected ? null : hz);
    })
    .on("pointermove", (event) => {
      const [px] = d3.pointer(event);
      const hz = d3.least([...horizons, avg], (d) => Math.abs(x(d) - px));
      cross.style("display", null).attr("x1", x(hz)).attr("x2", x(hz));
      const at = (points) => (hz === avg ? mean(points) : points.find((r) => r.horizon === hz)?.sql);
      const items = order.filter((s) => bySystem.has(s)).map((s) => ({ id: s, v: at(bySystem.get(s)) })).filter((r) => r.v != null)
        .sort((a, b) => a.v - b.v);
      const reference = naive.length ? at(naive) : null;
      showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, hz === avg ? "Mean across horizons (the SQL in the table)" : `${hz} day${hz > 1 ? "s" : ""} ahead`),
        items.map((r) => h("div", { class: "tt-row" }, keyLine(r.id), h("strong", {}, fmt.ratio(r.v)), h("span", {}, system(r.id).label))),
        reference != null ? h("div", { class: "tt-row" }, h("span", { class: "key-line dashed" }), h("strong", {}, fmt.ratio(reference)), h("span", {}, "Seasonal naive")) : null));
    })
    .on("pointerleave", () => { cross.style("display", "none"); hideTooltip(); });
}

/**
 * One row per system on a shared MW axis for a single target date: the 80% interval, the
 * final median, and (for agents) the intermediate estimates it was built from. The actual
 * value is the vertical ink line. Values far off the axis get an edge arrow.
 */
export function anchorStrip(el, { rows, actual, unit = "MW" }) {
  const width = Math.max(560, el.clientWidth || 900);
  const rowHeight = 62;
  const m = { top: 34, right: 116, bottom: 30, left: 200 };
  const height = m.top + rows.length * rowHeight + m.bottom;
  const core = rows.filter((r) => system(r.system).kind !== "reference")
    .flatMap((r) => [r.point, ...(r.components || []).map((c) => c.value), ...(system(r.system).kind === "agent" && r.q10 != null ? [r.q10, r.q90] : [])]);
  const [lo, hi] = d3.extent([...core, actual].filter((v) => v != null));
  const x = d3.scaleLinear().domain([lo - 1500, hi + 1500]).range([m.left, width - m.right]);
  const [x0, x1] = x.range();
  const clampX = (v) => Math.max(x0, Math.min(x1, x(v)));
  const svg = frame(el, width, height, "Where each forecast for the focus date landed");
  const defs = svg.append("defs");
  defs.append("marker").attr("id", "arrow").attr("viewBox", "0 0 10 10").attr("refX", 9).attr("refY", 5)
    .attr("markerWidth", 7).attr("markerHeight", 7).attr("orient", "auto-start-reverse")
    .append("path").attr("d", "M0,0 L10,5 L0,10 z").attr("fill", "var(--ink-2)");

  for (const tick of x.ticks(6)) {
    svg.append("line").attr("class", "grid-line").attr("x1", x(tick)).attr("x2", x(tick)).attr("y1", m.top - 6).attr("y2", height - m.bottom);
    svg.append("text").attr("x", x(tick)).attr("y", height - m.bottom + 18).attr("text-anchor", "middle").text(compact(tick));
  }
  svg.append("line").attr("x1", x(actual)).attr("x2", x(actual)).attr("y1", m.top - 14).attr("y2", height - m.bottom)
    .attr("stroke", "var(--ink)").attr("stroke-width", 2);
  svg.append("text").attr("class", "label-ink").attr("x", x(actual)).attr("y", m.top - 20).attr("text-anchor", "middle")
    .style("font-weight", 600).text(`Actual ${fmt.value(actual)} ${unit}`);
  svg.append("text").attr("x", width - m.right + 16).attr("y", m.top - 20).text("miss (median)");

  rows.forEach((r, i) => {
    const y = m.top + i * rowHeight + 22;
    const g = svg.append("g");
    const c = color(r.system);
    g.append("line").attr("x1", m.left - 182).attr("x2", m.left - 168).attr("y1", y).attr("y2", y).attr("stroke", c).attr("stroke-width", 2);
    g.append("text").attr("class", "label-ink").attr("x", m.left - 162).attr("y", y).attr("dy", "0.32em").text(system(r.system).label);
    if (r.note) g.append("text").attr("x", m.left - 162).attr("y", y + 18).style("font-size", "11px").text(r.note);
    if (r.q10 != null) {
      g.append("line").attr("x1", clampX(r.q10)).attr("x2", clampX(r.q90)).attr("y1", y).attr("y2", y)
        .attr("stroke", c).attr("stroke-width", 8).attr("stroke-linecap", "round").attr("opacity", 0.22);
      if (x(r.q90) > x1) g.append("text").attr("x", x1 + 4).attr("y", y).attr("dy", "0.32em").style("font-size", "11px").text("→");
    }
    for (const comp of r.components || []) {
      if (Math.abs(x(comp.value) - x(r.point)) > 14) {
        g.append("line").attr("x1", x(comp.value)).attr("x2", x(r.point) + (comp.value > r.point ? 9 : -9)).attr("y1", y).attr("y2", y)
          .attr("stroke", "var(--ink-2)").attr("stroke-width", 1).attr("marker-end", "url(#arrow)");
      }
      g.append("circle").attr("cx", x(comp.value)).attr("cy", y).attr("r", 4 + 5 * (comp.weight ?? 0.5))
        .attr("fill", "var(--surface-1)").attr("stroke", c).attr("stroke-width", 2);
    }
    const off = r.point > x.domain()[1] || r.point < x.domain()[0];
    if (off) {
      g.append("text").attr("class", "label-ink").attr("x", x1).attr("y", y).attr("dy", "0.32em").attr("text-anchor", "end")
        .text(`${fmt.value(r.point)} →`);
    } else {
      g.append("circle").attr("cx", x(r.point)).attr("cy", y).attr("r", 6).attr("fill", c).attr("stroke", "var(--surface-1)").attr("stroke-width", 2);
    }
    g.append("text").attr("x", width - m.right + 16).attr("y", y).attr("dy", "0.32em").attr("class", "label-ink")
      .style("font-variant-numeric", "tabular-nums").text(fmt.value(Math.abs(r.point - actual)));
    g.append("rect").attr("x", 0).attr("y", y - rowHeight / 2 + 4).attr("width", width).attr("height", rowHeight - 8).attr("fill", "transparent")
      .on("pointermove", (event) => {
        const lines = [
          h("div", { class: "tt-row" }, keyLine(r.system), h("strong", {}, fmt.value(r.point)), h("span", {}, r.q10 != null ? "median" : "forecast")),
          r.q10 != null ? h("div", { class: "tt-band" }, `80% interval ${fmt.value(r.q10)} – ${fmt.value(r.q90)}`) : null,
          ...(r.components || []).map((comp) => h("div", { class: "tt-row" }, h("span", { class: "key-dot", style: { border: `2px solid ${c}`, background: "var(--surface-1)" } }),
            h("strong", {}, fmt.value(comp.value)), h("span", {}, comp.weight != null ? `${comp.label} · weight ${Math.round(comp.weight * 100)}%` : comp.label))),
          h("div", { class: "tt-band" }, `miss ${fmt.value(Math.abs(r.point - actual))} ${unit}`),
        ];
        showTooltip(event, h("div", {}, h("div", { class: "tt-title" }, system(r.system).label), lines));
      })
      .on("pointerleave", hideTooltip);
  });
}
