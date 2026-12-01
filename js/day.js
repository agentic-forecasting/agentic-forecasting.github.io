// One run of a task: every system's forecasts, the agents' sessions and the sources they saved.
import { fanChartWithLegend } from "./charts.js";
import { fileUrl, load, treeUrl } from "./data.js";
import { areaName, inMode } from "./task.js";
import {
  KINDS, KIND_GROUP, bySystem, dayLabel, duration, empty, fmt, h, host, keyLine, md, more, redraws, sectionHead,
  segmented, system, systemCell, timeIn,
} from "./util.js";

const MODES = [["live", "Live"], ["mock", "Offline replay"]];

function forecastTable(day, forecasts, unit) {
  const truth = new Map(day.truth.map((d) => [d.date, d.value]));
  const value = (f, d) => f.values.find((v) => v.target_date === d);
  const best = Object.fromEntries(day.target_dates.map((d) =>
    [d, d3.min(forecasts.filter((f) => system(f.system).kind !== "reference"), (f) => value(f, d)?.crps)]));
  const groups = d3.group(forecasts, (f) => system(f.system).kind);
  const cols = day.target_dates.length + 1;
  return h("div", { class: "table-wrap" }, h("table", {},
    h("thead", {}, h("tr", {}, h("th", {}, "System"),
      day.target_dates.map((d, i) => h("th", { class: "num" }, dayLabel(d, "dow"), h("span", { class: "cell-sub" }, `${i + 1} d`))))),
    h("tbody", {},
      KINDS.filter((k) => groups.has(k)).map((kind) => [
        h("tr", { class: "group" }, h("td", { colspan: cols }, KIND_GROUP[kind])),
        groups.get(kind).map((f) => h("tr", {},
          h("td", {}, systemCell(f.system),
            f.source?.status === "failed" ? h("span", { class: "cell-sub", title: f.source.error }, `Failed: ${f.source.error}`) : null,
            f.source?.warnings?.length ? h("span", { class: "cell-sub", title: f.source.warnings.join("; ") }, "Model warnings") : null,
            f.on_time ? null : h("span", { class: "cell-sub" }, "Late (not scored)")),
          day.target_dates.map((d) => {
            const v = value(f, d);
            if (!v) return h("td", { class: "num muted", title: truth.has(d) ? null : "Shown once the actual value is published" }, truth.has(d) ? "—" : "hidden");
            const band = v.quantiles ? `${fmt.value(v.quantiles["0.1"])}–${fmt.value(v.quantiles["0.9"])}` : "point forecast";
            return h("td", { class: `num${v.crps != null && v.crps === best[d] ? " best" : ""}`, title: v.crps != null ? `CRPS ${fmt.value(v.crps)} ${unit}` : null },
              fmt.value(v.point), h("span", { class: "cell-sub" }, v.crps != null ? `CRPS ${fmt.value(v.crps)}` : band));
          }))),
      ]),
      h("tr", { class: "group" }, h("td", { colspan: cols }, "Actual value")),
      h("tr", {}, h("td", {}, h("span", { class: "system-cell" }, h("span", { class: "key-line", style: { background: "var(--ink)" } }), "Actual")),
        day.target_dates.map((d) => h("td", { class: "num" }, truth.has(d) ? h("strong", {}, fmt.value(truth.get(d))) : h("span", { class: "muted" }, "not yet published")))))));
}

function agentRuns(t, day, tz) {
  const runs = day.forecasts.filter((f) => system(f.system).kind === "agent").sort((a, b) => a.mode.localeCompare(b.mode) || bySystem(a.system, b.system));
  if (!runs.length) return empty("No agents ran in this run.");
  const materials = d3.rollup(day.materials, (v) => v.length, (m) => m.system);
  return h("div", { class: "table-wrap" }, h("table", {},
    h("thead", {}, h("tr", {}, ["Agent", "Mode", "Submitted", "Duration", "Model calls", "Input tokens", "Cost", "Sources saved", "Trajectory"].map((c, i) =>
      h("th", { class: i >= 3 && i <= 7 ? "num" : null }, c)))),
    h("tbody", {}, runs.map((f) => {
      const s = f.source;
      const episode = s.episode ? `runs/${s.episode}` : null;
      return h("tr", {},
        h("td", {}, systemCell(f.system), h("span", { class: "cell-sub" }, `${s.harness || ""} ${s.harness_version || ""}`)),
        h("td", {}, h("span", { class: "tag" }, f.mode === "live" ? "Live" : "Replay")),
        h("td", {}, timeIn(f.submitted_at, tz), f.on_time ? null : h("span", { class: "cell-sub" }, "Late")),
        h("td", { class: "num" }, duration(s.agent_seconds)),
        h("td", { class: "num" }, s.model_calls != null ? fmt.int(s.model_calls) : "—"),
        h("td", { class: "num" }, s.input_tokens ? fmt.compact(s.input_tokens) : "—"),
        h("td", { class: "num", title: s.cost_usd == null ? "No list price is available for this model" : "Estimated by ALE from list prices" }, fmt.usd(s.cost_usd)),
        h("td", { class: "num" }, f.mode === "live" ? String(materials.get(f.system) || 0) : "—"),
        h("td", {}, episode
          ? h("span", { class: "chips" },
            h("a", { href: fileUrl(`${episode}/trajectory.json`), target: "_blank", rel: "noopener" }, "JSON ↓"),
            h("a", { href: treeUrl(episode), target: "_blank", rel: "noopener" }, "Episode ↗"))
          : h("span", { class: "muted" }, "—")));
    }))));
}

const MATERIALS_SHOWN = 6;

function materialsList(day) {
  if (!day.materials.length) return empty("No live agent saved any web sources in this run.");
  const item = (m) => h("div", { class: "material" },
    h("div", {}, h("div", { class: "path" }, m.path),
      h("a", { class: "host", href: m.source, target: "_blank", rel: "noopener noreferrer" }, host(m.source) || m.source)),
    h("div", { class: "secondary" }, m.note || ""));
  return h("div", { class: "materials" }, [...d3.group(day.materials, (m) => m.system)].sort(([a], [b]) => bySystem(a, b)).map(([id, rows]) =>
    h("div", { class: "material-group" },
      h("h4", {}, keyLine(id), system(id).label, h("span", { class: "note" }, `${rows.length} files, ${fmt.bytes(d3.sum(rows, (r) => r.bytes || 0))}`)),
      rows.slice(0, MATERIALS_SHOWN).map(item),
      rows.length > MATERIALS_SHOWN ? more(`${rows.length - MATERIALS_SHOWN} more files`, rows.slice(MATERIALS_SHOWN).map(item)) : null)));
}

export async function dayPage(app, index, id, date, params) {
  const [t, day] = await Promise.all([load(`tasks/${id}.json`), load(`tasks/${id}/${date}.json`)]);
  const s = t.spec;
  const tz = s.schedule.timezone;
  const { domain } = areaName(index, s.taxonomy);
  const days = t.run_days.map((d) => d.run_date).sort();
  const at = days.indexOf(date);
  const state = { mode: params.get("mode") === "mock" ? "mock" : "live", pick: {} };
  const resolved = day.target_dates.filter((d) => day.truth.some((v) => v.date === d)).length;
  const hasMock = day.forecasts.some((f) => f.mode === "mock");

  const step = (offset, text) => {
    const target = days[at + offset];
    return target ? h("a", { href: `#/t/${id}/${target}${state.mode === "mock" ? "?mode=mock" : ""}` }, text) : h("span", { class: "muted" }, text);
  };
  const header = h("header", { class: "page-head" },
    h("div", { class: "crumbs" }, h("a", { href: "#/tasks" }, "Tasks"), "›",
      domain ? h("a", { href: `#/tasks?area=${domain.id}` }, domain.name) : null, domain ? "›" : null,
      h("a", { href: `#/t/${id}` }, s.title), "›", h("span", {}, "Run")),
    h("h1", {}, dayLabel(date, "long")),
    h("div", { class: "facts" }, step(-1, "← Previous run"), step(1, "Next run →")),
    h("div", { class: "run-grid" },
      [["Deadline", timeIn(day.cutoff, tz)], ["Curated input $X_d$ recorded", timeIn(day.snapshot_at, tz)],
        ["Latest actual value", dayLabel(day.last_observed, "dow")], ["Actual values published", `${resolved} of ${day.target_dates.length} target dates`],
        ["Given to agents", "The task instruction and internet access"]]
        .map(([l, v]) => h("div", {}, h("div", { class: "l" }, md(l)), h("div", { class: "v" }, md(v))))));

  const body = h("div");
  function render() {
    redraws.length = 0;
    history.replaceState(null, "", `#/t/${id}/${date}${state.mode === "mock" ? "?mode=mock" : ""}`);
    const forecasts = inMode(day.forecasts, state.mode);
    const chart = h("div", { class: "chart" });
    const legend = h("div", { class: "legend", role: "group", "aria-label": "Systems" });
    const draw = fanChartWithLegend(chart, legend,
      { title: s.title, unit: s.unit, runDate: date, truth: day.truth, forecasts, lookback: 21 }, state.pick);
    redraws.push(draw);
    body.replaceChildren(
      h("section", { class: "section" },
        sectionHead("forecasts", "Forecasts", state.mode === "live"
          ? "Agents and foundation models submit their forecasts before the deadline; the official forecast is the first issue published after it. Forecasts for a target date are shown once its actual value has been published. Click a system to highlight it with its 10–90% and 30–70% prediction intervals, and click again to show all."
          : "Agents repeating the run offline, using only the archived sources, shown with the live foundation-model and official forecasts.",
        hasMock ? segmented(MODES, state.mode, (m) => { state.mode = m; render(); }, "Mode") : null),
        forecasts.length
          ? [h("div", { class: "card" }, legend, chart),
            h("div", { class: "card" }, h("div", { class: "card-title" }, `Median forecast (${s.unit}), with its 10–90% interval or, once the actual value is published, its CRPS`), forecastTable(day, forecasts, s.unit))]
          : empty("No forecasts in this mode.")),
      h("section", { class: "section" },
        sectionHead("agent-runs", "Agent sessions", "Each agent session is an ALE episode. Its full trajectory and records are available in the public results dataset."),
        h("div", { class: "card" }, agentRuns(t, day, tz))),
      h("section", { class: "section" },
        sectionHead("materials", "Saved sources", "Files that the live agents saved from the web, each with its source URL. Together they form the archive used for the offline replay of this run."),
        h("div", { class: "card" }, materialsList(day))),
      h("section", { class: "section" },
        sectionHead("x", md("Curated input $X_d$"), "The curated input for this run, given only to the foundation models and statistical models."),
        h("div", { class: "card downloads" }, day.x_files.map((name) =>
          h("a", { href: fileUrl(`runs/${id}/${date}/x/${name}`), target: "_blank", rel: "noopener" }, `${name} ↓`)))));
    redraws.forEach((d) => d());
  }
  app.replaceChildren(header, body);
  render();
}
