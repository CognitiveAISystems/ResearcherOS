// Canvas organization and history, adapted from ResearchOS.html.
// Canvas metadata is local to this installation; the research files retain their tree format.
const KEY = "researchos.canvas-organizer.v1";
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; }
  catch { return {}; }
}
const saved = load();
export const organizer = {
  groups: saved.groups ?? [],
  history: saved.history ?? [],
  offsets: saved.offsets ?? {},
  selection: new Set(),
  view: null,
  clipboard: null,
  moving: null,
};

export function commitCanvas(label, projectId, nodeIds = [], detail = "") {
  organizer.history.unshift({ label, projectId, nodeIds, detail, date: new Date().toISOString() });
  organizer.history.length = Math.min(100, organizer.history.length);
  localStorage.setItem(KEY, JSON.stringify({
    groups: organizer.groups, history: organizer.history, offsets: organizer.offsets,
  }));
}

