// Assemble a portable, no-admin RELAX NG toolchain under tools/ (gitignored) so
// `npm run validate-external` can run the TEI ODD -> RNG validation that
// validate-external-profiles otherwise records as "skipped".
//
// Downloads: a Temurin JRE, Saxon-HE (self-contained 10.x), jing, the TEI
// Stylesheets (odd2odd/odd2relax), and the TEI P5 source (p5subset.xml); writes
// a `jing` shim; compiles both project ODDs to RNG. Idempotent — skips a step if
// its output already exists.
//
// Windows-only for the toolchain itself (matches this repo's original working
// machine). On Linux/WSL the apt route is simpler, and on macOS use the
// precompiled-schema escape hatch — see docs/EXTERNAL_VALIDATION.md. The pins
// can be re-checked on any platform without downloading: --verify-pins.
//
// Usage: npm run setup-external-tools [-- --verify-pins]

import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  JING_SHA256,
  JING_URL,
  JRE_SHA256,
  JRE_URL,
  P5_SHA256,
  P5_URL,
  PINS,
  SAXON_SHA256,
  SAXON_URL,
  SCH_BASE,
  SCH_FILES,
  TEI_STYLESHEETS_ODD2ODD_SHA256,
  TEI_STYLESHEETS_SHA256,
  TEI_STYLESHEETS_URL
} from "./lib/external-tools-pins.mjs";

const root = process.cwd();
const T = path.join(root, "tools");
const JAVA = path.join(T, "jdk", "bin", "java.exe");
const SAXON = path.join(T, "saxon", "saxon-he.jar");
const JING = path.join(T, "jing", "jing.jar");
const SS = path.join(T, "tei-stylesheets", "xml", "tei", "stylesheet", "odds");
const P5 = path.join(T, "p5subset.xml");
const SCHE = path.join(T, "schematron");

// Re-check every pin without downloading: each URL must answer, and the
// printed table shows exactly which version and SHA-256 it is pinned to.
async function verifyPins() {
  let failed = 0;
  for (const pin of PINS) {
    let status;
    try {
      const response = await fetch(pin.url, { method: "HEAD", redirect: "follow" });
      status = `HTTP ${response.status}`;
      if (!response.ok) failed++;
    } catch (error) {
      status = error.message || String(error);
      failed++;
    }
    console.log(`${pin.sha256.slice(0, 12)}…  ${pin.name} ${pin.version}  ${status}  ${pin.url}`);
  }
  if (failed) throw new Error(`${failed} pin URL(s) unreachable`);
  console.log(`All ${PINS.length} pins reachable and SHA-256-pinned.`);
}

async function sha256File(file) {
  return createHash("sha256").update(await fs.readFile(file)).digest("hex");
}

async function assertSha256(file, expected) {
  const actual = await sha256File(file);
  if (actual !== expected.toLowerCase()) {
    throw new Error(`sha256 mismatch for ${path.relative(root, file)}: expected ${expected}, got ${actual}`);
  }
}

async function download(url, dest, sha256) {
  if (existsSync(dest)) {
    await assertSha256(dest, sha256);
    console.log(`  have ${path.relative(root, dest)} (sha256 ok)`);
    return;
  }
  console.log(`  fetch ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed (${res.status}): ${url}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, Buffer.from(await res.arrayBuffer()));
  await assertSha256(dest, sha256);
  console.log(`  verified ${path.relative(root, dest)} (sha256 ok)`);
}

function ps(command) {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`powershell failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}

function fileUri(file) {
  return `file:///${path.resolve(file).replace(/\\/g, "/")}`;
}

// Download + extract a zip whose single top-level folder is renamed to `into`.
async function verifyJreInstall(into) {
  const release = await fs.readFile(path.join(into, "release"), "utf8");
  if (!release.includes('FULL_VERSION="21.0.11+10-LTS"') || !release.includes('IMAGE_TYPE="JRE"')) {
    throw new Error(`${path.relative(root, into)} is not the pinned Temurin JRE 21.0.11+10 image`);
  }
  console.log(`  have ${path.relative(root, into)} (Temurin JRE 21.0.11+10 ok)`);
}

async function verifyTeiStylesheetsInstall(into) {
  await assertSha256(path.join(into, "xml", "tei", "stylesheet", "odds", "odd2odd.xsl"), TEI_STYLESHEETS_ODD2ODD_SHA256);
  console.log(`  have ${path.relative(root, into)} (TEI Stylesheets 7.60.0 ok)`);
}

async function unzipSingle(url, zip, into, sha256, verifyExisting) {
  if (existsSync(into)) {
    if (verifyExisting) await verifyExisting(into);
    else console.log(`  have ${path.relative(root, into)}`);
    return;
  }
  await download(url, zip, sha256);
  const tmp = `${into}-tmp`;
  ps(`Expand-Archive -Path '${zip}' -DestinationPath '${tmp}' -Force`);
  const entries = await fs.readdir(tmp);
  const inner = entries.length === 1 ? path.join(tmp, entries[0]) : tmp;
  await fs.rename(inner, into).catch(async () => { await fs.cp(inner, into, { recursive: true }); });
  await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  await fs.rm(zip, { force: true });
  if (verifyExisting) await verifyExisting(into);
}

function compileOdd(oddRel, rngName) {
  const odd = path.join(root, oddRel);
  const expanded = path.join(T, "rng", `${rngName}.expanded.odd`);
  const outUri = `${fileUri(path.join(T, "rng"))}/`;
  const run = (args) => {
    const r = spawnSync(JAVA, ["-jar", SAXON, ...args], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`saxon failed: ${r.stderr || r.stdout}`);
  };
  run([`-s:${odd}`, `-xsl:${path.join(SS, "odd2odd.xsl")}`, `-o:${expanded}`, `defaultSource=${fileUri(P5)}`]);
  run([`-s:${expanded}`, `-xsl:${path.join(SS, "odd2relax.xsl")}`, `-o:${path.join(T, "rng", "_main.out")}`, `outputDir=${outUri}`]);
}

// Extract the ODD's Schematron (its <sch:pattern> blocks), then compile it to an
// SVRL-emitting XSLT with the ISO Schematron skeleton (3 Saxon stages), so the
// harness can run the constraints with a real engine.
async function compileSchematron(oddRel, schName) {
  const out = path.join(SCHE, `${schName}.svrl.xsl`);
  if (existsSync(out)) { console.log(`  have ${path.relative(root, out)}`); return; }
  const odd = await fs.readFile(path.join(root, oddRel), "utf8");
  const patterns = [...odd.matchAll(/<sch:pattern[\s\S]*?<\/sch:pattern>/g)].map(m => m[0]);
  if (!patterns.length) { console.log(`  no <sch:pattern> in ${oddRel}; skipping`); return; }
  const sch = `<sch:schema xmlns:sch="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">\n  <sch:ns prefix="tei" uri="http://www.tei-c.org/ns/1.0"/>\n${patterns.join("\n")}\n</sch:schema>\n`;
  const schFile = path.join(SCHE, `${schName}.sch`);
  await fs.writeFile(schFile, sch, "utf8");
  const run = (src, xsl, dst) => {
    const r = spawnSync(JAVA, ["-jar", SAXON, `-s:${src}`, `-xsl:${xsl}`, `-o:${dst}`], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`saxon failed: ${r.stderr || r.stdout}`);
  };
  const s1 = path.join(SCHE, `${schName}._1.sch`);
  const s2 = path.join(SCHE, `${schName}._2.sch`);
  run(schFile, path.join(SCHE, "iso_dsdl_include.xsl"), s1);
  run(s1, path.join(SCHE, "iso_abstract_expand.xsl"), s2);
  run(s2, path.join(SCHE, "iso_svrl_for_xslt2.xsl"), out);
}

async function main() {
  if (process.argv.includes("--verify-pins")) {
    await verifyPins();
    return;
  }
  if (process.platform !== "win32") {
    console.error("This script targets Windows. On Linux/WSL: apt install default-jre-headless tei-xsl jing; on macOS use the precompiled-schema escape hatch; --verify-pins works everywhere. See docs/EXTERNAL_VALIDATION.md.");
    process.exit(1);
  }
  await fs.mkdir(path.join(T, "rng"), { recursive: true });
  await fs.mkdir(path.join(T, "bin"), { recursive: true });
  await fs.mkdir(SCHE, { recursive: true });

  console.log("Java (Temurin JRE 21):");
  await unzipSingle(JRE_URL, path.join(T, "jre.zip"), path.join(T, "jdk"), JRE_SHA256, verifyJreInstall);
  console.log("Saxon-HE 10.9:"); await download(SAXON_URL, SAXON, SAXON_SHA256);
  console.log("jing:"); await download(JING_URL, JING, JING_SHA256);
  console.log("p5subset.xml (TEI P5 4.11.0):"); await download(P5_URL, P5, P5_SHA256);
  console.log("TEI Stylesheets:");
  await unzipSingle(TEI_STYLESHEETS_URL, path.join(T, "tei-xsl.zip"), path.join(T, "tei-stylesheets"),
    TEI_STYLESHEETS_SHA256, verifyTeiStylesheetsInstall);

  // jing shim so `where jing` resolves for validate-external-profiles.
  await fs.writeFile(path.join(T, "bin", "jing.cmd"),
    `@"%~dp0..\\jdk\\bin\\java.exe" -jar "%~dp0..\\jing\\jing.jar" %*\r\n`, "utf8");

  console.log("Compiling ODD -> RNG:");
  compileOdd("data/schema/tei-archival-profile.odd.xml", "csl-tei-archival-profile-v0.1");
  compileOdd("data/schema/tei-lex0-profile.odd.xml", "csl-tei-lex0-profile-v0.1");

  console.log("Schematron skeleton + Lex-0 SVRL transform:");
  for (const [f, sha256] of SCH_FILES) await download(`${SCH_BASE}/${f}`, path.join(SCHE, f), sha256);
  await compileSchematron("data/schema/tei-lex0-profile.odd.xml", "csl-tei-lex0");

  console.log("Done. tools/ ready. Run: npm run validate-external");
}

main().catch(error => { console.error(error.message || error); process.exit(1); });
