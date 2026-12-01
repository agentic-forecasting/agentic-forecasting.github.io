// The taxonomy as a disc: domains on the inner ring, one slot per task on the outer ring.
// Live tasks come from index.json; tasks in preparation come from coverage-data.js.
import { CONTROL, DOMAINS, LIVE, PLAN, PLANNED } from "./coverage-data.js";
import { dayLabel, h } from "./util.js";

const NS = "http://www.w3.org/2000/svg";
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value != null && value !== false) el.setAttribute(key, value);
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const R = { domainIn: 108, domainOut: 198, taskIn: 203, taskOut: 262, label: 270 };
const GAP = 1.4;        // degrees between domains
const MIN_SLOTS = 2.3;  // a domain is at least this many task slots wide, so that its name fits

// Angles are in degrees, clockwise from the top.
const point = (r, a) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)];
const xy = (r, a) => point(r, a).map((v) => v.toFixed(2)).join(",");
function ring(r1, r2, a1, a2) {
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M${xy(r2, a1)}A${r2},${r2} 0 ${large} 1 ${xy(r2, a2)}L${xy(r1, a2)}A${r1},${r1} 0 ${large} 0 ${xy(r1, a1)}Z`;
}

/** Text along the radius at angle `a`; the left half is turned to stay upright. */
function radial(r, a, lines, cls, outward) {
  const right = a % 360 < 180;
  const anchor = outward ? (right ? "start" : "end") : "middle";
  const n = lines.length;
  return s("text", { class: cls, transform: `translate(${xy(r, a)}) rotate(${(right ? a - 90 : a + 90).toFixed(2)})`, "text-anchor": anchor, "dominant-baseline": "central" },
    n === 1 ? lines[0] : lines.map((line, i) => s("tspan", { x: 0, dy: `${(i ? 1.15 : -0.575 * (n - 1)).toFixed(3)}em` }, line)));
}

const clip = (text, n = 24) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** Every domain with its tasks: live tasks first, then the tasks in preparation. With `plan`, live
 * tasks that the current plan retires are left out. */
export function coverageGroups(index, plan = true) {
  const known = new Map([...LIVE, ...PLANNED].map(([id, domain, label, title]) => [id, { domain, label, title: title || label }]));
  const ids = new Set(DOMAINS.map(([id]) => id));
  const live = new Set(index.tasks.map((t) => t.id));
  const current = index.taxonomy?.version >= 2; // the tasks repository already uses these domains
  const place = (t) => {
    const own = t.taxonomy?.split("/")[0];
    if (current && ids.has(own)) return own;
    return known.get(t.id)?.domain ?? (ids.has(own) ? own : null);
  };
  return DOMAINS.map(([id, name, label]) => ({
    id, name, label, control: id === CONTROL,
    items: [
      ...index.tasks.filter((t) => place(t) === id && (!plan || PLAN.has(t.id)))
        .map((t) => ({ id: t.id, label: known.get(t.id)?.label ?? clip(t.title), title: t.title, since: t.live_since, live: true })),
      ...[...known].filter(([task, k]) => k.domain === id && !live.has(task) && (!plan || PLAN.has(task)))
        .map(([task, k]) => ({ id: task, label: k.label, title: k.title, live: false })),
    ],
  }));
}

/** The disc, with a legend below it. */
export function taxonomyDisc(index) {
  const groups = coverageGroups(index);
  const all = groups.flatMap((g) => g.items);
  const nLive = all.filter((t) => t.live).length, nPlanned = all.length - nLive;
  const linked = new Set(index.taxonomy?.version >= 2 ? index.taxonomy.domains.map((d) => d.id) : []);

  const center = h("div", { class: "disc-center", "aria-hidden": "true" });
  const idle = () => center.replaceChildren(
    h("div", { class: "disc-big" }, String(all.length)),
    h("div", { class: "disc-line" }, "tasks"),
    h("div", { class: "disc-sub" }, nPlanned ? `${nLive} live · ${nPlanned} in preparation` : "all live"));
  const box = h("div", { class: "disc" });
  const clear = () => { box.classList.remove("dim"); box.querySelectorAll(".hl").forEach((el) => el.classList.remove("hl")); idle(); };
  const light = (...els) => { clear(); box.classList.add("dim"); els.forEach((el) => el.classList.add("hl")); };
  const hover = (el, on) => {
    el.addEventListener("mouseenter", on); el.addEventListener("focus", on);
    el.addEventListener("mouseleave", clear); el.addEventListener("blur", clear);
  };

  const weights = groups.map((g) => Math.max(g.items.length, MIN_SLOTS));
  const per = (360 - GAP * groups.length) / d3.sum(weights);
  const domains = s("g"), slots = s("g"), labels = s("g");
  let a = GAP / 2;
  groups.forEach((g, gi) => {
    const a0 = a, a1 = a + per * weights[gi], pad = ((weights[gi] - g.items.length) / 2) * per;
    const live = g.items.filter((t) => t.live).length, planned = g.items.length - live;
    const segment = s("a", { class: "disc-domain", href: linked.has(g.id) ? `#/tasks?area=${g.id}` : null, tabindex: 0, "aria-label": g.name },
      s("path", { d: ring(R.domainIn, R.domainOut, a0, a1) }));
    const arcLength = ((a1 - a0) * Math.PI / 180) * ((R.domainIn + R.domainOut) / 2);
    domains.append(segment);
    labels.append(radial((R.domainIn + R.domainOut) / 2, (a0 + a1) / 2,
      g.label.length > 1 && arcLength < 30 ? [g.label.join(" ").replace("- ", "")] : g.label, "disc-domain-label", false));
    const mine = [];
    g.items.forEach((t, i) => {
      const t0 = a0 + pad + per * i, t1 = t0 + per;
      const kind = !t.live ? "planned" : g.control ? "control" : "live";
      const slot = s("a", { class: `disc-task ${kind}`, href: t.live ? `#/t/${t.id}` : null, tabindex: 0, "aria-label": `${t.title}${t.live ? "" : " (in preparation)"}` },
        s("path", { d: ring(R.taskIn, R.taskOut, t0, t1) }));
      const text = radial(R.label, (t0 + t1) / 2, [t.label], `disc-task-label ${kind}`, true);
      hover(slot, () => {
        light(slot, text, segment);
        center.replaceChildren(
          h("div", { class: "disc-title" }, t.title),
          h("div", { class: "disc-sub" }, t.live ? (t.since ? `Live since ${dayLabel(t.since)}` : "Live") : "In preparation"));
      });
      slots.append(slot); labels.append(text); mine.push(slot, text);
    });
    hover(segment, () => {
      light(segment, ...mine);
      center.replaceChildren(
        h("div", { class: "disc-title" }, g.name),
        h("div", { class: "disc-sub" }, [live ? `${live} live` : null, planned ? `${planned} in preparation` : null].filter(Boolean).join(" · ")));
    });
    a = a1 + GAP;
  });

  idle();
  box.append(s("svg", { viewBox: "-420 -420 840 840", role: "group", "aria-label": "Forecasting tasks by domain" }, domains, slots, labels), center);
  const key = (cls, text) => h("span", {}, h("i", { class: `disc-key ${cls}` }), text);
  return h("figure", { class: "disc-figure" }, box,
    h("figcaption", { class: "disc-legend" },
      key("live", "Live"),
      nPlanned ? key("planned", "In preparation") : null,
      key("control", "Control: market prices")));
}
