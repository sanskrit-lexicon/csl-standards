_Created: 09-12-2026 · Last updated: 09-12-2026_

# Reproducibility & artifact-readiness checklist

What this is: the engineering-side artifact probe for this repository's code
pipeline (`npm run build-pilot` + the CI surfaces), mapped to the two ACL
instruments a reviewer actually consults — the ARR [Responsible NLP Research
checklist](https://aclrollingreview.org/responsibleNLPresearch/) (sections B
"scientific artifacts", C "computational experiments") and the classic ACL
[Reproducibility Checklist](https://2021.aclweb.org/calls/reproducibility-checklist/).
It complements, and does not replace, the claim-level discussion in
[PAPER.md](https://github.com/sanskrit-lexicon/csl-standards/blob/main/docs/PAPER.md)
§11 "Validation and Reproducibility".

Every row carries a verdict and the command that recomputes it. Nothing here is
aspirational: a row is ✅ only when the command was run on the probe machine and
passed.

## How to read a verdict

- ✅ verified by the evidence command
- ⚠️ verified with a named limitation (the limitation is part of the verdict)
- ❌ not satisfied

## Probe environment

| Fact | Value |
|---|---|
| Date | 09-12-2026 |
| Machine | macOS (darwin), CPU-only |
| Node / npm | v26.14.0 / 11.21.3 |
| CI | `.github/workflows/ci.yml` — ubuntu-latest, Node 24 |

## Determinism (the headline)

`npm run check-determinism` runs the pipeline of `build-pilot` (all 21 steps
minus the platform-bound schema validator, i.e. 20) twice from a clean tree,
byte-hashes the entire write surface (`data/pilot`, `src/data/pilot`), and
compares both runs with each other and with the committed corpus.

| Manifest | Files | Bytes | Aggregate SHA-256 |
|---|---|---|---|
| committed baseline | 1 619 | 37 981 462 | `6a972ab1f7fe68ee96dc70d7fd6174973b8a0ebbb25ba5e2255bc1c3b8516361` |
| run 1 | 1 616 | 38 342 726 | `4bdd75df5e129abff23d11ce3a3656dc11c2239210be2a22ee344f10f0807687` |
| run 2 | 1 616 | 38 342 726 | `4bdd75df5e129abff23d11ce3a3656dc11c2239210be2a22ee344f10f0807687` |

- **Run-to-run: identical ✅** — the pipeline is deterministic. No wallclock, no
  randomness leaks into any committed output; `SOURCE_DATE_EPOCH` is the only
  timestamp channel ([`scripts/lib/provenance.mjs`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/scripts/lib/provenance.mjs)).
- **Run-to-committed: diverged ⚠️** — 3 files added, 6 removed, 999 changed. The
  root cause is upstream of the exporters: the 250-case sample itself changed
  (`mw-pwg-pwk-saMvaraRa` no longer selected, `mw-pwg-pwk-nirmita` selected
  instead), and every per-case export follows. The sampler is seeded and
  clock-free, so the cause is the sibling input corpus moving since the pilot
  was generated: `hard-cases.json` records `recordCounts.mw = 286 560`, while
  the current `csl-orig` parse reports 286 525 MW records (`v02/mw/mw.txt`
  modified 2026-11-01). The committed corpus only records source **paths**
  (`sources.mw = "../csl-orig/v02/mw/mw.txt"`), not their content or commit, so
  the historical snapshot cannot be checked out and the mismatch cannot be
  attributed beyond this reasoning.

  Verdict: the artifact is **deterministic** but not **reproducible against the
  committed snapshot from today's inputs**; reproducing it requires the corpus
  snapshot that was never recorded. Tracked as a GTD residual (below).
- The one skipped step is `validate-tei-lex0-schema`: the official TEI Lex-0
  v0.9.5 RNG hangs libxml2 < 2.15 forever ([H6196](https://github.com/sanskrit-lexicon/csl-standards/blob/main/docs/A70_LEX0_V095_GAP_VERDICTS.md);
  this box has 2.9.13, CI builds 2.15.4). Skipping is recorded in the report
  (`skippedSteps`), never silent.

## Checklist

### A. Environment & dependencies

| # | Artifact question | ACL concern | Verdict | Evidence |
|---|---|---|---|---|
| A-1 | Is the runtime version floor declared? | environment | ✅ `engines.node >= 20` in [`package.json`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/package.json); exercised on Node 24 (CI) and 26.14 (probe) | `node -e "console.log(require('./package.json').engines)"` |
| A-2 | Are dependencies declared and locked? | code | ✅ `package-lock.json` lockfileVersion 3, 336 package entries, `npm ci` in CI | `node -e "console.log(require('./package-lock.json').lockfileVersion)"` |
| A-3 | Are external tools version- **and** content-pinned? | code | ✅ 9 pins (Temurin JRE 21.0.11+10, Saxon-HE 10.9, jing 20091111, TEI P5 4.11.0, TEI Stylesheets 7.60.0, 4 ISO-Schematron files @ `77dcd36c`) each with SHA-256; all 9 URLs answered HTTP 200 on 09-12-2026 | `npm run verify-external-pins` |
| A-4 | Is heavy compute required? | experiments | ✅ CPU-only, Node stdlib; no GPU, no model weights | `grep -rho 'from "[^"]*"' scripts/*.mjs \| grep -v 'node:\|\./' \| sort -u` → `fs`, `fs/promises`, `path` (Node builtins only, no third-party packages) |

### B. Data & artifacts

| # | Artifact question | ACL concern | Verdict | Evidence |
|---|---|---|---|---|
| B-1 | Is the data shipped with the artifact? | data | ✅ 1 609 tracked files under `data/pilot` (250-case pilot corpus + schema + review reports) | `git ls-files data/pilot \| wc -l` |
| B-2 | Is the data documented (domain, language, counts)? | data | ✅ [`data/pilot/README.md`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/data/pilot/README.md) + [`docs/PROJECT_SPEC.md`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/docs/PROJECT_SPEC.md) | read the two files |
| B-3 | Are license and provenance stated? | data | ✅ CC BY-SA 4.0 ([`LICENSE`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/LICENSE)); the corpus derives from CDSL source dictionaries, whose provenance travels in the generated records | `head -4 LICENSE` |
| B-4 | Is the **input** corpus snapshot recorded? | data | ❌ `hard-cases.json` stores source paths only; `build-pilot` reads sibling checkouts `../csl-orig` and `../csl-atlas` whose state is not part of the artifact | `node -e "console.log(require('./data/pilot/hard-cases.json').sources)"` |

### C. Code & experiments

| # | Artifact question | ACL concern | Verdict | Evidence |
|---|---|---|---|---|
| C-1 | Is the code available under a license? | code | ✅ public repo, CC BY-SA 4.0 | `package.json` `license` field |
| C-2 | Is there one command that regenerates everything? | code | ⚠️ `npm run build-pilot` chains 21 steps, but requires the two sibling corpora (B-4) | `npm run build-pilot` |
| C-3 | Do the tests pass? | experiments | ⚠️ 103 tests, 102 pass, 1 skipped, 0 fail; the skip is the pySHACL engine test, which needs `pip install pyshacl` | `npm test` |
| C-4 | Does CI cover the artifact? | experiments | ⚠️ CI runs `npm test`, 11 validator steps and the site build on ubuntu/Node 24 — it does **not** run `build-pilot` (needs the sibling corpora) | `.github/workflows/ci.yml` |
| C-5 | Is generation deterministic? | experiments | ✅ two consecutive runs byte-identical (table above) | `npm run check-determinism -- --skip validate-tei-lex0-schema` |
| C-6 | Is the committed corpus reproducible? | results | ⚠️ no: divergence listed above, unattributable without the input snapshot | same command |
| C-7 | Does external validation with real engines run? | experiments | ⚠️ not on this macOS box: no Java runtime, no jing, no pySHACL. The harness is documented for Windows (pinned toolchain) and Linux/WSL (apt); pins are verifiable anywhere (A-3) | `java -version; python3 -c "import pyshacl"` |
| C-8 | Are platform-bound validators recorded as such? | experiments | ⚠️ `validate-tei-lex0-schema` hangs on libxml2 < 2.15 (H6196) — skipped and recorded in the determinism report; CI builds the pinned libxml2 | `xmllint --version` |

### D. Results & provenance

| # | Artifact question | ACL concern | Verdict | Evidence |
|---|---|---|---|---|
| D-1 | Are generated results committed? | results | ✅ loss analysis, reports, figures and per-case exports all tracked under `data/pilot` / `src/data/pilot` | `git ls-files data/pilot/figures data/pilot/loss-analysis.json` |
| D-2 | Is provenance reproducible (no wallclock)? | results | ✅ `generatedAt` honours `SOURCE_DATE_EPOCH` and is omitted otherwise; the run-to-run byte identity (C-5) is the operational proof that no clock leaks into pipeline output | `sed -n '1,17p' scripts/lib/provenance.mjs` |
| D-3 | Is any randomness seeded? | results | ✅ the SKD sampler orders by seeded FNV-1a, documented in [`scripts/lib/skd.mjs`](https://github.com/sanskrit-lexicon/csl-standards/blob/main/scripts/lib/skd.mjs) | `grep -n "Math.random\|clock" scripts/lib/skd.mjs` |

## Known gaps (mirrored to Uprava GTD)

1. **Input snapshot not recorded** (B-4, C-6): `build-pilot` consumes sibling
   `csl-orig` + `csl-atlas` checkouts, and the generated corpus pins neither
   their commit nor their content hashes. Fix shape: hash the source files into
   `hard-cases.json` provenance and refresh the pilot once, or add a
   reproducibility CI lane with the corpora mounted.
2. **Two validation layers cannot run on macOS** (C-7, C-8): external
   validation needs a JRE/Saxon/jing/pySHACL; the official Lex-0 RNG needs
   libxml2 ≥ 2.15. Fix shape: run them on a Windows/Linux box after exporter or
   ODD changes, or port `setup-external-tools` to macOS with a system JRE.

Both are parked as dated `@DO` rows in `Uprava/GTD_NEXT_ACTIONS.md`
(§ "Residuals registered 09-12-2026"): **`ZAS`** for the input snapshot,
**`ZAT`** for the macOS validation layers.

## Re-run everything

```bash
npm test                                   # 103 tests
npm run check-determinism -- --skip validate-tei-lex0-schema   # double build, byte-manifests
npm run verify-external-pins               # HEAD-check the 9 pinned tool URLs
```

_Dr. Mārcis Gasūns_
