// A task's scores for any selection of systems, computed in the page from the pairs the site
// ships (af.site.pair_scores). It mirrors af.metrics.task_scores, which scores the default
// selection for the overview; tests/test_board.py checks they agree. No DOM and no d3, so
// Node can run it.
//
// A scored forecast is one system's forecast for one target date from one run day. Its loss
// is divided by the run day's seasonal scale, the mean absolute change over a week (a step on
// a weekly grid) in the history before the run day; one scale serves every horizon of a run
// day. Each horizon is scored on the run days every compared system forecast it and whose
// value is published, and the horizons count equally.

/** Sum with compensation, close to Python's math.fsum. */
function fsum(values) {
  let sum = 0, carry = 0;
  for (const v of values) {
    const t = sum + v;
    carry += Math.abs(sum) >= Math.abs(v) ? sum - t + v : v - t + sum;
    sum = t;
  }
  return sum + carry;
}
const mean = (values) => (values.length ? fsum(values) / values.length : null);
const CLIP = [0.01, 100]; // ratio bounds of the skill score across tasks, as in fev
const clip = (v) => Math.min(CLIP[1], Math.max(CLIP[0], v));

/** Indices of the pairs every selected system resolved. */
export function shared(systems, selection) {
  let common = null;
  for (const id of selection) {
    const own = new Set((systems[id] || []).map((r) => r[0]));
    common = common ? new Set([...common].filter((k) => own.has(k))) : own;
  }
  return common || new Set();
}

/** Each system's pairs at one horizon, or all of them when `horizon` is null. */
export function atHorizon(keys, systems, horizon) {
  if (horizon == null) return systems;
  const out = {};
  for (const [id, rows] of Object.entries(systems)) {
    const kept = rows.filter((r) => keys[r[0]][2] === horizon);
    if (kept.length) out[id] = kept;
  }
  return out;
}

/** Scores of `selection` in one mode (`data` = pairs[mode]) on the forecasts they share, as
 * af.metrics.task_scores: rows, each horizon's SQL per system (byHorizon) and the seasonal
 * naive forecast's (naiveByHorizon), the seasonal naive SQL the skill score divides by, and the
 * number of shared forecasts. With `horizon`, only that horizon is scored, and a selected system
 * without a forecast there is left out. */
export function score(keys, data, windows, selection, horizon = null) {
  const systems = atHorizon(keys, data.systems, horizon);
  const ids = selection.filter((id) => systems[id]?.length);
  const scale = (i) => {
    const v = (windows[keys[i][0]] || [null])[0];
    return v != null && Number.isFinite(v) && v > 0 ? v : null;
  };
  let common = null;
  for (const id of ids) {
    const valid = new Set(systems[id].filter((r) => scale(r[0]) != null).map((r) => r[0]));
    common = common ? new Set([...common].filter((i) => valid.has(i))) : valid;
  }
  common = common || new Set();
  const strata = new Map();
  for (const i of [...common].sort((a, b) => a - b)) {
    const at = keys[i][2];
    if (!strata.has(at)) strata.set(at, []);
    strata.get(at).push(i);
  }
  const horizons = [...strata.keys()].sort((a, b) => a - b);
  const naiveAt = new Map(horizons.map((at) => [at, mean(strata.get(at).map((i) => keys[i][3] / scale(i)))]));
  const naive = mean(horizons.map((at) => naiveAt.get(at)));
  const by = new Map(ids.map((id) => [id, new Map(systems[id].filter((r) => common.has(r[0])).map((r) => [r[0], r]))]));

  const rows = [], byHorizon = [];
  for (const id of ids) {
    const per = { sql: [], mase: [], crps: [], mae: [], mse: [], coverage80: [], win_rate: [] };
    const others = ids.filter((o) => o !== id);
    for (const at of horizons) {
      const cells = strata.get(at).map((i) => by.get(id).get(i));
      per.sql.push(mean(cells.map((c) => c[1] / scale(c[0]))));
      per.mase.push(mean(cells.map((c) => c[2] / scale(c[0]))));
      per.crps.push(mean(cells.map((c) => c[1])));
      per.mae.push(mean(cells.map((c) => c[2])));
      per.mse.push(mean(cells.map((c) => c[2] * c[2])));
      const hits = cells.map((c) => c[3]).filter((v) => v != null);
      if (hits.length) per.coverage80.push(mean(hits));
      if (others.length) {
        const wins = cells.flatMap((c) => others.map((o) => {
          const theirs = by.get(o).get(c[0])[1];
          return c[1] < theirs ? 1 : c[1] === theirs ? 0.5 : 0;
        }));
        per.win_rate.push(100 * mean(wins));
      }
      byHorizon.push({ system: id, horizon: at, n: cells.length, sql: per.sql.at(-1) });
    }
    const sql = mean(per.sql);
    let mse = mean(per.mse);
    if (mse != null && !Number.isFinite(mse)) mse = null;
    rows.push({
      system: id,
      n: by.get(id).size,
      skill_score: sql != null && naive ? 100 * (1 - sql / naive) : null,
      sql,
      win_rate: mean(per.win_rate),
      coverage80: mean(per.coverage80),
      mase: mean(per.mase),
      crps: mean(per.crps),
      mae: mean(per.mae),
      rmse: mse == null ? null : Math.sqrt(mse),
      mse,
    });
  }
  return {
    rows, byHorizon, horizons, n: common.size, naiveSql: naive,
    naiveByHorizon: horizons.map((at) => ({ horizon: at, sql: naiveAt.get(at) })),
  };
}

/** Systems compared across tasks, each task counting once. A task counts if every selected
 * system forecast it and they share a forecast there; on each such task every system is scored
 * on those shared forecasts (score). A row's skill score is 100 × (1 − the geometric mean over
 * the tasks of its SQL over the seasonal naive SQL, each ratio clipped to [0.01, 100]); its win
 * rate is the share of (task, other system) comparisons of SQL it wins, ties counting half.
 * `tasks` is [{ id, keys, data, windows }]. */
export function overall(tasks, selection) {
  const used = [], skipped = [], ratios = new Map(selection.map((id) => [id, []]));
  let pairs = 0;
  for (const t of tasks) {
    const missing = selection.filter((id) => !t.data.systems[id]);
    const board = missing.length ? null : score(t.keys, t.data, t.windows, selection);
    if (!board?.n || !board.naiveSql) { skipped.push({ id: t.id, missing }); continue; }
    used.push({ id: t.id, n: board.n, rows: board.rows, naiveSql: board.naiveSql });
    pairs += board.n;
    for (const r of board.rows) ratios.get(r.system).push(r.sql / board.naiveSql);
  }
  const rows = used.length ? selection.map((id) => {
    const values = ratios.get(id);
    const geo = values.length === used.length && values.every((v) => v != null && Number.isFinite(v))
      ? Math.exp(fsum(values.map((v) => Math.log(clip(v)))) / values.length) : null;
    const wins = selection.length > 1 ? used.flatMap((u) => {
      const mine = u.rows.find((r) => r.system === id)?.sql;
      return u.rows.filter((r) => r.system !== id).map((r) => (mine < r.sql ? 1 : mine === r.sql ? 0.5 : 0));
    }) : [];
    return { system: id, ratio: geo, skill_score: geo == null ? null : 100 * (1 - geo),
      win_rate: wins.length ? (100 * fsum(wins)) / wins.length : null, tasks: used.length, n: pairs };
  }) : [];
  return { rows, used, skipped, pairs };
}
