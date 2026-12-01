// How forecasts are scored, for the methods page: every metric as its formula, followed by one
// sentence in plain words, and the rules for which forecasts are scored. The definitions mirror
// af/metrics.py (task_scores) and board.js.
import { h, md, sectionHead, tex } from "./util.js";

// One ERCOT forecast as a worked example: Codex, made on Nov 19, 2026 for Nov 20 (1 day ahead).
const EXAMPLE = { crps: 297, scale: 5781 };

const SUMS = "\\frac{1}{|H|}\\sum_{h\\in H}\\frac{1}{|D_h|}\\sum_{d\\in D_h}";

// [name, full name, formula, plain sentence, direction, notation]
const ACCURACY = [
  ["CRPS", "Continuous ranked probability score",
    "\\mathrm{CRPS}_{d,h} = \\frac{2}{|\\mathcal{T}|}\\sum_{\\tau\\in\\mathcal{T}}\\rho_\\tau\\big(y_{d,h} - q^{\\tau}_{d,h}\\big), \\qquad \\rho_\\tau(u) = u\\,\\big(\\tau - \\mathbb{1}[u < 0]\\big)",
    "Measures how far a probabilistic forecast is from the actual value, in the unit of the series. For a single-number forecast it equals the absolute error.",
    "Lower is better",
    "$y_{d,h}$ is the actual value for the target date $h$ days after run $d$, and $q^{\\tau}_{d,h}$ is the forecast quantile at level $\\tau \\in \\mathcal{T} = \\{0.1, \\dots, 0.9\\}$."],
  ["SQL", "Scaled quantile loss",
    `\\mathrm{SQL} = ${SUMS}\\frac{\\mathrm{CRPS}_{d,h}}{s_d}, \\qquad s_d = \\frac{1}{n_d - m}\\sum_{t=m+1}^{n_d}\\big|y_t - y_{t-m}\\big|`,
    "The CRPS divided by how much the series typically changes from one week to the next, so that errors can be compared across series with different units and scales.",
    "Lower is better",
    "$s_d$ is computed on the $n_d$ values published before run $d$, with $m = 7$ for daily series and $m = 1$ for weekly series. $D_h$ is the set of runs in which every compared system has a scored forecast at horizon $h$. All horizons have equal weight."],
  ["Skill score", "Relative to the seasonal naive baseline",
    "\\text{Skill score} = 100\\% \\times \\left(1 - \\frac{\\mathrm{SQL}}{\\mathrm{SQL}_{\\text{naive}}}\\right)",
    "The percentage by which a system's error is lower than that of the seasonal naive baseline, a simple forecast that repeats the most recent value for the same day of the week. A score of 0% matches the baseline.",
    "Higher is better",
    "$\\mathrm{SQL}_{\\text{naive}}$ is the SQL of the seasonal naive forecast on the same forecasts. For weekly series, the baseline repeats the most recent value."],
  ["Win rate", "Pairwise comparison with other systems",
    `\\text{Win rate}_j = \\frac{1}{|H|}\\sum_{h\\in H}\\frac{1}{|D_h|\\,(M-1)}\\sum_{d\\in D_h}\\sum_{k\\neq j}\\Big(\\mathbb{1}\\big[c^{\\,j}_{d,h} < c^{\\,k}_{d,h}\\big] + \\tfrac{1}{2}\\,\\mathbb{1}\\big[c^{\\,j}_{d,h} = c^{\\,k}_{d,h}\\big]\\Big)`,
    "How often a system's forecast is more accurate than another system's forecast of the same value. A system that wins as often as it loses scores 50%.",
    "Higher is better",
    "$c^{\\,j}_{d,h}$ is the CRPS of system $j$, and $M$ is the number of compared systems."],
];

const OTHER = [
  ["80% PI coverage", "Calibration of the prediction interval",
    `\\text{Coverage} = ${SUMS}\\,\\mathbb{1}\\big[q^{0.1}_{d,h} \\le y_{d,h} \\le q^{0.9}_{d,h}\\big]`,
    "The share of actual values that fall inside the forecast's 80% prediction interval. A well-calibrated forecast scores close to 80%; a lower value means the forecast is overconfident.",
    "Target: 80%", null],
  ["MASE", "Mean absolute scaled error",
    `\\mathrm{MASE} = ${SUMS}\\frac{\\big|y_{d,h} - q^{0.5}_{d,h}\\big|}{s_d}`,
    "The error of the median forecast on the same scale as SQL. It measures the accuracy of the central forecast alone, without the prediction interval.",
    "Lower is better", null],
  ["MAE, RMSE", "Errors in the unit of the series",
    `\\mathrm{MAE} = ${SUMS}\\,\\big|y_{d,h} - q^{0.5}_{d,h}\\big|, \\qquad \\mathrm{RMSE} = \\sqrt{${SUMS}\\,\\big(y_{d,h} - q^{0.5}_{d,h}\\big)^2}`,
    "The average error of the median forecast in the unit of the series, such as megawatts. RMSE gives more weight to large errors.",
    "Lower is better", null],
];

const OVERALL = [
  ["Overall skill score", "Across tasks",
    "\\text{Skill score} = 100\\% \\times \\left(1 - \\exp\\Big(\\frac{1}{|T|}\\sum_{t\\in T}\\ln\\frac{\\mathrm{SQL}_t}{\\mathrm{SQL}_{\\text{naive},\\,t}}\\Big)\\right)",
    "Combines the tasks with a geometric mean of each task's error ratio, so that every task has equal weight and no single task dominates.",
    "Higher is better",
    "$T$ is the set of tasks that every compared system has forecast. Each ratio is limited to the range $[0.01, 100]$. The overall win rate is the share of comparisons of $\\mathrm{SQL}_t$ with another system on the same task that a system wins."],
];

const metric = ([name, full, formula, plain, direction, notation]) => h("div", { class: "metric" },
  h("div", { class: "metric-name" }, h("strong", {}, name), h("span", {}, full), h("span", { class: "metric-dir" }, direction)),
  h("div", { class: "metric-body" },
    h("div", { class: "metric-formula" }, tex(formula, true)),
    h("p", { class: "metric-plain" }, plain),
    notation ? h("p", { class: "metric-notation" }, md(notation)) : null));

/** The scoring section of the methods page. */
export function scoringSection() {
  const sql = EXAMPLE.crps / EXAMPLE.scale;
  const rules = [
    ["Submitted on time.", "Only forecasts submitted before the deadline are scored."],
    ["Actual value published.", "A forecast is scored once the actual value for its target date is published. The first published value is used; later revisions are ignored."],
    ["Same forecasts for every system.", "A leaderboard uses only the forecasts that all compared systems made, so every row is based on the same runs and target dates."],
    ["Default comparison.", "A leaderboard compares all active systems by default, except those that would reduce the shared forecasts to less than half of all scored forecasts, such as an agent added a few days ago."],
  ];
  return h("section", { class: "section" },
    sectionHead("scoring", "Scoring", "Every forecast is scored against the actual value once it is published. All metrics on a leaderboard are computed on the same forecasts."),
    h("div", { class: "card" },
      h("h3", { class: "metric-group" }, "Accuracy"),
      ACCURACY.map(metric),
      h("p", { class: "metric-example" }, h("strong", {}, "Example. "),
        `Codex's forecast of the ERCOT daily peak load for November 20, 2026, made one day ahead, has a CRPS of ${EXAMPLE.crps} MW. The scale of that run is ${d3.format(",")(EXAMPLE.scale)} MW, so its SQL is ${sql.toFixed(3)}.`)),
    h("div", { class: "card" },
      h("h3", { class: "metric-group" }, "Calibration and point accuracy"),
      OTHER.map(metric)),
    h("div", { class: "card" },
      h("h3", { class: "metric-group" }, "Across tasks"),
      OVERALL.map(metric)),
    h("div", { class: "card" },
      h("h3", { class: "metric-group" }, "Which forecasts are scored"),
      h("ul", { class: "metric-rules" }, rules.map(([title, text]) => h("li", {}, h("strong", {}, title), " ", text)))));
}
