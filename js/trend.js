// Continual agents over time, from a task's run days (af.site.run_days). Pure functions: no
// DOM and no d3, so Node can run them (tests/test_trend.py).
//
// Only run days whose target dates are all published, and all forecast by the system, compare
// with each other: a newer run day has only its shortest horizons scored, and those are easier.

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const geo = (points) => Math.exp(points.reduce((sum, p) => sum + Math.log(p.v), 0) / points.length);

/** A system's SQL on each complete run day, oldest first: [{ date, v }]. */
export function completeDays(runDays, id) {
  return runDays.filter((d) => d.target_dates > 0 && d.resolved === d.target_dates
    && d.scores.live[id]?.n === d.target_dates && d.scores.live[id].sql > 0)
    .map((d) => ({ date: d.run_date, v: d.scores.live[id].sql })).sort(byDate);
}

/** `arm`'s SQL over `twin`'s on the complete run days both have: [{ date, v }]. Below 1, the
 * arm did better that day. */
export function ratioDays(runDays, arm, twin) {
  const base = new Map(completeDays(runDays, twin).map((p) => [p.date, p.v]));
  return completeDays(runDays, arm).filter((p) => base.has(p.date)).map((p) => ({ date: p.date, v: p.v / base.get(p.date) }));
}

/** How many run days a trailing mean covers: a week of them once there are two, three for a
 * short series, and none (1) below six points. */
export const windowFor = (n) => (n >= 14 ? 7 : n >= 6 ? 3 : 1);

/** The mean of each point and the `window - 1` before it (geometric for ratios), from the
 * point where at least half a window is there. */
export function trailing(points, window, geometric = false) {
  if (window <= 1) return [];
  const out = [];
  points.forEach((p, i) => {
    const part = points.slice(Math.max(0, i - window + 1), i + 1);
    if (part.length < Math.ceil(window / 2)) return;
    out.push({ date: p.date, v: geometric ? geo(part) : part.reduce((sum, q) => sum + q.v, 0) / part.length });
  });
  return out;
}

/** A ratio series' geometric mean over its first and its second half, or null below six
 * points: a lower second half means the arm gained on its twin over time. */
export function halves(points) {
  if (points.length < 6) return null;
  const k = Math.floor(points.length / 2);
  return { first: geo(points.slice(0, k)), second: geo(points.slice(k)), n: points.length };
}

/** Days on which a continual agent started a new chain instead of continuing its previous
 * run day (its first run day apart), among `dates`. */
export function restarts(runDays, id, dates) {
  const ran = runDays.filter((d) => d.submitted.live.includes(id)).sort((a, b) => byDate({ date: a.run_date }, { date: b.run_date }));
  const keep = new Set(dates);
  return ran.slice(1).filter((d) => !(d.continued || []).includes(id) && keep.has(d.run_date)).map((d) => d.run_date);
}

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** A ratio across tasks over time, each task counting once: for every calendar day D between
 * the first and the last day with data, the geometric mean over tasks of each task's
 * geometric-mean ratio over the `window` days ending at D. Days with fewer than `minTasks`
 * tasks are left out. `perTask` is [[{ date, v }]], one list per task. Returns
 * [{ date, v, tasks }]. */
export function acrossTasks(perTask, window = 7, minTasks = 3) {
  const lists = perTask.filter((points) => points.length).map((points) => points.map((p) => ({ at: Date.parse(p.date), log: Math.log(p.v) })));
  if (!lists.length) return [];
  const all = lists.flat().map((p) => p.at);
  const out = [];
  for (let at = Math.min(...all); at <= Math.max(...all); at += DAY) {
    const means = lists.map((points) => points.filter((p) => p.at <= at && p.at > at - window * DAY).map((p) => p.log))
      .filter((logs) => logs.length).map((logs) => logs.reduce((a, b) => a + b, 0) / logs.length);
    if (means.length >= minTasks) out.push({ date: iso(at), v: Math.exp(means.reduce((a, b) => a + b, 0) / means.length), tasks: means.length });
  }
  return out;
}
