// Panels are immutable snapshots. Keep the index only while this panel is in use.
const gitAreaIndexes = new WeakMap();
export function gitAreaIndex(files, incoming) {
  let indexes = gitAreaIndexes.get(files);
  if (!indexes) gitAreaIndexes.set(files, indexes = new Map());
  if (indexes.has(incoming)) return indexes.get(incoming);
  const versions = new Map();
  let local = 0;
  for (const file of files) {
    if ((file.direction === "incoming") !== incoming) continue;
    if (file.direction === "local") local++;
    if (!versions.has(file.path) || file.direction === "local") versions.set(file.path, file.revision);
  }
  const stamps = new WeakMap();
  const index = {
    count: versions.size, local,
    revision(item) {
      if (stamps.has(item.paths)) return stamps.get(item.paths);
      // A compact read marker, never used to authorize a Git operation.
      let stamp = 2166136261;
      for (const path of item.paths) {
        const value = versions.get(path) ?? versions.get(path.replace(/^koi-structure\//, "")) ?? path;
        for (let j = 0; j < value.length; j++) stamp = Math.imul(stamp ^ value.charCodeAt(j), 16777619);
      }
      stamps.set(item.paths, stamp);
      return stamp;
    },
  };
  indexes.set(incoming, index);
  return index;
}
