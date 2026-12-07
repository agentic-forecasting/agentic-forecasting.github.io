// Domain aggregation uses the same common-forecast and equal-task scoring as Overall.
import { overall } from "./board.js";
import { coverageGroups } from "./disc.js";

export function domainResults(index, tasks, selection) {
  return coverageGroups(index, false).flatMap((domain) => {
    const ids = new Set(domain.items.filter((t) => t.live).map((t) => t.id));
    const result = overall(tasks.filter((t) => ids.has(t.id)), selection);
    return result.used.length ? [{ id: domain.id, title: domain.name, ...result,
      note: `${result.used.length} task${result.used.length === 1 ? "" : "s"} · ${result.pairs} forecast${result.pairs === 1 ? "" : "s"}` }] : [];
  });
}
