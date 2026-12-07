// Tasks: every task as a card (its recent values, what it forecasts, its official forecast and
// the best of each kind of system so far), filtered by domain, run interval and the taxonomy's
// attributes; below, the taxonomy's coverage, where empty areas are gaps.
import { sparkline } from "./charts.js";
import { color, dayLabel, empty, h, logo, rankBadge, redraws, running, sectionHead, segmented, system } from "./util.js";

const leafKey = (domain, leaf) => `${domain}/${leaf}`;
const official = (t) => Boolean(t.baseline) && !/no-change/i.test(t.baseline);
const runs = (t) => (t.schedule.every_days === 1 ? "daily" : t.schedule.every_days === 7 ? "weekly" : `every ${t.schedule.every_days} days`);
const capital = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
/** "1–7 days ahead" for consecutive horizons, "3, 10, 17, 24 days ahead" otherwise. */
function ahead(hs) {
  const sorted = [...hs].sort((a, b) => a - b);
  const run = sorted.every((v, i) => !i || v === sorted[i - 1] + 1);
  const text = sorted.length === 1 ? `${sorted[0]}` : run ? `${sorted[0]}–${sorted.at(-1)}` : sorted.join(", ");
  return `${text} day${sorted.length === 1 && sorted[0] === 1 ? "" : "s"} ahead`;
}

/** The best live row of each kind on a task's default leaderboard, still run, ranked best
 * first (lowest SQL, so highest skill score). */
function bests(t) {
  const rows = t.leaderboard.filter((r) => running(r) && r.sql != null);
  const best = (keep) => rows.filter(keep).sort((a, b) => a.sql - b.sql)[0];
  const kind = (k) => (r) => system(r.system).kind === k;
  return [
    ["Agent", best(kind("agent"))],
    ["TSFM", best(kind("tsfm"))],
    ["Official", best(kind("expert"))],
    ["No change", best((r) => kind("reference")(r) && r.system !== "seasonal-naive")],
    ["Statistical", best(kind("statistical"))],
  ].filter(([, r]) => r).sort((a, b) => a[1].sql - b[1].sql);
}
/** The best agent's SQL over the best other system's: below 1, an agent leads. */
function edge(t) {
  const lines = bests(t);
  const agent = lines.find(([k]) => k === "Agent")?.[1];
  const others = lines.filter(([k]) => k !== "Agent").map(([, r]) => r.sql);
  return agent && others.length ? agent.sql / Math.min(...others) : null;
}

function standings(t) {
  const lines = bests(t);
  if (!lines.length) {
    return h("div", { class: "tcard-none" }, t.live_since ? "Scores appear once the first actual values are published." : `Starts on ${dayLabel(t.next_run?.slice(0, 10))}.`);
  }
  const top = Math.min(...lines.map(([, r]) => r.sql));
  const pct = (v) => (v == null ? "—" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(0)}%`);
  return h("div", { class: "tcard-board", title: "The best system of each type on live forecasts, compared on the forecasts they have in common. Skill score: the percentage by which the error is lower than that of the seasonal naive baseline (0% matches the baseline)." },
    lines.map(([label, r], i) => h("div", { class: `tcard-row${r.sql === top ? " top" : ""}` },
      h("span", { class: "n" }, rankBadge(i + 1)),
      h("span", { class: "k" }, label),
      logo(r.system),
      h("span", { class: "bar-track" }, r.skill_score > 0
        ? h("span", { class: "bar-fill", style: { width: `${Math.min(r.skill_score, 100)}%`, background: color(r.system) } })
        : h("span", { class: "bar-fill neg", style: { width: `${Math.min(-r.skill_score, 25)}%` } })),
      h("span", { class: "v" }, pct(r.skill_score)))));
}

export function tasksPage(app, index, params) {
  const { taxonomy, tasks } = index;
  const domains = taxonomy.domains;
  const drivers = taxonomy.facets?.driver || {};
  const leaves = domains.flatMap((d) => d.leaves.map((l) => ({ ...l, domain: d, key: leafKey(d.id, l.id) })));
  const leafCount = d3.rollup(tasks, (v) => v.length, (t) => t.taxonomy);
  const domainOf = (t) => domains.find((d) => d.id === t.taxonomy?.split("/")[0]);
  const leafOf = (t) => leaves.find((l) => l.key === t.taxonomy);
  const expertOf = (t) => index.systems.find((s) => s.kind === "expert" && s.label === t.baseline)?.id;
  const covered = leaves.filter((l) => leafCount.get(l.key));
  const state = {
    area: params.get("area") || "", q: params.get("q") || "", run: params.get("run") || "", official: params.get("official") || "",
    driver: params.get("driver") || "", tradable: params.get("tradable") || "", sort: params.get("sort") || "domain",
  };

  const controls = h("div", { class: "task-controls" });
  const results = h("div", { class: "task-results" });
  const save = () => {
    const query = new URLSearchParams(Object.entries(state).filter(([key, v]) => v && !(key === "sort" && v === "domain")));
    history.replaceState(null, "", `#/tasks${query.size ? `?${query}` : ""}`);
  };
  const set = (key, value) => { state[key] = value; save(); render(); };

  function matches(t) {
    if (state.area && !(t.taxonomy === state.area || t.taxonomy?.startsWith(`${state.area}/`))) return false;
    if (state.run && runs(t) !== state.run) return false;
    if (state.official && !official(t)) return false;
    if (state.driver && t.driver !== state.driver) return false;
    if (state.tradable && String(Boolean(t.tradable)) !== state.tradable) return false;
    const q = state.q.trim().toLowerCase();
    return !q || [t.title, t.question, t.summary, t.region, leafOf(t)?.name, domainOf(t)?.name].some((s) => s?.toLowerCase().includes(q));
  }

  function card(t) {
    const spark = h("div", { class: "chart tcard-spark" });
    redraws.push(() => sparkline(spark, { truth: t.truth.slice(-90), width: Math.max(160, spark.clientWidth || 260), height: 46 }));
    return h("a", { class: "tcard", href: `#/t/${t.id}` },
      h("div", { class: "tcard-top" }, h("span", { class: "eyebrow" }, leafOf(t)?.name || "Unclassified"), h("span", { class: "tcard-run" }, capital(runs(t)))),
      h("strong", { class: "tcard-title" }, t.title),
      h("p", { class: "tcard-q" }, t.question),
      spark,
      h("div", { class: "tcard-meta" }, h("span", {}, t.unit), h("span", {}, ahead(t.horizons)), h("span", { class: "tcard-region", title: t.region }, t.region)),
      h("div", { class: "tcard-official" }, official(t)
        ? [logo(expertOf(t) || "expert"), h("span", {}, "Official forecast: ", h("strong", {}, t.baseline))]
        : h("span", { class: "muted" }, t.tradable ? "Market price, compared with a no-change forecast" : "No official forecast")),
      standings(t));
  }

  function renderControls() {
    const search = h("input", { class: "search", type: "search", placeholder: "Search tasks", value: state.q, "aria-label": "Search tasks" });
    search.addEventListener("input", () => { state.q = search.value; save(); renderResults(); });
    const domainCount = d3.rollup(tasks, (v) => v.length, (t) => domainOf(t)?.id);
    const chosenDomain = state.area.split("/")[0];
    const leaf = leaves.find((l) => l.key === state.area);
    const chip = (key, value, text) => h("button", { type: "button", class: "chip", "aria-pressed": String(state[key] === value),
      onclick: () => set(key, state[key] === value ? "" : value) }, text);
    const driver = h("select", { class: "select", "aria-label": "Main driver", onchange: () => set("driver", driver.value) },
      h("option", { value: "" }, "Any main driver"), Object.entries(drivers).map(([id, text]) => h("option", { value: id, selected: state.driver === id }, text)));
    controls.replaceChildren(
      h("div", { class: "task-controls-row" }, search,
        h("div", { class: "bar-group" }, h("span", { class: "facet-label" }, "Sort"),
          segmented([["domain", "By domain"], ["days", "Most runs"], ["edge", "Largest agent lead"]], state.sort, (v) => set("sort", v), "Sort tasks"))),
      h("div", { class: "chips domain-chips" },
        h("button", { type: "button", class: "chip", "aria-pressed": String(!state.area), onclick: () => set("area", "") }, "All ", h("span", { class: "count" }, String(tasks.length))),
        domains.filter((d) => domainCount.get(d.id)).map((d) => h("button", { type: "button", class: "chip", "aria-pressed": String(chosenDomain === d.id),
          onclick: () => set("area", state.area === d.id ? "" : d.id) }, d.name, " ", h("span", { class: "count" }, String(domainCount.get(d.id))))),
        leaf ? h("button", { type: "button", class: "chip area-chip", onclick: () => set("area", leaf.domain.id), title: "Show the whole domain" }, `Area: ${leaf.name} ✕`) : null),
      h("div", { class: "chips filter-chips" },
        chip("run", "daily", "Daily"), chip("run", "weekly", "Weekly"), chip("official", "1", "Has an official forecast"),
        chip("tradable", "true", "Market prices"), Object.keys(drivers).length ? driver : null));
  }

  function renderResults() {
    redraws.length = 0;
    const shown = tasks.filter(matches);
    const leaf = leaves.find((l) => l.key === state.area);
    if (!shown.length) {
      results.replaceChildren(leaf && !leafCount.get(leaf.key)
        ? h("div", { class: "gap-card" }, h("h4", {}, `No tasks in ${leaf.domain.name} › ${leaf.name} yet`),
          h("p", { class: "secondary small" }, `Candidate series: ${leaf.examples.join("; ")}.`))
        : empty("No tasks match these filters."));
      return;
    }
    const byDomain = (a, b) => domains.indexOf(domainOf(a)) - domains.indexOf(domainOf(b)) || a.title.localeCompare(b.title);
    const grid = (list) => h("div", { class: "tcard-grid" }, list.map(card));
    if (state.sort === "domain") {
      const groups = d3.groups([...shown].sort(byDomain), (t) => domainOf(t));
      results.replaceChildren(...groups.map(([d, list]) => h("div", { class: "tgroup" },
        h("div", { class: "tgroup-head" }, h("h2", {}, d ? h("a", { href: `#/d/${d.id}`, title: "View the domain leaderboard" }, d.name) : "Unclassified"),
          h("span", { class: "note" }, `${list.length} task${list.length > 1 ? "s" : ""}${d ? `, covering ${d.leaves.filter((l) => leafCount.get(leafKey(d.id, l.id))).length} of ${d.leaves.length} areas` : ""}`)),
        grid(list))));
    } else {
      const key = state.sort === "days" ? (t) => -t.run_days : (t) => edge(t) ?? Infinity;
      results.replaceChildren(
        state.sort === "edge" ? h("p", { class: "note sort-note" }, "Sorted by the ratio of the best agent's SQL to the best other system's SQL, lowest first. Tasks where agents lead by the most come first; tasks without both come last.") : null,
        grid([...shown].sort((a, b) => key(a) - key(b) || byDomain(a, b))));
    }
    redraws.forEach((draw) => draw());
  }

  function render() {
    renderControls();
    renderResults();
  }

  const browser = h("section", { class: "section task-browser" }, controls, results);
  const coverage = h("section", { class: "section" },
    sectionHead("coverage", "Coverage", "The areas of the taxonomy, by domain. An area without a task is a gap: hover over it to see candidate series, or click any area to list its tasks."),
    h("div", { class: "card cov" }, domains.map((d) => h("div", { class: "cov-row" },
      h("div", { class: "cov-name" }, h("strong", {}, d.name),
        h("span", { class: "note" }, `${d.leaves.filter((l) => leafCount.get(leafKey(d.id, l.id))).length} of ${d.leaves.length}`)),
      h("div", { class: "cov-pills" }, d.leaves.map((l) => {
        const key = leafKey(d.id, l.id), n = leafCount.get(key) || 0;
        return h("button", { type: "button", class: `cov-pill${n ? "" : " gap"}`, title: n ? `${n} task${n > 1 ? "s" : ""}` : `No tasks yet. Candidate series: ${l.examples.join("; ")}`,
          onclick: () => { set("area", key); browser.scrollIntoView({ behavior: "smooth", block: "start" }); } },
        l.name, n ? h("span", { class: "count" }, String(n)) : null);
      }))))));

  app.replaceChildren(
    h("header", { class: "page-head" },
      h("span", { class: "eyebrow" }, "Tasks"),
      h("h1", {}, "Forecasting tasks"),
      h("p", { class: "lead" }, `${tasks.length} contextual time series across ${new Set(tasks.map((t) => domainOf(t)?.id)).size} domains of the economy and society: real-world series whose future depends on events beyond their own history. Each is scored against the first value published by its source. ${tasks.filter(official).length} tasks have an official forecast for comparison.`),
      h("div", { class: "stats" },
        [[tasks.length, "tasks"], [d3.sum(tasks, (t) => t.run_days), "runs"], [tasks.filter(official).length, "with an official forecast"],
          [`${covered.length} / ${leaves.length}`, "areas covered"]]
          .map(([v, l]) => h("div", { class: "stat" }, h("div", { class: "v" }, String(v)), h("div", { class: "l" }, l))))),
    browser,
    coverage);
  render();
}
