import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compareManifests, hashTree, sha256 } from "../scripts/lib/determinism.mjs";

function tempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "csl-determinism-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

test("sha256 matches the known vector for 'abc'", () => {
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("identical trees produce an identical aggregate", () => {
  const a = tempTree({ "data/pilot/x.json": "{}\n", "data/pilot/sub/y.txt": "y" });
  const b = tempTree({ "data/pilot/x.json": "{}\n", "data/pilot/sub/y.txt": "y" });
  const ma = hashTree(a, ["data/pilot"]);
  const mb = hashTree(b, ["data/pilot"]);
  assert.equal(ma.aggregate, mb.aggregate);
  assert.equal(ma.fileCount, 2);
  assert.equal(ma.totalBytes, 4);
  assert.ok(compareManifests(ma, mb).equal);
});

test("creation order does not change the aggregate", () => {
  const a = tempTree({ "d/b.txt": "b", "d/a.txt": "a" });
  const bRoot = fs.mkdtempSync(path.join(os.tmpdir(), "csl-determinism-test-"));
  fs.mkdirSync(path.join(bRoot, "d"));
  fs.writeFileSync(path.join(bRoot, "d/a.txt"), "a");
  fs.writeFileSync(path.join(bRoot, "d/b.txt"), "b");
  assert.equal(hashTree(a, ["d"]).aggregate, hashTree(bRoot, ["d"]).aggregate);
});

test("compareManifests separates added, removed and changed files", () => {
  const before = tempTree({ "d/keep.txt": "keep", "d/gone.txt": "gone", "d/edit.txt": "v1" });
  const after = tempTree({ "d/keep.txt": "keep", "d/new.txt": "new", "d/edit.txt": "v2" });
  const diff = compareManifests(hashTree(before, ["d"]), hashTree(after, ["d"]));
  assert.equal(diff.equal, false);
  assert.deepEqual(diff.added, ["d/new.txt"]);
  assert.deepEqual(diff.removed, ["d/gone.txt"]);
  assert.deepEqual(diff.changed, ["d/edit.txt"]);
});

test("a missing watched directory contributes nothing rather than throwing", () => {
  const root = tempTree({ "d/x.txt": "x" });
  const manifest = hashTree(root, ["d", "absent"]);
  assert.equal(manifest.fileCount, 1);
  assert.deepEqual(manifest.dirs, ["absent", "d"]);
});
