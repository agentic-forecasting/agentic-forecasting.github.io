// Hash router: #/ overview, #/tasks, #/t/<task> a task, #/t/<task>/<date> a run day, #/d/<domain>,
// #/methods, #/team, and #/analysis (linked from the footer only).
import { analysisPage } from "./analysis.js";
import { GITHUB, RESULTS } from "./config.js";
import { load } from "./data.js";
import { dayPage } from "./day.js";
import { methods } from "./methods.js";
import { teamPage } from "./team.js";
import { domainPage, overview } from "./overview.js";
import { taskPage } from "./task.js";
import { tasksPage } from "./tasks.js";
import { h, redraws, setSystems } from "./util.js";

const app = document.getElementById("app");
const nav = document.getElementById("nav");

function renderNav(path) {
  const link = (href, text, active, cls) =>
    h("a", { href, class: cls, target: cls === "ext" ? "_blank" : null, rel: cls === "ext" ? "noopener" : null, "aria-current": active ? "page" : null }, text);
  nav.replaceChildren(...[
    link("#/", "Overview", path === "/", "home"),
    link("#/tasks", "Tasks", path === "/tasks" || path.startsWith("/t/") || path.startsWith("/d/")),
    link("#/methods", "Methods", path === "/methods"),
    link("#/team", "Team", path === "/team"),
    link(`https://huggingface.co/datasets/${RESULTS}`, "Data", false, "ext"),
    GITHUB ? link(GITHUB, "Tasks repo", false, "ext") : null,
  ].filter(Boolean));  // replaceChildren would show a null as text
}

let lastPath = null;
async function route() {
  const [path, query] = (location.hash.slice(1) || "/").split("?");
  const params = new URLSearchParams(query || "");
  renderNav(path);
  if (path !== lastPath) window.scrollTo(0, 0);
  lastPath = path;
  redraws.length = 0;
  app.replaceChildren(h("div", { class: "loading" }, "Loading…"));
  try {
    const index = await load("index.json");
    setSystems(index.systems);
    document.getElementById("generated").textContent =
      `Data updated ${new Date(index.generated_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`;
    const day = path.match(/^\/t\/([\w-]+)\/(\d{4}-\d{2}-\d{2})$/);
    const domain = path.match(/^\/d\/([\w-]+)$/);
    const task = path.match(/^\/t\/([\w-]+)$/);
    if (day) await dayPage(app, index, day[1], day[2], params);
    else if (domain) await domainPage(app, index, domain[1], params);
    else if (task) await taskPage(app, index, task[1], params);
    else if (path === "/analysis") await analysisPage(app, index, params);
    else if (path === "/methods") methods(app, index);
    else if (path === "/team") teamPage(app);
    else if (path === "/tasks") tasksPage(app, index, params);
    else overview(app, index);
    redraws.forEach((draw) => draw());
    // a link to part of a page, such as a system's card on the methods page, lands on it and
    // marks it for a moment
    const target = params.get("at") && document.getElementById(params.get("at"));
    if (target) {
      target.scrollIntoView({ block: "start" });
      if (!target.classList.contains("section-head")) {
        target.classList.remove("flash");
        requestAnimationFrame(() => target.classList.add("flash"));
      }
    }
  } catch (error) {
    app.replaceChildren(h("p", { class: "error" }, `Could not load this page: ${error.message}`));
  }
}

let pending;
window.addEventListener("resize", () => {
  clearTimeout(pending);
  pending = setTimeout(() => redraws.forEach((draw) => draw()), 120);
});
window.addEventListener("hashchange", (event) => {
  // Query-only changes come from a page's own controls, which re-render themselves.
  const [before] = new URL(event.oldURL).hash.split("?");
  const [after] = location.hash.split("?");
  if (before !== after) route();
});
document.getElementById("theme-toggle").addEventListener("click", () => {
  const root = document.documentElement;
  const dark = root.dataset.theme === "dark" || (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  redraws.forEach((draw) => draw());
});

await route();
