// DOM, formatting and color helpers, and components several pages share.
// Data strings only ever enter the DOM as text nodes.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "style" && typeof value === "object") {
      // custom properties (--name) only take effect through setProperty
      for (const [name, v] of Object.entries(value)) {
        if (name.startsWith("--")) el.style.setProperty(name, v);
        else if (v != null) el.style[name] = v;
      }
    }
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

// Chart renderers re-run on resize and theme changes; pages register them here.
export const redraws = [];

export const parseDay = d3.utcParse("%Y-%m-%d");
export const fmt = {
  int: d3.format(",.0f"),
  ratio: (v) => (v == null ? "—" : d3.format(".3f")(v)),
  pct: (v) => (v == null ? "—" : d3.format(".0%")(v)),
  // whole numbers for large targets (MW), two decimals for small ones (river stage, AQHI)
  value: (v) => (v == null ? "—" : d3.format(Math.abs(v) < 100 ? ",.2f" : ",.0f")(v)),
  compact: (v) => (v == null ? "—" : d3.format(".3~s")(v).replace("G", "B")),
  bytes: (v) => (v == null ? "—" : `${d3.format(".2~s")(v)}B`),
  usd: (v) => (v == null ? "—" : `$${d3.format(".2f")(v)}`),
  day: d3.utcFormat("%b %-d"),
  dow: d3.utcFormat("%a %b %-d"),
  long: d3.utcFormat("%a, %b %-d, %Y"),
};
export const dayLabel = (iso, style = "day") => (iso ? fmt[style](parseDay(iso)) : "—");

export function timeIn(iso, timeZone, withDate = false) {
  if (!iso) return "—";
  const options = { timeZone, hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" };
  if (withDate) Object.assign(options, { weekday: "short", month: "short", day: "numeric" });
  return new Intl.DateTimeFormat("en-US", options).format(new Date(iso));
}

export function duration(seconds) {
  if (seconds == null) return "—";
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function host(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

// Color follows the system, never its rank: an agent takes its harness's slot, so a new model
// keeps the color and the one it replaced is drawn faded; fixed slots for the TSFMs, stable
// spill-over slots for new ones, one dark neutral for all statistical baselines, and
// recessive gray for the seasonal-naive reference. Chronos-2 and Chronos-3 both run;
// keep Chronos-3's existing slots and give Chronos-2 distinct slots.
// ponytail: one slot per harness; give agents their own slots if one harness runs two models.
const HARNESS_SLOTS = { "codex-cli-": 1, "claude-code-": 2 };
const SLOTS = {
  "chronos-3": 3,
  "chronos-3-univariate": 4,
  "chronos-3-expert": 6,
  "chronos-2": 11,
  "chronos-2-univariate": 12,
  "timesfm-3": 5,
  "chronos-2-expert": 13,
  "timesfm-3-expert": 8,
  agcrn: 9,
  "agcrn-expert": 10,
};
const SPARE = [6, 8];
let systemIndex = new Map();
export function setSystems(systems) {
  systemIndex = new Map(systems.map((s) => [s.id, s]));
  let spare = 0;
  for (const s of systems) {
    // an agent no longer run says so wherever it is named; every page render calls this
    s.baseLabel ??= s.label;
    s.label = s.stopped ? `${s.baseLabel} (retired after ${dayLabel(s.stopped)})` : s.baseLabel;
    if (s.id in SLOTS || ["reference", "expert", "statistical"].includes(s.kind)) continue;
    const harness = s.kind === "agent" && Object.keys(HARNESS_SLOTS).find((p) => s.id.startsWith(p));
    // a continual agent, of either arm, takes its fresh twin's slot: the same agent, carrying on
    const twin = s.id.replace(/-continual$/, "");
    SLOTS[s.id] = harness ? HARNESS_SLOTS[harness] : twin in SLOTS ? SLOTS[twin] : SPARE[spare++ % SPARE.length];
  }
}
export const system = (id) => systemIndex.get(id) || { id, kind: "agent", label: id, description: "" };
// every task's expert forecast shares one slot; a task page shows only its own
export const color = (id) => {
  const kind = system(id).kind;
  if (kind === "reference") return "var(--muted)";
  if (kind === "statistical") return "var(--ink-2)";
  const series = `var(--series-${kind === "expert" ? 7 : SLOTS[id] || 8})`;
  return system(id).stopped ? `color-mix(in srgb, ${series} 35%, var(--surface-1))` : series;
};
export const running = (r) => !system(r.system).stopped;

export const KINDS = ["agent", "fagent", "tsfm", "graph", "expert", "statistical", "reference"];
export const KIND_GROUP = { agent: "AI agents", fagent: "Forecasting agents", expert: "Official forecast", tsfm: "Foundation models", graph: "Graph models", statistical: "Statistical models", reference: "Naive baselines" };
export const KIND_LABEL = { agent: "AI agent", fagent: "Forecasting agent", expert: "Official forecast", tsfm: "Foundation model", graph: "Graph model", statistical: "Statistical model", reference: "Naive baseline" };
// each kind as it reads inside a sentence
const KIND_NOUN = { agent: "AI agents", fagent: "forecasting agents", expert: "the official forecast", tsfm: "foundation models", graph: "graph models", statistical: "statistical models", reference: "naive baselines" };
export const bySystem = (a, b) =>
  KINDS.indexOf(system(a).kind) - KINDS.indexOf(system(b).kind) || system(a).label.localeCompare(system(b).label);

export const keyLine = (id) => h("span", { class: "key-line", style: { background: color(id) } });

// Who makes each system, drawn as its logo in the system's color (img/logos/SOURCE.md); the
// kinds no company makes get a glyph. An agent is shown by its model's maker.
const ORGS = [
  [/^claude-code-/, "anthropic", "Anthropic"],
  [/^codex-cli-/, "openai", "OpenAI"],
  [/^(moirai-agent|timeclaw|timecopilot)-gpt-/, "openai", "OpenAI"],
  [/deepseek/, "deepseek", "DeepSeek"],
  [/^chronos-/, "aws", "Amazon"],
  [/^timesfm-/, "google", "Google"],
  [/^timestral-/, "mistral", "Mistral"],
  [/^toto-/, "datadog", "Datadog"],
  [/^flowstate-/, "ibm", "IBM"],
  [/^antigravity-/, "google", "Google"],
];
/** Whether the maker of system `id` has a logo here (others get a kind glyph). */
export const hasLogo = (id) => ORGS.some(([pattern]) => pattern.test(id));

// Brand marks in their own colors, where the site introduces a system rather than plots it (the
// overview's lineup, the methods page's cards). Colored files are shown as they are; one-color
// marks are tinted with the brand's color, or with the text color for black marks so that they
// show in the dark theme. Charts and tables keep logo(), tinted with the system's series color.
// [pattern, file, colored, tint, name]
const BRANDS = [
  [/^codex-cli-/, "codex-color", true, null, "OpenAI Codex"],
  [/^claude-code-/, "claudecode-color", true, null, "Anthropic Claude Code"],
  [/^antigravity-/, "antigravity-color", true, null, "Google Antigravity"],
  [/^grok-build-/, "grok", false, "var(--ink)", "xAI Grok"],
  [/^kimi-code-/, "kimi-color", true, "invert-dark", "Moonshot AI Kimi"],
  [/^qwen-code-/, "qwen-color", true, null, "Alibaba Qwen"],
  [/^muse-code-/, "muse-color", true, null, "Meta Muse"],
  [/^openclaw-/, "openclaw-color", true, null, "OpenClaw"],
  [/^dsh-/, "deepseek", false, "#4D6BFE", "DeepSeek Harness"],
  [/^chronos-/, "aws", false, "#FF9900", "Amazon"],
  [/^timesfm-/, "google-color", true, null, "Google"],
  [/^timestral-/, "mistral-color", true, null, "Mistral AI"],
  [/^toto-/, "datadog", false, "#632CA6", "Datadog"],
  [/^flowstate-/, "ibm", false, "#0F62FE", "IBM"],
  // makers with no mark in an icon package: their own avatar on Hugging Face (GitHub for
  // TimeCopilot), loaded from there so that git keeps holding text only
  [/^t0-/, "https://cdn-avatars.huggingface.co/v1/production/uploads/625532b14f5d4ddfc7127b8b/xsAgxKqB2HNB-jbJgtar5.png", true, null, "The Forecasting Company"],
  [/^tirex-/, "https://cdn-avatars.huggingface.co/v1/production/uploads/66f678966b0e782fa33ddc48/WzsXXOLDIUtJFRfBqPA5_.png", true, null, "NXAI"],
  [/^simons-/, "https://cdn-avatars.huggingface.co/v1/production/uploads/63e8882e4577a86987ad91c2/tCn3y-aJJgdGIO4XZ4USb.png", true, null, "Abel AI"],
  [/^ci-proto/, "https://cdn-avatars.huggingface.co/v1/production/uploads/66b60e1071fdc534d83501a4/vtxortTLaAS2sCTj5azbU.jpeg", true, null, "Continuous Intelligence"],
  [/^timeh2o-/, "https://cdn-avatars.huggingface.co/v1/production/uploads/1673570796144-63c0a91f7f52541dfc7c831b.png", true, null, "H2O.ai"],
  [/^chakrats-/, "https://cdn-avatars.huggingface.co/v1/production/uploads/6a890c93ff5bf6a4e1a15841/zsab20FsdwmVdOmUmsu9_.png", true, null, "YHat Labs"],
  [/^moirai-agent/, "https://cdn-avatars.huggingface.co/v1/production/uploads/1602756670970-noauth.jpeg", true, null, "Salesforce AI Research"],
  [/^timecopilot/, "https://avatars.githubusercontent.com/u/243436194?v=4", true, null, "TimeCopilot"],
  [/^timeclaw/, "https://avatars.githubusercontent.com/u/188271020?v=4", true, null, "iDEA-iSAIL Lab, University of Illinois"],
];
/** A system's brand mark in its own colors; a kind glyph in the text color when there is none. */
export function brandIcon(id, kind = system(id).kind) {
  const hit = BRANDS.find(([pattern]) => pattern.test(id));
  // a colored mark drawn in black (Kimi) is inverted in the dark theme (styles.css)
  if (hit?.[2]) {
    const remote = hit[1].startsWith("https://");
    return h("img", { class: `logo brand${remote ? " avatar" : ""}${hit[3] === "invert-dark" ? " invert-dark" : ""}`, src: remote ? hit[1] : `img/logos/${hit[1]}.svg`, alt: "", title: hit[4], loading: "lazy", referrerpolicy: "no-referrer" });
  }
  const [file, name] = hit ? [hit[1], hit[4]] : GLYPHS[kind] || GLYPHS.tsfm;
  const mask = `url(img/logos/${file}.svg)`;
  return h("span", { class: "logo", "aria-hidden": "true", title: name, style: { background: hit?.[3] || "var(--ink-2)", maskImage: mask, webkitMaskImage: mask } });
}
// a foundation model whose maker has no logo here (t0-gamma, TiRex-2, Simons, ci-proto,
// TimeH2O, ChakraTS) gets the TSFM glyph
const GLYPHS = { tsfm: ["tsfm", "Foundation model"], graph: ["graph", "Graph model"], statistical: ["stats", "Statistical model"], expert: ["official", "Official forecast"], reference: ["naive", "Naive baseline"] };
export function org(id) {
  const hit = ORGS.find(([pattern]) => pattern.test(id));
  const [file, name] = hit ? hit.slice(1) : GLYPHS[system(id).kind] || GLYPHS.statistical;
  return { file, name };
}
export function logo(id, tint = color(id)) {
  const mask = `url(img/logos/${org(id).file}.svg)`;
  return h("span", { class: "logo", "aria-hidden": "true", title: org(id).name, style: { background: tint, maskImage: mask, webkitMaskImage: mask } });
}
/** Where a system's configuration is described: its card on the methods page. A continual
 * agent is its fresh agent's configuration run another way, so it shares that card. */
export const systemHref = (id) => (system(id).kind === "expert" ? "#/methods?at=kind-expert"
  : `#/methods?at=sys-${id.replace(/-continual$/, "")}`);
export const systemCell = (id, { link = false } = {}) => h("span", { class: "system-cell", title: system(id).description },
  logo(id), link ? h("a", { class: "sys-link", href: systemHref(id), title: "View this system's configuration" }, system(id).label) : system(id).label);

export function segmented(options, current, onChange, label) {
  return h("div", { class: "segmented", role: "group", "aria-label": label },
    options.map(([value, text]) =>
      h("button", { type: "button", "aria-pressed": String(value === current), onclick: () => onChange(value) }, text)));
}

export function sectionHead(id, title, text, ...extra) {
  return h("div", { class: "section-head", id }, h("div", {}, h("h2", {}, title), text ? h("p", {}, text) : null), ...extra);
}

export const empty = (text) => h("div", { class: "empty" }, text);

/** Text whose $…$ spans are inline TeX, e.g. md("frozen as $X_d$"); for h() children. */
export const md = (text) => text.split(/\$([^$]+)\$/).map((part, i) => (i % 2 ? tex(part) : part));

/** TeX typeset by KaTeX when it loaded, else the source in a code span. Every source is the
 * site's own, so \htmlClass{t-est}{…} may color a term (styles.css, .t-*). */
export function tex(source, display = false) {
  const el = h(display ? "div" : "span", { class: display ? "tex-display" : "tex" });
  if (window.katex) window.katex.render(source, el, { displayMode: display, throwOnError: false, output: "html",
    trust: (context) => context.command === "\\htmlClass" });
  else el.append(h("code", {}, source));
  return el;
}

export function more(label, ...body) {
  return h("details", { class: "more" }, h("summary", {}, label), h("div", { class: "body" }, ...body));
}

export function sourceLink(source) {
  return source?.url
    ? h("a", { href: source.url, target: "_blank", rel: "noopener" }, source.name || host(source.url))
    : source?.name || "—";
}

/** A skill score as a bar from 0% (the seasonal naive forecast) toward 100% (no error); a
 * negative score, worse than the seasonal naive forecast, is a short red bar to the left. */
export function skillBar(value, id) {
  if (value == null) return h("span", { class: "muted" }, "—");
  const width = Math.min(Math.abs(value), 100);
  return h("div", { class: "skill-cell" },
    h("div", { class: "skill-track" },
      h("div", { class: "skill-neg" }, value < 0 ? h("div", { class: "bar-fill neg", style: { width: `${Math.min(width * 4, 100)}%` } }) : null),
      h("div", { class: "skill-pos" }, value > 0 ? h("div", { class: "bar-fill", style: { width: `${width}%`, background: color(id) } }) : null)),
    h("span", { class: "bar-value" }, `${value > 0 ? "" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`));
}

/** The share of actual values inside the 10–90% prediction interval, on a track whose tick
 * marks the 80% a calibrated forecast covers. */
function coverage(value) {
  if (value == null) return h("span", { class: "muted small", title: "A point forecast has no prediction interval" }, "n/a");
  return h("span", { class: "pic", title: "Share of actual values inside the 80% prediction interval. A well-calibrated forecast scores close to 80%." },
    h("span", { class: "pic-track" },
      h("span", { class: "bar-tick", style: { left: "80%" } }),
      h("span", { class: "pic-dot", style: { left: `${value * 100}%` } })),
    fmt.pct(value));
}

/** One toggle per kind of system among `ids`: it adds the systems of that kind still run (a
 * stopped one shares few pairs with newer ones; its own box adds it) and removes all of them. */
export function kindToggles(ids, selection, set) {
  const kinds = KINDS.map((kind) => [kind, ids.filter((id) => system(id).kind === kind && !system(id).stopped)])
    .filter(([, members]) => members.length);
  const toggle = ([kind, members]) => {
    const on = members.filter((id) => selection.includes(id)).length;
    const all = on === members.length;
    return h("button", { type: "button", class: "kind-toggle", "aria-pressed": all ? "true" : on ? "mixed" : "false",
      title: all ? `Remove ${KIND_NOUN[kind]} from the comparison` : `Add ${KIND_NOUN[kind]} to the comparison`,
      onclick: () => set(all ? selection.filter((id) => system(id).kind !== kind) : [...new Set([...selection, ...members])]) },
      KIND_GROUP[kind], h("span", { class: "count" }, `${on}/${members.length}`));
  };
  return h("div", { class: "bar-group" }, h("span", { class: "facet-label" }, "Compare"), h("div", { class: "kind-toggles" }, kinds.map(toggle)));
}

// The columns of a task's leaderboard, in groups. Each horizon counts equally in every one
// (af.metrics.task_scores). `better`: lower, higher, or nearest 80% for coverage.
export const METRIC_GROUPS = [
  { id: "overall", label: "Overall" },
  { id: "calibration", label: "Calibration" },
  { id: "point", label: "Median" },
  { id: "units", label: "In the unit of the series" },
];
export const METRICS = [
  { key: "skill_score", group: "overall", label: "Skill score", better: "higher",
    tip: "The percentage by which the system's error (SQL) is lower than that of the seasonal naive baseline on the same forecasts. 0% matches the baseline; negative values are worse." },
  { key: "sql", group: "overall", label: "SQL", better: "lower",
    tip: "Scaled quantile loss: the CRPS divided by the typical week-to-week change of the series, averaged with equal weight for each horizon." },
  { key: "win_rate", group: "overall", label: "Win rate", better: "higher",
    tip: "How often the system's forecast is more accurate (lower CRPS) than another system's forecast of the same value. A tie counts as half a win." },
  { key: "coverage80", group: "calibration", label: "80% PI coverage", better: "nearest 80%",
    tip: "Share of actual values inside the 80% prediction interval. A well-calibrated forecast scores close to 80%." },
  { key: "mase", group: "point", label: "MASE", better: "lower",
    tip: "Mean absolute scaled error: the error of the median forecast on the same scale as SQL." },
  { key: "crps", group: "units", label: "CRPS", unit: "", better: "lower", tip: "Mean CRPS, in the unit of the series." },
  { key: "mae", group: "units", label: "MAE", unit: "", better: "lower", tip: "Mean absolute error of the median forecast, in the unit of the series." },
  { key: "rmse", group: "units", label: "RMSE", unit: "", better: "lower", tip: "Root mean squared error of the median forecast, in the unit of the series." },
  { key: "mse", group: "units", label: "MSE", unit: "²", better: "lower", tip: "Mean squared error of the median forecast, in the squared unit of the series." },
];
const ARROW = { lower: "↓", higher: "↑", "nearest 80%": "" };
const metricLabel = (m, unit) => (m.unit == null ? m.label : `${m.label} (${unit}${m.unit})`);
const order = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const badness = (m, v) => (v == null ? Infinity : m.better === "higher" ? -v : m.better === "lower" ? v : Math.abs(v - 0.8));

// The same table across tasks: each task counts once (board.js overall).
export const OVERALL = [
  { key: "skill_score", group: "overall", label: "Skill score", better: "higher",
    tip: "The percentage by which the system's error is lower than that of the seasonal naive baseline, combined across tasks with a geometric mean. 0% matches the baseline." },
  { key: "win_rate", group: "overall", label: "Win rate", better: "higher",
    tip: "How often the system has a lower SQL than another system on the same task. A tie counts as half a win." },
];

/** Rows best first by one metric; rows without it last, ties by SQL. */
export function rank(rows, key, metrics = METRICS) {
  const m = metrics.find((x) => x.key === key) || metrics[0];
  return [...rows].sort((a, b) => order(badness(m, a[m.key]), badness(m, b[m.key]))
    || order(a.sql ?? Infinity, b.sql ?? Infinity) || system(a.system).label.localeCompare(system(b.system).label));
}

/** A numbered gold, silver or bronze badge for the first three places; null for any other. */
export function medal(place) {
  const metal = ["gold", "silver", "bronze"][place - 1];
  return metal ? h("span", { class: `rank-medal ${metal}`, "aria-label": `Rank ${place}`, title: `Rank ${place}` }, String(place)) : null;
}

/** Numbered podium badges follow the displayed ordering, including alternate metrics; a plain
 * number after the podium, for a column of places. */
export function rankBadge(place) {
  return medal(place) ?? String(place);
}

const pctCell = (v) => (v == null ? "—" : `${v.toFixed(1)}%`);
const CELLS = {
  skill_score: (r) => skillBar(r.skill_score, r.system), sql: (r) => fmt.ratio(r.sql), win_rate: (r) => pctCell(r.win_rate),
  coverage80: (r) => coverage(r.coverage80), mase: (r) => fmt.ratio(r.mase),
  crps: (r) => fmt.value(r.crps), mae: (r) => fmt.value(r.mae), mse: (r) => fmt.value(r.mse), rmse: (r) => fmt.value(r.rmse),
};

/** One ranked table of the compared systems, with the others below it. Column heads are
 * grouped; a head ranks by its metric. A row's box adds or removes its system. `stuck` are
 * selected systems that cannot be scored together, `others` the rest, each [{ id, on, note }]. */
export function leaderboard(rows, unit, sort, { onSort, onTick, stuck = [], others = [], metrics = METRICS, units = null }) {
  const m = metrics.find((x) => x.key === sort) || metrics[0];
  // The errors in the target's unit fold into one column until opened (`units`: { open, toggle }).
  const folded = units && !units.open && m.group !== "units" && metrics.some((x) => x.group === "units");
  if (folded) metrics = metrics.filter((x) => x.group !== "units");
  const tick = (id, on) => onTick ? h("td", { class: "tick" }, h("input", { type: "checkbox", checked: on,
    title: on ? "Remove from the comparison" : "Add to the comparison", "aria-label": `Compare ${system(id).label}`, onchange: () => onTick(id) })) : h("td", { class: "tick" });
  const name = (id) => h("td", { class: "sys" }, systemCell(id, { link: true }), h("span", { class: "kind" }, KIND_LABEL[system(id).kind]));
  const groups = METRIC_GROUPS.map((g) => ({ ...g, members: metrics.filter((x) => x.group === g.id) })).filter((g) => g.members.length);
  const columns = groups.flatMap((g) => g.members.map((x, i) => ({ ...x, first: i === 0 })));
  const cls = (x, extra) => [x.key === "skill_score" || x.key === "coverage80" ? null : "num", x.first ? "group-start" : null, extra].filter(Boolean).join(" ") || null;
  const head = (x) => h("th", { class: cls(x, x.key === sort ? "on" : null),
    "aria-sort": x.key === sort ? { lower: "ascending", higher: "descending" }[x.better] || "other" : null },
    h("button", { type: "button", class: `sort${x.key === sort ? " on" : ""}`, title: `${x.tip} Click to rank by this metric (${x.better === "nearest 80%" ? "closest to 80% is best" : `${x.better} is better`}).`, onclick: () => onSort(x.key) },
      metricLabel(x, unit), x.key === sort && ARROW[x.better] ? ` ${ARROW[x.better]}` : ""));
  let place = 0;
  const unitName = unit ? `In ${unit}` : "In the unit of the series";
  const opener = units ? h("button", { type: "button", class: "link-button fold", title: `Show or hide CRPS, MAE, RMSE and MSE ${unit ? `in ${unit}` : "in the unit of the series"}`,
    onclick: () => units.toggle() }, folded ? "More metrics ▸" : "◂ Hide") : null;
  const row = (r) => h("tr", {},
    tick(r.system, true),
    h("td", { class: "num rank" }, r[m.key] == null ? "—" : rankBadge(++place)),
    name(r.system),
    columns.map((x) => h("td", { class: cls(x, x.key === sort ? "on" : null) }, CELLS[x.key](r))),
    folded ? h("td", { class: "group-start" }) : null);
  const width = columns.length + 3 + (folded ? 1 : 0);
  const unscored = (o, klass) => h("tr", { class: klass }, tick(o.id, Boolean(o.on)), h("td", { class: "num rank" }, o.on ? "—" : null), name(o.id),
    h("td", { colspan: columns.length, class: "note" }, o.note));
  return h("div", { class: "table-wrap" }, h("table", { class: "board" },
    h("thead", {},
      groups.length > 1 || folded ? h("tr", { class: "group-head" }, h("th", { colspan: 3 }),
        groups.map((g) => h("th", { colspan: g.members.length, class: "group-start" },
          g.id === "units" ? [unitName, " ", opener] : g.label)),
        folded ? h("th", { class: "group-start" }, opener) : null) : null,
      h("tr", {}, h("th", { class: "tick" }), h("th", { class: "num" }, "#"), h("th", {}, "System"), columns.map(head),
        folded ? h("th", { class: "group-start" }) : null)),
    h("tbody", {}, rows.length ? rank(rows, sort, metrics).map(row) : stuck.length ? stuck.map((o) => unscored(o, "stuck"))
      : h("tr", {}, h("td", { colspan: width, class: "muted" }, "Select at least one system below."))),
    others.length ? h("tbody", { class: "others" },
      h("tr", { class: "group" }, h("td", { colspan: width }, "Not compared ", h("span", { class: "group-note" }, "(select a system to add it)"))),
      others.map((o) => unscored(o, "out"))) : null));
}

const tooltip = () => document.getElementById("tooltip");
export function showTooltip(event, content) {
  const el = tooltip();
  el.replaceChildren(content);
  el.hidden = false;
  const { innerWidth, innerHeight } = window;
  const rect = el.getBoundingClientRect();
  let x = event.clientX + 16, y = event.clientY + 16;
  if (x + rect.width > innerWidth - 8) x = event.clientX - rect.width - 16;
  if (y + rect.height > innerHeight - 8) y = event.clientY - rect.height - 16;
  el.style.left = `${Math.max(8, x)}px`;
  el.style.top = `${Math.max(8, y)}px`;
}
export const hideTooltip = () => { tooltip().hidden = true; };
