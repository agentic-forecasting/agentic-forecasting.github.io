// The team page: students in author order, then advisors.
import { h, sectionHead } from "./util.js";

const TEAM = [
  ["Students", ["Weichen Zhang", "Hrithik Mhatre", "Yu-Heng Lai", "Riona Pampati"]],
  ["Advisors", ["Yian Ma", "Rose Yu"]],
];

const initials = (name) => name.split(/[\s-]+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 3);
const card = (name) => h("li", { class: "team-card" },
  h("span", { class: "team-initials", "aria-hidden": "true" }, initials(name)), h("span", { class: "team-name" }, name));

export function teamPage(app) {
  app.replaceChildren(h("section", { class: "section" },
    sectionHead("team", "Team"),
    TEAM.map(([group, names]) => h("div", { class: "team-group" },
      h("h3", { class: "team-role" }, group),
      h("ul", { class: "team-grid" }, names.map(card))))));
  document.title = "Team · Forecasting the Real World with AI Agents";
}
