// Every page reads static JSON: runs/site at /site when previewed locally (python -m af
// serve), the HF Space's site/ when deployed. Downloads link to the results dataset, which
// asks visitors to request access.
import { DATA, RESULTS } from "./config.js";

const HF = `https://huggingface.co/datasets/${RESULTS}`;
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const BASE = LOCAL ? "/site" : DATA;

export const fileUrl = (path) => `${HF}/resolve/main/${path}`;
export const treeUrl = (path) => `${HF}/tree/main/${path}`;

const cache = new Map();
export function load(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(`${BASE}/${path}`, { cache: "no-cache" }).then((response) => {
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      return response.json();
    }));
  }
  return cache.get(path);
}
