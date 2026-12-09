// Byte-level determinism helpers for the ACL artifact-readiness check.
//
// A generated tree is "deterministic" when re-running its generator yields a
// byte-identical tree, and "reproducible" when that tree also matches the
// committed one. Manifests are ordered with plain code-unit comparison, never
// locale collation, so the manifest itself is stable across machines.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function walk(absDir, relDir, files) {
  const entries = fs
    .readdirSync(absDir, { withFileTypes: true })
    .sort((a, b) => compareNames(a.name, b.name));
  for (const entry of entries) {
    const abs = path.join(absDir, entry.name);
    const rel = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      walk(abs, rel, files);
    } else if (entry.isFile()) {
      const content = fs.readFileSync(abs);
      files.set(rel, { sha256: sha256(content), bytes: content.length });
    }
  }
}

// Manifest of every file under relDirs (relative to root): per-file SHA-256 and
// size, plus one aggregate hash over the sorted `path\tsha256\tbytes` lines.
export function hashTree(root, relDirs) {
  const files = new Map();
  for (const rel of [...relDirs].sort(compareNames)) {
    const abs = path.join(root, rel);
    if (fs.existsSync(abs)) walk(abs, rel, files);
  }
  const sorted = [...files.entries()].sort((a, b) => compareNames(a[0], b[0]));
  const lines = sorted.map(([rel, meta]) => `${rel}\t${meta.sha256}\t${meta.bytes}\n`);
  return {
    dirs: [...relDirs].sort(compareNames),
    fileCount: sorted.length,
    totalBytes: sorted.reduce((sum, [, meta]) => sum + meta.bytes, 0),
    aggregate: sha256(lines.join("")),
    files: Object.fromEntries(sorted),
  };
}

// File-level diff between two manifests: what appeared, vanished, or changed.
export function compareManifests(expected, actual) {
  const expectedFiles = expected.files || {};
  const actualFiles = actual.files || {};
  const added = Object.keys(actualFiles).filter(rel => !(rel in expectedFiles)).sort(compareNames);
  const removed = Object.keys(expectedFiles).filter(rel => !(rel in actualFiles)).sort(compareNames);
  const changed = Object.keys(expectedFiles)
    .filter(rel => rel in actualFiles && actualFiles[rel].sha256 !== expectedFiles[rel].sha256)
    .sort(compareNames);
  return {
    equal: added.length === 0 && removed.length === 0 && changed.length === 0,
    added,
    removed,
    changed
  };
}

export function summarizeManifest(manifest) {
  return {
    fileCount: manifest.fileCount,
    totalBytes: manifest.totalBytes,
    aggregate: manifest.aggregate
  };
}

export function renderMarkdownTable(headers, rows) {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map(row => `| ${row.join(" | ")} |`)
  ].join("\n");
}
