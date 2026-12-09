#!/usr/bin/env node

// ACL artifact-readiness: prove that `npm run build-pilot` is deterministic
// (two runs, byte-identical output) and that the committed pilot corpus is
// reproducible from it (last run == committed baseline).
//
// Contract: refuse on a dirty pilot corpus; snapshot it; run the pipeline N
// times; compare byte-manifests; restore the snapshot on any divergence so a
// failed check never leaves the tree dirty.
//
// Usage: npm run check-determinism [-- --runs 2] [--skip validate-tei-lex0-schema] [--json data/scale/determinism-report.json]
//
// Steps are read from package.json's `build-pilot` chain (never duplicated
// here); --skip (repeatable or comma-separated) drops platform-bound steps and
// is recorded in the report so a partial run never reads as a full one.

import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  compareManifests,
  hashTree,
  renderMarkdownTable,
  summarizeManifest
} from "./lib/determinism.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// The pipeline's entire write surface: every generated artifact it commits.
const pilotDirs = ["data/pilot", "src/data/pilot"];
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

function parseArgs(argv) {
  const options = { runs: 2, skip: [], json: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--runs") options.runs = Math.max(2, Number(argv[++i]) || 2);
    else if (argv[i] === "--skip") options.skip.push(...String(argv[++i] || "").split(",").filter(Boolean));
    else if (argv[i] === "--json") options.json = argv[++i];
  }
  return options;
}

// The pipeline steps come from the canonical entrypoint itself, so this list
// can never drift from package.json.
async function buildPilotSteps() {
  const pkg = JSON.parse(await fs.readFile(path.join(repoRoot, "package.json"), "utf8"));
  const chain = pkg.scripts?.["build-pilot"];
  if (!chain) throw new Error("package.json has no build-pilot script");
  return chain
    .split("&&")
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      const match = part.match(/^npm run ([\w:-]+)$/);
      if (!match) throw new Error(`Unsupported build-pilot step: ${part}`);
      return match[1];
    });
}

function capture(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with ${result.status}: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: "utf8", stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited with ${result.status}`);
}

async function snapshot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "csl-determinism-"));
  for (const rel of pilotDirs) {
    await fs.cp(path.join(repoRoot, rel), path.join(dir, rel), { recursive: true });
  }
  return dir;
}

async function restore(snap) {
  for (const rel of pilotDirs) {
    await fs.rm(path.join(repoRoot, rel), { recursive: true, force: true });
    await fs.cp(path.join(snap, rel), path.join(repoRoot, rel), { recursive: true });
  }
}

function describeDiff(label, diff) {
  if (diff.equal) return `${label}: identical`;
  const parts = [];
  for (const kind of ["added", "removed", "changed"]) {
    if (diff[kind].length) parts.push(`${kind} ${diff[kind].length}`);
  }
  return `${label}: DIVERGED (${parts.join(", ")})`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const allSteps = await buildPilotSteps();
  const unknown = options.skip.filter(step => !allSteps.includes(step));
  if (unknown.length) throw new Error(`--skip names step(s) not in build-pilot: ${unknown.join(", ")}`);
  const steps = allSteps.filter(step => !options.skip.includes(step));

  const dirty = capture("git", ["status", "--porcelain", "--", ...pilotDirs]);
  if (dirty) throw new Error(`Refusing to run with dirty pilot files:\n${dirty}`);

  const baseline = hashTree(repoRoot, pilotDirs);
  console.log(`baseline: ${baseline.fileCount} files, ${baseline.totalBytes} bytes, aggregate ${baseline.aggregate}`);
  if (options.skip.length) console.log(`skipping: ${options.skip.join(", ")}`);

  const snap = await snapshot();
  const manifests = [];
  // Restore by default: an exception mid-run must leave the tree exactly as found.
  let restoreNeeded = true;
  try {
    for (let i = 1; i <= options.runs; i++) {
      console.log(`\n=== determinism run ${i}/${options.runs}: ${steps.length} build-pilot steps ===`);
      for (const step of steps) run(npmCmd, ["run", step]);
      manifests.push(hashTree(repoRoot, pilotDirs));
      console.log(`run ${i}: ${manifests[i - 1].fileCount} files, aggregate ${manifests[i - 1].aggregate}`);
    }

    const betweenRuns = manifests.slice(1).map(manifest => compareManifests(manifests[0], manifest));
    const vsCommitted = compareManifests(baseline, manifests[manifests.length - 1]);
    const runsIdentical = betweenRuns.every(diff => diff.equal);
    const matchesCommitted = vsCommitted.equal;
    restoreNeeded = !runsIdentical || !matchesCommitted;

    const report = {
      generatedBy: "scripts/check-determinism.mjs",
      command: "npm run build-pilot",
      runs: options.runs,
      steps,
      skippedSteps: options.skip,
      dirs: pilotDirs,
      baseline: summarizeManifest(baseline),
      manifests: manifests.map(summarizeManifest),
      verdicts: { runsIdentical, matchesCommitted },
      diffs: { betweenRuns, vsCommitted }
    };
    const serialized = `${JSON.stringify(report, null, 2)}\n`;
    if (options.json) {
      await fs.mkdir(path.dirname(path.resolve(repoRoot, options.json)), { recursive: true });
      await fs.writeFile(path.resolve(repoRoot, options.json), serialized);
      console.log(`\nreport written to ${options.json}`);
    }

    console.log(`\n${renderMarkdownTable(
      ["run", "files", "bytes", "aggregate"],
      [
        ["committed baseline", String(baseline.fileCount), String(baseline.totalBytes), `\`${baseline.aggregate}\``],
        ...manifests.map((manifest, i) => [`run ${i + 1}`, String(manifest.fileCount), String(manifest.totalBytes), `\`${manifest.aggregate}\``])
      ]
    )}`);
    console.log(`\n${describeDiff("run-to-run", { equal: runsIdentical, added: betweenRuns.flatMap(d => d.added), removed: betweenRuns.flatMap(d => d.removed), changed: betweenRuns.flatMap(d => d.changed) })}`);
    console.log(describeDiff("run-to-committed", vsCommitted));
    if (!runsIdentical || !matchesCommitted) process.exitCode = 1;
  } finally {
    if (restoreNeeded) {
      await restore(snap);
      console.log("pilot corpus restored from snapshot");
    }
    await fs.rm(snap, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
