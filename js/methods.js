// Methods: the idea formally, the research questions, how a task is defined and timed, how
// forecasts are scored (scoring.js), how a run is archived and replayed, continual agents,
// every forecaster's configuration (the leaderboards link here), related benchmarks, taxonomy and
// data.
import { GITHUB, RESULTS } from "./config.js";
import { archiveReplay } from "./explainers.js";
import { scoringSection } from "./scoring.js";
import { AGENTS, AGENT_LINKS, FORECASTING_AGENTS, TSFMS } from "./lineup-data.js";
import { KIND_GROUP, brandIcon, bySystem, h, logo, md, more, sectionHead, tex } from "./util.js";

const KIND_TEXT = {
  agent: "General-purpose AI agents, such as Codex and Claude Code, that were not built for forecasting. They run unmodified in an Orbit sandbox with a shell and open internet access. Each agent receives only the task instruction and the run date, and must find everything else itself, including the history of the series. Agents built specifically for forecasting are a separate group, below.",
  tsfm: "Time-series foundation models (TSFMs), used zero-shot on the curated input $X_d$. Each runs three times: on the history of the series alone, with the covariates selected by the task author, and with those covariates plus the official forecast's previous issue, where the task has an official forecast; the differences show how much the covariates and the official forecast add. Toto 2.0 and FlowState take no covariates and run on the history alone. Together they show what strong models achieve with inputs chosen by a person and no search.",
  fagent: "Published AI agents built for forecasting: MoiraiAgent, TimeClaw and TimeCopilot. Each runs GPT-6.2 Sol at high reasoning effort, the model of Codex with GPT-6.2 Sol, so that they differ from the general-purpose agents in their design, not in their model. They run on the curated input $X_d$, with no internet access; none of them takes covariates as data, so the covariates are written out as text. MoiraiAgent and TimeClaw also take text about the world, and receive what the Context Scout found for the run: a Codex agent running GPT-6.2 Sol at low reasoning effort, in a sandbox with open internet access, which before the deadline looks for events and conditions on the dates to forecast, such as releases, outages, holidays and weather warnings, and writes them in the form and length each system accepts. The scout never forecasts, and leaves out every forecast of the target, the official one included.",
  graph: "Graph neural networks, trained from scratch on every run on the curated input $X_d$. They need a target made of several related series, the nodes of the graph, each with its own history; so far only the ERCOT peak load has them, the loads of its eight weather zones.",
  expert: "The forecast of the same series published by an official agency or by experts. We use the first issue published after the deadline, which no agent can see; earlier issues are public. Each task has its own official forecast, described on the task's page:",
  statistical: "Classical models from the StatsForecast library, fitted only to the history of the series in $X_d$, with no covariates and no internet access. Their quantiles are the bounds of each model's prediction intervals (for simple exponential smoothing, conformal intervals based on its errors on the most recent part of the history). They show how accurate a forecast can be with the history alone.",
  reference: "Simple baselines used as points of comparison. The skill score compares every forecaster with the seasonal naive forecast on the same forecasts, so the seasonal naive forecast itself scores 0%. Tasks that forecast a market price also include a no-change forecast: the latest price.",
};

// Systems whose card also shows, step by step, how a run works; such a card spans the grid's
// width, comes last in it, and shows before the system's first run.
const DETAILS = {
  "chronos-3-context": { kind: "tsfm", label: "Chronos-3 with context", url: "https://huggingface.co/amazon/chronos-3-large",
    about: "Chronos-3, given in addition the text the Context Scout found on the web before the deadline.", steps: [
    ["Context Scout", "After the curated input is built, a Codex agent running GPT-6.2 Sol at low reasoning effort, with open internet access looks up what is known about the dates to forecast. Before the deadline, it writes two short English texts: what the series measures and what was unusual in its recent history, and the events known for the dates to forecast, each with its date, direction and size. It never forecasts, and it leaves out every forecast of the target, the official one included."],
    ["Translation", "Chronos-3's own translator, Claude Opus 5.5 as Amazon evaluated it, rewrites the two texts into statements of the fixed forms the model was trained on, each placed on the days it concerns: a one-day spike, a jump, a lasting change of level, a trend, a change in volatility, a seasonal cycle, a floor or a ceiling, or a value the series reaches. It may add public holidays it knows of. Anything it cannot express in these forms is left out."],
    ["Forecast", "Chronos-3 reads the statements together with the history and the covariates, and forecasts the nine quantiles of every target date. The statements of each run are kept with its forecast."],
    ["Comparison", "Chronos-3 · covariates receives the same input without the texts, so the difference between the two shows what the context adds. A run in which the scout produced no valid texts has no forecast from this variant."],
  ] },
  "moirai-agent-gpt-6.2-sol": { kind: "fagent", label: "MoiraiAgent · GPT-6.2 Sol", steps: [
    ["Context Scout", "After the curated input is built, a Codex agent running GPT-6.2 Sol at low reasoning effort, with open internet access looks up what is known about the dates to forecast. Before the deadline, it writes one English text of at most 400 words for MoiraiAgent: the events known for those dates, unusual days in the recent history that will not repeat, and anything else that makes the recent history a poor guide. It never forecasts, and it leaves out every forecast of the target, the official one included."],
    ["Input", "MoiraiAgent receives the whole history of the series, a plot of it, and one text: what the series measures, a table of the covariates selected by the task author for the last 28 observed dates and the dates to forecast, and the scout's text. It has no internet access."],
    ["Agent", "Its LLM, GPT-6.2 Sol at high reasoning effort, can call two tools before it answers: Chronos-2, which forecasts from the history, and a Python sandbox. It answers with one value per target date. A short answer is padded with its last value, as in MoiraiAgent's own evaluation."],
    ["Quantiles", "MoiraiAgent gives one value per date. Its Chronos-2 tool forecasts the nine quantiles from the history alone, and they are shifted so that their median is MoiraiAgent's value, as MoiraiAgent's own GIFT-Eval agent does."],
  ] },
  "timeclaw-gpt-6.2-sol": { kind: "fagent", label: "TimeClaw · GPT-6.2 Sol", steps: [
    ["Context Scout", "After the curated input is built, a Codex agent running GPT-6.2 Sol at low reasoning effort, with open internet access looks up what is known about the dates to forecast. Before the deadline, it writes two English texts in the Context-is-Key format that TimeClaw was built on: a scenario of at most 200 words, the events known for those dates and recent days that will not repeat, and constraints of at most 40 words, the hard bounds on the target that an authoritative source states. It never forecasts, and it leaves out every forecast of the target, the official one included."],
    ["Input", "TimeClaw receives one Context-is-Key record: the whole history of the series, a background that says what the series measures and gives a table of the covariates selected by the task author for the last 28 observed dates and the dates to forecast, and the scout's scenario and constraints. It has no internet access, and it runs without its memory of earlier tasks."],
    ["Agent", "Its LLM, GPT-6.2 Sol at high reasoning effort, inspects the history with TimeClaw's statistical tools: summary statistics, autocorrelation, periodicity, peaks and an ARIMA fit."],
    ["Quantiles", "The LLM writes the nine quantiles of every target date itself."],
  ] },
  "timecopilot-gpt-6.2-sol": { kind: "fagent", label: "TimeCopilot · GPT-6.2 Sol", steps: [
    ["Input", "TimeCopilot receives the whole history of the series and nothing else. It has no input for covariates or text, so it gets nothing from the Context Scout, and it has no internet access."],
    ["Agent", "Its LLM, GPT-6.2 Sol at high reasoning effort, computes features of the series, compares TimeCopilot's default models by cross-validation on the history (eleven statistical models, such as AutoARIMA, AutoETS, AutoCES and Theta, and Prophet), picks one and explains its choice. Its required last step, a check of the history for anomalies, refits the chosen model on the last 52 windows of the history rather than all of them, since on long histories it ran for hours; it does not change the forecast."],
    ["Forecast", "The chosen model forecasts every target date."],
    ["Quantiles", "The nine quantiles are the chosen model's own, computed by TimeCopilot's forecaster for the run's levels, with no further LLM call."],
  ] },
};
const detail = (steps) => h("div", { class: "sys-detail" },
  h("p", { class: "small" }, h("strong", {}, "How a run works")),
  h("ol", { class: "sys-steps" }, steps.map(([title, text], i) =>
    h("li", {}, h("span", { class: "step-n" }, String(i + 1)), h("strong", {}, title), h("p", {}, text)))));

const def = (...pairs) => h("dl", { class: "def" }, pairs.flatMap(([term, text]) => [h("dt", {}, md(term)), h("dd", {}, ...[text].flat().map((t) => (typeof t === "string" ? md(t) : t)))]));

/** A formula's term, keyed to its color in the formula above it. */
const term = (cls, title, text) => h("div", { class: "term" }, h("span", { class: `term-key ${cls}` }),
  h("div", {}, h("strong", {}, title), " ", h("span", { class: "secondary" }, md(text))));

function idea() {
  const bar = (parts, label, ...note) => h("div", { class: "decomp-row" },
    h("div", { class: "decomp-label" }, h("strong", {}, label), h("span", { class: "note" }, ...note)),
    h("div", { class: "decomp-bar" }, parts.map(([w, cls, text]) => h("div", { class: `seg ${cls}`, style: { flexBasis: `${w}%` } }, text))));
  const nest = (cls, symbol, label, inner) => h("div", { class: `nest-box ${cls}` },
    h("span", { class: "nest-label" }, tex(symbol), h("span", {}, label)), inner);
  return h("section", { class: "section" },
    sectionHead("idea", "The idea",
      "A forecast can be improved in two ways: with a better model, or with better information. Benchmarks that give every forecaster the same inputs measure only the first. AI agents can search for information themselves, so this benchmark measures both."),
    h("div", { class: "card eq-card" },
      h("div", { class: "eyebrow" }, "The error of a forecast has two parts"),
      tex("\\mathbb{E}\\big[(\\hat Y - Y)^2\\big] = \\htmlClass{t-est}{\\underbrace{\\mathbb{E}\\big[(\\hat Y - \\mathbb{E}[Y\\mid\\mathcal{F}_t])^2\\big]}_{\\text{estimation error}}} + \\htmlClass{t-inf}{\\underbrace{\\mathbb{E}\\big[\\operatorname{Var}(Y\\mid\\mathcal{F}_t)\\big]}_{\\text{information error}}}", true),
      h("div", { class: "terms" },
        term("est", "Estimation error.", "The gap between the forecast $\\hat Y$ and the best possible forecast given the information $\\mathcal{F}_t$ available at time $t$. A better model reduces it."),
        term("inf", "Information error.", "The uncertainty that remains even for the best possible forecast. Only more information reduces it: if $\\mathcal{F}_t \\subseteq \\mathcal{G}_t$, then $\\mathbb{E}[\\operatorname{Var}(Y\\mid\\mathcal{G}_t)] \\le \\mathbb{E}[\\operatorname{Var}(Y\\mid\\mathcal{F}_t)]$.")),
      h("p", { class: "note" }, "The same decomposition holds for proper scoring rules such as the CRPS. ", h("a", { href: "#/?at=why" }, "See the interactive version on the overview."))),
    h("div", { class: "idea-grid" },
      h("div", { class: "card" },
        h("div", { class: "eyebrow" }, "What a forecaster can know at time t"),
        h("div", { class: "nest" },
          nest("l4", "\\mathcal{F}^{*}_t", "all information, public and private",
            nest("l3", "\\mathcal{F}^{E}_t", "all public information",
              nest("l2", "\\mathcal{F}^{A}_t", "the information the agent found",
                nest("l1", "\\mathcal{F}^{Y}_t", "the history of the series"))))),
        h("p", { class: "secondary small" }, "Statistical models use only the history of the series. Time-series foundation models also use covariates chosen by a person. An agent decides for itself which information to use.")),
      h("div", { class: "card eq-card" },
        h("div", { class: "eyebrow" }, "Decomposing an agent's loss"),
        tex("L(\\pi) = \\htmlClass{t-ceil}{\\underbrace{L^*(\\mathcal{F}^{E})}_{\\text{information ceiling}}} + \\htmlClass{t-acq}{\\underbrace{L^*(\\mathcal{F}^{A}) - L^*(\\mathcal{F}^{E})}_{\\text{acquisition gap}}} + \\htmlClass{t-proc}{\\underbrace{L(\\pi) - L^*(\\mathcal{F}^{A})}_{\\text{processing gap}}}", true),
        h("div", { class: "terms" },
          term("ceil", "Information ceiling.", "The lowest loss achievable with all public information."),
          term("acq", "Acquisition gap.", "The loss from information the agent did not find."),
          term("proc", "Processing gap.", "The loss from imperfect use of the information it found.")),
        h("figure", { class: "decomp" },
          bar([[52, "ceil", "ceiling"], [48, "proc fixed", "processing gap"]], "Benchmarks with fixed inputs", "only the processing gap varies"),
          bar([[52, "ceil", "ceiling"], [22, "acq", "acquisition"], [26, "proc", "processing"]], "This benchmark", "both gaps vary; offline replay separates them")),
        h("p", { class: "note" }, md("A schematic, not data. $L^*(\\mathcal{F})$ is the lowest expected loss achievable with information $\\mathcal{F}$ under a proper scoring rule. It cannot be observed directly; live runs and offline replays bound each term.")))));
}

const RQS = [
  ["RQ1", "Accuracy",
    "How accurately do AI agents forecast real-world time series, compared with time-series foundation models, statistical models and official forecasts?",
    "Live leaderboards for every task and across tasks."],
  ["RQ2", "Performance across domains",
    "How well do agents that gather their own information forecast in each domain of the economy and society, and what explains their performance?",
    "Results by domain, together with the sources each agent used and the methods it built. Offline replays separate the effect of the information an agent found from how it used that information."],
  ["RQ3", "Self-improvement",
    "Do agents forecast better as they gain experience?",
    "Continual agents keep their workspace between runs and review their past forecasts. They are compared with the same agents starting fresh in every run."],
  ["RQ4", "Models and agent design",
    "Do agents with more capable models forecast better, and do agents built for forecasting outperform general-purpose agents?",
    "We compare agents that differ in one respect: successive generations of the same model, models from different developers, and general-purpose agents alongside agents built for forecasting. Every agent runs the same tasks on the same days, and we report its cost together with its accuracy."],
];

function questions() {
  return h("section", { class: "section" },
    sectionHead("questions", "Research questions"),
    h("div", { class: "rq-grid" }, RQS.map(([id, title, question, how]) => h("div", { class: "card rq" },
      h("div", { class: "rq-head" }, h("span", { class: "rq-id" }, id)),
      h("h3", {}, title), h("p", {}, question), h("p", { class: "note" }, h("strong", {}, "How we study it: "), how)))));
}

/** A run in order, with the timing rule that holds between each pair of moments. */
function dayTimeline() {
  const moment = (symbol, time, text) => h("li", { class: "vtl-moment" }, h("span", { class: "vtl-dot" }),
    h("span", { class: "vtl-sym" }, tex(symbol)), time ? h("span", { class: "vtl-time" }, time) : null, h("span", { class: "vtl-text" }, md(text)));
  const rule = (n, title, text) => h("li", { class: "vtl-rule" }, h("span", { class: "vtl-n" }, n),
    h("div", {}, h("strong", {}, title), " ", h("span", { class: "secondary" }, md(text))));
  return h("ol", { class: "vtl" },
    moment("p_{d-1}", null, "The actual value for the previous day is published."),
    rule("1", "The latest value is available.", "$p_{d-1} < s_d$, so every forecaster can use it."),
    moment("s_d", "07:05", "The run starts. $X_d$ is recorded, and each agent starts in a new sandbox."),
    rule("2", "Agents have enough time.", "$s_d + T + m \\le t_d$, where $T$ is the agents' 60-minute time limit (90 minutes before December 2026) and $m$ is a margin for setting up the sandbox."),
    moment("t_d", "09:25", "The deadline. Forecasts are due, and the sources the agents saved are archived."),
    rule("4", "Agents and the official forecast use nearly the same information, where the schedule allows.", "$t_d < b_d$: the deadline falls a few minutes before the official forecast is issued, so agents cannot see it."),
    moment("b_d", "09:30", "The next issue of the official forecast is published. Every forecaster is compared with this issue."),
    rule("3", "No outcome is known at the deadline.", "$t_d$ falls before the first target date $d + \\min H$ begins, so no observation for any target date has been published."),
    moment("d + h", null, "The target dates, for $h \\in H$."),
    moment("p_{d+h}", null, "The actual value is published. Every forecast for that date is scored against the first published value; later revisions are ignored."));
}

function definition(index) {
  const zone = (t) => new Intl.DateTimeFormat("en-US", { timeZone: t.schedule.timezone, timeZoneName: "short" })
    .formatToParts(new Date(t.next_run)).find((p) => p.type === "timeZoneName")?.value;
  const days = (hs) => (hs.length > 1 ? `${d3.min(hs)}–${d3.max(hs)}` : `${hs[0]}`);
  const interval = (n) => (n === 1 ? "Daily" : n === 7 ? "Weekly" : `Every ${n} days`);
  return h("section", { class: "section" },
    sectionHead("definition", "Task definition", "A task is defined by five elements. They ensure that every forecaster forecasts the same quantity at the same time, using only information that was available before the outcome was known."),
    h("div", { class: "card" }, tex("\\tau = (y,\\ \\Delta,\\ H,\\ X,\\ B)", true), def(
      ["$y$ · target", "The series to forecast, with one value $y_u$ per day or week. Each value is scored as first published by its source, at time $p_u$; later revisions are ignored. The task instruction defines $y_u$ precisely enough for anyone to recompute it: the source report, the aggregation (for example, ERCOT's daily peak is the highest hourly average load), the local day, and the number of observations a day must have."],
      ["$\\Delta$ · run interval", "Runs take place on the dates $d_0, d_0 + \\Delta, d_0 + 2\\Delta, \\dots$, where $\\Delta$ is one day for daily tasks and one week for weekly tasks. Every forecaster submits one forecast per run."],
      ["$s_d,\\ t_d$ · start and deadline", "Each run starts at $s_d$, and forecasts are due at the deadline $t_d$. Both are fixed local times, set by the timing rules below."],
      ["$H$ · horizons", "Each run forecasts the dates $d + h$ for $h \\in H$. These are the dates covered by the official forecast, so every horizon can be compared with it. A forecast consists of nine quantiles per date, at levels $0.1, \\dots, 0.9$."],
      ["$X$ · curated input", "The history of the series and covariates selected by the task author, as published before $s_d$. Only the foundation models and statistical models receive it. Where an official forecast exists, $X_d$ also includes its latest issue before $s_d$, which is given only to the “covariates + official forecast” variants of the foundation models."],
      ["$B$ · official forecast", "The forecast of the same series published by an official agency or by experts, where one exists. We use its first issue after the deadline, published at $b_d$, which no agent can see. Earlier issues are public, and agents may use them."])),
    h("div", { class: "card" },
      h("div", { class: "card-title" }, "A run and its timing rules ", h("span", { class: "note" }, "(example times are for the ERCOT task, US Central Time)")),
      dayTimeline(),
      h("p", { class: "note" }, md("Rules 1 to 3 always apply; rule 4 applies where the schedule allows. If the official forecast is issued too soon after the previous day's value ($p_{d-1} + T + m > b_d$), or in the same release, the run still starts after that value, and forecasters are compared with the issue that agents can see. The table below marks these tasks. The official forecast given to the foundation models as a covariate is always the issue before the one used for comparison.")),
      more("Schedule of each task", h("div", { class: "table-wrap" }, h("table", {},
        h("thead", {}, h("tr", {}, ["Task", "Run interval", "Start", "Deadline", "Horizons (days)", "Official forecast", "Visible to agents"].map((c) => h("th", {}, c)))),
        h("tbody", {}, index.tasks.map((t) => h("tr", {},
          h("td", {}, h("a", { href: `#/t/${t.id}` }, t.title)),
          h("td", {}, interval(t.schedule.every_days)),
          h("td", {}, `${t.schedule.snapshot} ${zone(t)}`),
          h("td", {}, `${t.schedule.cutoff} ${zone(t)}`),
          h("td", {}, days(t.horizons)),
          h("td", {}, t.baseline ?? "None"),
          h("td", {}, t.baseline ? (t.baseline_visible ? "Yes" : "No") : "")))))))));
}

function replay(index) {
  const row = (...cells) => h("tr", {}, cells.map((c) => h("td", {}, c)));
  return h("section", { class: "section" },
    sectionHead("replay", "Live runs and offline replay", "Every run takes place live and is then archived, so that it can be repeated offline. Comparing the two separates the information an agent found from how it used that information."),
    archiveReplay(index),
    h("div", { class: "card table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "What each forecaster receives"), h("th", {}, "Live run"), h("th", {}, "Offline replay"))),
      h("tbody", {},
        row(h("strong", {}, "AI agents"), "The task instruction, a file with the run date, target dates, deadline and quantile levels, and open internet access. The time limit is 60 minutes (90 minutes before December 2026), without administrator rights.",
          "The same task without network access or hosted web search, plus the archive of that run."),
        row(h("strong", {}, "Continual agents"), "The same, starting from the sandbox and conversation of their previous run (see Continual agents).", "Not replayed."),
        row(h("strong", {}, "Foundation models and statistical models"), md("The curated input $X_d$, recorded before the run starts."), "Not replayed. Their live forecasts are shown for reference."),
        row(h("strong", {}, "Official forecast"), "The first issue published after the deadline, which no agent can see.", "Not replayed.")))),
    h("p", { class: "note section-foot" }, md("Formally, the archive of run $d$ is $A_d = \\bigcup_a M_{a,d}$, the union of the sources $M_{a,d}$ saved by each agent $a$. Each run becomes a separate Orbit task (for example, ercot-peak-load-mock-<date>). Replays have been run on request since November 2, 2026. Until October 23, 2026, live agents also received $X_d$; those early runs are not shown.")));
}

function continual(index) {
  const quote = (text) => h("blockquote", { class: "small" }, (text || "").replaceAll("`", ""));
  return h("section", { class: "section" },
    sectionHead("continual", "Continual agents", "Does an agent that keeps its workspace from one run to the next forecast better than one that starts fresh every time?"),
    h("div", { class: "card prose" },
      h("p", {}, "A continual agent starts each run from a snapshot of its previous run, with the same files and the same conversation. Its earlier forecasts are saved in a history folder, and its instruction includes one extra paragraph that asks it to compare them with the actual values published since and to improve its method. It receives no scores and must look up the actual values itself."),
      tex("\\delta = \\frac{\\mathrm{SQL}_{\\text{continual}}}{\\mathrm{SQL}_{\\text{fresh}}} - 1", true),
      h("p", {}, md("Each continual agent is compared with the same agent starting fresh, on the forecasts that both made. A value of $\\delta$ below 0 means the continual agent was more accurate.")),
      more("The added instructions", h("p", { class: "note" }, "Continual agents, in every run after their first:"), quote(index.continual_note)),
      more("When a continual agent restarts", h("p", { class: "secondary small" }, "A continual agent can only continue from its previous run. If that run left no snapshot or no saved conversation, the agent starts over in the next run. The first continual agents started on October 28 and 29, 2026. All were restarted on November 4, when continuing from a snapshot became the standard. The Claude Code agents were restarted again on November 15 after an update to Claude Code 2.1.323, which cannot resume a conversation from an earlier version.")),
      h("p", { class: "note" }, h("a", { href: "#/?at=continual" }, "See the illustrated version and the results so far on the overview."))));
}

/** One card per configuration, each the target of its name's link on the leaderboards. A
 * continual agent links to its fresh agent's card. */
export function systems(index) {
  // still run first, a card with steps last; the seasonal naive reference before the tasks' own
  // no-change references
  const of = (kind) => index.systems.filter((s) => s.kind === kind && !/-continual$/.test(s.id))
    .sort((a, b) => Boolean(a.stopped) - Boolean(b.stopped) || (b.id === "seasonal-naive") - (a.id === "seasonal-naive") || bySystem(a.id, b.id));
  const head = (kind, title = KIND_GROUP[kind], ...extra) => h("div", { class: "kind-head", id: `kind-${kind}` }, h("h3", {}, title),
    h("p", { class: "secondary small" }, md(KIND_TEXT[kind]), ...extra));
  const card = (s) => h("div", { class: `card sys-card${s.stopped ? " stopped" : ""}${DETAILS[s.id] ? " wide" : ""}`, id: `sys-${s.id}` },
    h("div", { class: "sys-card-head" }, brandIcon(s.id, s.kind), h("strong", {}, s.label),
      s.url ? h("a", { class: "sys-ext", href: s.url, target: "_blank", rel: "noopener" }, "Project page ↗") : null),
    h("p", { class: "small secondary" }, s.description),
    ...(DETAILS[s.id] ? [detail(DETAILS[s.id].steps)] : []));
  const item = (s, text, href) => h("div", { class: `sys-item${s.stopped ? " stopped" : ""}`, id: `sys-${s.id}`, title: s.description },
    logo(s.id), h("strong", {}, s.label), href ? h("a", { href }, text) : h("span", { class: "secondary" }, text));
  // the kind's text says how every statistical model is fitted; each item keeps only its own
  // method, the first sentence of its description
  const own = (s) => {
    const text = s.description.replace(/^Statistical baseline: /, "").replace(/,? fitted to the target history[\s\S]*$/, "")
      .replace(/ \(StatsForecast\)/, "").split(/\.(\s|$)/)[0];
    const rest = text.toLowerCase().startsWith(s.label.toLowerCase()) ? text.slice(s.label.length).replace(/^[,:]\s*/, "") : text;
    return rest ? `${rest.charAt(0).toUpperCase()}${rest.slice(1)}.` : "";
  };
  const taskOf = (id) => index.tasks.find((t) => t.leaderboard.some((r) => r.system === id));
  const experts = index.tasks.filter((t) => t.baseline && !/no-change/i.test(t.baseline));
  const expertOf = (t) => (index.systems.find((s) => s.kind === "expert" && s.label === t.baseline) || index.systems.find((s) => s.kind === "expert"))?.id;
  const references = of("reference");
  // every agent of the lineup, then earlier agents that no longer run
  const planned = new Set(AGENTS.map(([id]) => id));
  const agentCards = [
    ...AGENTS.map(([id, agent, model, maker]) => card({ id, kind: "agent", label: `${agent} · ${model}`, url: AGENT_LINKS[agent],
      description: `${model} by ${maker}, in ${AGENT_ABOUT[agent]}. High reasoning effort.` })),
    ...of("agent").filter((s) => !planned.has(s.id)).map(card),
  ];
  const fagentSeen = new Set(of("fagent").map((s) => s.id));
  return h("section", { class: "section" },
    sectionHead("systems", "What we compare", "Every forecaster in the benchmark and how it is set up, from agents that find their own information to models that see only the history. Each keeps the same color in the charts and tables."),
    head("agent", undefined, " Each agent also runs as a continual agent (see Continual agents), which differs only in how a run starts."),
    h("div", { class: "sys-grid" }, agentCards),
    head("fagent"),
    h("div", { class: "sys-grid" }, [...of("fagent").map((s) => card({ ...s, url: FAGENT_LINKS[s.id] })),
      ...FORECASTING_AGENTS.filter(([id]) => !fagentSeen.has(id)).map(([id, name, , about, url]) => card({ id, kind: "fagent", label: DETAILS[id]?.label || name, url, description: `${about} Its forecasts appear here once it has run.` }))]),
    head("tsfm"),
    // one card per model, whichever of its variants run (the kind's text names them), with its
    // main variant's description; a variant with steps of its own (DETAILS) gets a wide card
    h("div", { class: "sys-grid" }, [
      ...TSFMS.map(([id, name, url, maker]) => {
        const base = id.replace(/-univariate$/, "");
        const main = index.systems.find((s) => s.id === base) || index.systems.find((s) => s.id === `${base}-univariate`);
        // a model added before its first run has no record yet
        return { id: base, kind: "tsfm", label: name, url, description: main?.description ?? `${maker}'s ${name}, used zero-shot.` };
      }),
      ...Object.entries(DETAILS).filter(([, d]) => d.kind === "tsfm").map(([id, d]) =>
        ({ id, kind: "tsfm", label: d.label, url: d.url, description: index.systems.find((s) => s.id === id)?.description ?? d.about })),
    ].map(card)),
    ...(of("graph").length ? [head("graph"), h("div", { class: "sys-grid" }, of("graph").map((s) =>
      card({ ...s, url: /^agcrn/.test(s.id) ? "https://github.com/LeiBAI/AGCRN" : null })))] : []),
    head("expert"),
    h("div", { class: "card item-list" }, experts.map((t) => h("a", { class: "sys-item", href: `#/t/${t.id}?at=inputs` },
      logo(expertOf(t)), h("strong", {}, t.baseline), h("span", { class: "secondary" }, t.title)))),
    head("statistical", undefined, " ", h("a", { href: "https://github.com/Nixtla/statsforecast", target: "_blank", rel: "noopener" }, "StatsForecast ↗")),
    h("div", { class: "card item-list" }, of("statistical").map((s) => item(s, own(s)))),
    head("reference"),
    h("div", { class: "card item-list" }, references.map((s) => {
      const task = s.id === "seasonal-naive" ? null : taskOf(s.id);
      return item(s, task ? task.title : s.description, task ? `#/t/${task.id}` : null);
    })));
}

// Each forecasting agent's project page, by system id.
const FAGENT_LINKS = Object.fromEntries(FORECASTING_AGENTS.map(([id, , , , url]) => [id, url]));

// Who makes each agent program, for the agents' cards.
const AGENT_ABOUT = {
  "Codex": "Codex, OpenAI's coding agent",
  "Claude Code": "Claude Code, Anthropic's coding agent",
  "Antigravity CLI": "Antigravity CLI, Google's coding agent",
  "Grok Build": "Grok Build, xAI's coding agent",
  "Kimi Code": "Kimi Code, Moonshot AI's coding agent",
  "Qwen Code": "Qwen Code, Alibaba's coding agent",
  "Muse": "Muse Code, Meta's coding agent",
  "DeepSeek Harness": "DeepSeek Harness, DeepSeek's open-source agent harness",
  "OpenClaw": "OpenClaw, an open-source agent",
};

function related() {
  const rows = [
    ["GIFT-Eval, fev-bench", "Numerical series", "History only (fixed)", "TSFMs", "Already known (retrospective)"],
    ["Time-MMD, CiK, TimesX, MUSE-Bench", "Numerical series", "History and pre-built text context (fixed)", "TSFMs, LLMs and combinations", "Already known (retrospective)"],
    ["Dr-CiK", "Numerical series", "Retrieval from an anonymized corpus generated by an LLM", "Retrieval agents paired with forecasters", "Already known (retrospective)"],
    ["CREF", "Numerical series", "History and covariates provided to every forecaster; one agent baseline may also search the web", "TSFMs, statistical models, LLMs and one agent baseline", "Not yet known (live)"],
    ["ForecastBench", "Yes/no questions from prediction markets and datasets", "The question only; each forecaster uses its own knowledge or retrieval", "LLMs, superforecasters and the general public", "Not yet known (live)"],
    ["Forecast-Dojo, FutureSim", "Discrete events", "Search over an archive of real news (text only)", "Agents", "Already known (time-controlled replay)"],
  ];
  return h("section", { class: "section" },
    sectionHead("related", "Related benchmarks", "Earlier benchmarks provide the input data to every forecaster, or ask yes/no questions about events. This benchmark gives agents only the question, compares them with official forecasts, and archives every run for offline replay."),
    h("div", { class: "card table-wrap" }, h("table", { class: "compare" },
      h("thead", {}, h("tr", {}, ["Benchmark", "Forecast target", "Information available to the forecaster", "Forecasters evaluated", "Outcome at evaluation time"].map((c) => h("th", {}, c)))),
      h("tbody", {},
        rows.map((r) => h("tr", {}, r.map((c, i) => h("td", { class: i ? "secondary" : null }, c)))),
        h("tr", { class: "ours" },
          h("td", {}, h("strong", {}, "This benchmark")),
          h("td", {}, "Numerical series, as nine quantiles per target date"),
          h("td", {}, "Gathered by the agent itself on the open internet, live: data and text"),
          h("td", {}, "AI agents, TSFMs with covariates, statistical models and official forecasts"),
          h("td", {}, "Not yet known (live); every run is also archived for offline replay"))))),
    h("p", { class: "note section-foot" },
      "Retrospective evaluation of LLM-based systems is unreliable. Models can recall data from before their training cutoff even when entity names are masked (Lopez-Lira et al., 2025), and in one study a web search restricted by date still returned later content for 71% of questions (arXiv:2602.00758). Live forecasting avoids both problems by design."));
}

const TOC = [["idea", "The idea"], ["questions", "Research questions"], ["definition", "Task definition"], ["systems", "What we compare"], ["scoring", "Scoring"],
  ["replay", "Live runs and replay"], ["continual", "Continual agents"], ["related", "Related benchmarks"], ["taxonomy", "Taxonomy"], ["data", "Data"]];

function taxonomy(index) {
  const { domains, facets } = index.taxonomy;
  const count = (d) => index.tasks.filter((t) => t.taxonomy?.split("/")[0] === d.id).length;
  const drivers = Object.values(facets?.driver || {});
  return h("section", { class: "section" },
    sectionHead("taxonomy", "Taxonomy", "Tasks are grouped by domain: the part of the economy or society that produces the series."),
    h("div", { class: "card" }, h("dl", { class: "def" },
      h("dt", {}, "Domains"), h("dd", {}, domains.map((d) => `${d.name} (${count(d)} ${count(d) === 1 ? "task" : "tasks"})`).join(", "), "."),
      drivers.length ? [h("dt", {}, "Main driver"), h("dd", {}, `Each task also records the main source of variation that public information can explain: ${drivers.join(", ").toLowerCase()}.`)] : null,
      h("dt", {}, "Financial markets"), h("dd", {}, "The tasks in this domain forecast prices set in liquid markets. Under the semi-strong efficient-market hypothesis, public information is already reflected in the price, so it should add little to a forecast of the mean. These tasks are compared with a no-change forecast, the latest price, and run once a week, on Mondays.")),
      h("p", { class: "note", style: { marginTop: "10px" } }, "The taxonomy is maintained in the tasks repository (taxonomy.yaml) and is updated as tasks are added.")));
}

export function methods(app, index) {
  const toc = h("nav", { class: "methods-toc", "aria-label": "On this page" },
    TOC.map(([id, text]) => h("a", { href: `#/methods?at=${id}`, "data-id": id, onclick: (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); } }, text)));
  const body = h("div", { class: "methods-body" },
    idea(),
    questions(),
    definition(index),
    systems(index),
    scoringSection(),
    replay(index),
    continual(index),
    related(),
    taxonomy(index),
    h("section", { class: "section" },
      sectionHead("data", "Data"),
      h("div", { class: "card" }, h("dl", { class: "def" },
        h("dt", {}, "Results"), h("dd", {}, h("a", { href: `https://huggingface.co/datasets/${RESULTS}`, target: "_blank", rel: "noopener" }, `${RESULTS} ↗`),
          md(": every forecast, actual value, curated input $X_d$ and agent trajectory, and the data files behind this site.")),
        h("dt", {}, "Tasks"), h("dd", {}, GITHUB ? h("a", { href: GITHUB, target: "_blank", rel: "noopener" }, "agentic-forecasting-tasks ↗") : "agentic-forecasting-tasks (private)",
          ": the live tasks and the offline replay tasks. Their assets, which include web pages saved by agents, are kept private."),
        h("dt", {}, "File layout"), h("dd", {}, h("code", {}, "runs/<task>/<run date>/{live,mock}/<system>.json"), ", ", h("code", {}, ".../ale/<mode>-<agent>/<episode>/trajectory.json"), ", ", h("code", {}, ".../x/"), ", ", h("code", {}, "runs/<task>/truth.csv"))))));
  app.replaceChildren(
    h("header", { class: "page-head" },
      h("span", { class: "eyebrow" }, "Methods"),
      h("h1", {}, "How the benchmark works"),
      h("p", { class: "lead" }, "Each task is a real-world time series published by an authoritative source. In every run, each forecaster submits a forecast before the deadline. Forecasts are scored once the actual values are published, and every run is archived so that it can be replayed offline.")),
    h("div", { class: "methods-layout" }, toc, body));
  // the contents mark the section being read: the last one whose heading is above the top bar
  const links = [...toc.querySelectorAll("a")];
  const mark = () => {
    if (!toc.isConnected) { window.removeEventListener("scroll", mark); return; }
    const passed = links.filter((a) => document.getElementById(a.dataset.id)?.getBoundingClientRect().top < 140);
    const current = passed.at(-1) || links[0];
    links.forEach((a) => a.classList.toggle("on", a === current));
  };
  window.addEventListener("scroll", mark, { passive: true });
  requestAnimationFrame(mark);
}
