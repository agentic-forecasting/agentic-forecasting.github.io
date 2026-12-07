// The team, at the bottom of the overview: advisors, then students in author order. The
// emails are the ones in the project's Slack workspace.
import { h, sectionHead } from "./util.js";

const TEAM = [
  ["Advisors", [["Rose Yu", "roseyu@ucsd.edu"], ["Yian Ma", "yianma.ucsd@gmail.com"]]],
  ["Students", [["Weichen Zhang", "weichenzhang339@gmail.com"], ["Hrithik Mhatre", "hmhatre@ucsd.edu"],
    ["Yu-Heng Lai", "yul478@ucsd.edu"], ["Riona Pampati", "rpampati@ucsd.edu"]]],
];

const initials = (name) => name.split(/[\s-]+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 3);
const card = ([name, email]) => h("li", { class: "team-card" },
  h("span", { class: "team-initials", "aria-hidden": "true" }, initials(name)),
  h("span", { class: "team-who" }, h("span", { class: "team-name" }, name), h("a", { class: "team-email", href: `mailto:${email}` }, email)));

export function teamSection() {
  return h("section", { class: "section" },
    sectionHead("team", "Team"),
    TEAM.map(([group, people]) => h("div", { class: "team-group" },
      h("h3", { class: "team-role" }, group),
      h("ul", { class: "team-grid" }, people.map(card)))));
}
