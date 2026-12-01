// The public Hugging Face dataset the site links its downloads to (see af/site.py and af/publish.py).
export const RESULTS = "Chennzi/agentic-forecasting-results";
// The pages are on GitHub Pages (agentic-forecasting.github.io); the JSON they read, site/,
// stays on the static HF Space that each publish uploads it to, which allows cross-origin
// reads. Previewed locally (python -m af serve), the pages read runs/site at /site.
export const DATA = "https://chennzi-agentic-forecasting.static.hf.space/site";
// The tasks repo (github.com/agentic-forecasting/agentic-forecasting-tasks) is private, so
// the site links to it nowhere. Set its URL again if it becomes public.
export const GITHUB = null;
