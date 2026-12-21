import test from "node:test";
import assert from "node:assert/strict";
import { gitAreaIndex } from "../web/git-area-index.js";

test("large outgoing groups reuse one index and read marker", () => {
  const files = Array.from({length: 59025}, (_, i) =>
    ({path: "reports/assets/" + i, direction: "local", revision: String(i).padStart(64, "0")}));
  const item = {paths: files.map(f => "koi-structure/" + f.path)};
  files.push({...files[0], direction: "outgoing", revision: "older"});
  files.push({...files[0], direction: "incoming", revision: "remote"});
  const index = gitAreaIndex(files, false);
  assert.equal(index.count, 59025);
  assert.equal(index.local, 59025);
  assert.equal(gitAreaIndex(files, true).count, 1);
  assert.equal(gitAreaIndex(files, false), index);
  const marker = index.revision(item);
  assert.equal(marker, index.revision({paths: files.slice(0, 59025).map(f => f.path)}));
  const changed = files.with(0, {...files[0], revision: "new"});
  assert.notEqual(marker, gitAreaIndex(changed, false).revision(item));
  assert.equal(index.revision(item), marker);
});
