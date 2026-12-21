# BUGHUNT FINDINGS — csl-standards — 21.12.2026

_Nightly bug hunt, MG ruling 26-09-2026 (nightly, one repo, auto-fix HIGH). Static focused hunt of
the repo's CODE (`scripts/`, `scripts/lib/`, `test/`, `src/`, `.github/`); vendored copies, lockfiles,
`node_modules/`, `dist/` and data giants skipped. Base: [707ece1](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/). All findings carry file:line and live evidence actually run this night._

Elapsed: ~30 min wall (hunt 00:52→01:04 incl. live probes; report + fix landing in the same run).

---

## Ranked findings

### 🔴 HIGH-1 — `build-full-mw.mjs`: resuming with a different `--chunk-size` silently double-exports records and corrupts coverage to >100%

- **Where:** [scripts/build-full-mw.mjs, resume skip at L330–334](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/build-full-mw.mjs#L330-L334) (done-chunk skip is **positional**: `doneChunks.has(chunkId)`), done-state write at [L351–367](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/build-full-mw.mjs#L351-L367) (`.done.json` records `firstL/lastL/entries` but **no run configuration**), boundary assignment at [L328–329](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/build-full-mw.mjs#L328-L329).
- **Contract broken:** the header comment promises "chunked and resumable" and the manifest says "rerun the same command; chunks with a .done.json are skipped". Chunk identity is the *Nth chunk of the stream*, but resume treats it as *content identity* — nothing pins the chunk geometry (`--chunk-size`/`--stride`) the done state was produced with. Resuming with any other `--chunk-size` shifts every boundary: done chunks are skipped by ID, their record ranges are consumed at the *new* geometry, and later chunks re-export records the skipped chunks already contain. The run **exits 0** and writes corrupted `manifest.json` / `loss-report.json` (the committed record) with coverage above 100%.
- **Live evidence (this night, 8-record synthetic corpus, csl-orig layout):**
  - Run 1 `--chunk-size 4`: `Full-MW export: 8/8 records (100%), 2 chunks` — correct.
  - Run 2 (resume) `--chunk-size 2`: `chunk-00003 entries=2 … chunk-00004 entries=2 … Full-MW export: 12/8 records (150%), 4 chunks` — **exit 0**. Loss report: `totalRecords: 8 exportedEntries: 12 coverage%: 150`. OntoLex chunks contain `mw:L13`, `mw:L16`, `mw:L19`, `mw:L22` **twice each** (4 of 8 records duplicated).
- **Impact:** silent data corruption of the full-corpus export (286 560 real MW records) plus a corrupted provenance record, on a completely plausible operator action (resume after an interrupted run at a different chunk size). Rank HIGH (silent data corruption + false published statistics).
- **Disposition:** CODE bug → auto-fixed in this run per the MG ruling (see **Auto-fix** below; separate PR, same run). No credentials involved → no GTD row required.

### 🟡 MEDIUM-1 — `validate-full-mw.mjs`: the "independent post-run gate" cannot see cross-chunk record corruption

- **Where:** [scripts/validate-full-mw.mjs, whole file](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/validate-full-mw.mjs) — checks are per-chunk TEI Lex-0 RNG + per-document OntoLex profile shape only; grep confirms no `coverage`/`totalRecords`/`firstL`-vs-`lastL` cross-chunk check anywhere in the file.
- **Evidence:** the corrupted 150% build from HIGH-1 passes every per-chunk gate (each chunk individually is valid TEI Lex-0; `tei-gate=PASS:xmllint` on all four). The gate verifies *shape*, never *completeness/no-duplication*.
- **Impact:** the safety net the header advertises ("the independent post-run gate") is blind to exactly the corruption class HIGH-1 produces. Report-only per the ruling (MEDIUM → no code edit this run). Suggested future hardening: assert `exported === totalRecords` and that the concat of per-chunk `[firstL…lastL]` ranges is a gap-free, overlap-free partition of the source record numbers, directly from `.done.json`.

### 🟢 LOW-1 — changelog guards resolve the target repo from `__file__`, not the caller's cwd

- **Where:** [scripts/changelog_duplicate_bullets.py, `repo_root_of(here)` in `main()`](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/changelog_duplicate_bullets.py) and identically in [scripts/changelog_released_headings.py](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/changelog_released_headings.py).
- **Evidence (live):** copying a hostile CHANGELOG fixture into `/tmp/bh-probe` and running the repo's copies from that cwd checked **csl-standards' own CHANGELOG.md** instead ("no duplicated entries"), because `here = dirname(dirname(abspath(__file__)))` pins the repo regardless of cwd. Harmless as deployed (per-repo copies in CI each check their own repo — the deploy contract), but surprising for ad-hoc runs from another checkout/worktree. Report-only.

### 🟢 LOW-2 — `refine-curated-stubs.cjs`: raw stack trace instead of a clean message when curated dirs are missing

- **Where:** [scripts/refine-curated-stubs.cjs, L7–L10](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/refine-curated-stubs.cjs) — `fs.readdirSync(data/pilot/curated/tei)` with no existence check; a missing directory yields an unhandled ENOENT throw. One-shot curation utility, wired in `package.json`; cosmetic robustness only. Report-only.

### 🟢 LOW-3 — `build-full-mw.mjs` indents blank lines (trailing whitespace) in generated TEI chunks

- **Where:** [scripts/build-full-mw.mjs, `chunkTeiDocument` L185](https://github.com/sanskrit-lexicon/csl-standards/blob/707ece15e3b77955255e9c3c897841fba6053f7a/scripts/build-full-mw.mjs#L185) — `entryXml(model).split("\n").map(line => \`      ${line}\`)` pads empty lines too. Artifacts live outside the repo by default and xmllint passes them; purely cosmetic byte hygiene. Report-only.

---

## What verified green (checked, no findings)

- **Syntax sweep:** `node --check` over every `.mjs`/`.js` under `scripts/`+`src/` (excl. `.observablehq` cache) — clean; `python3 -m py_compile scripts/*.py` — clean.
- **Test suite:** `npm test` — **102 pass, 0 fail, 1 skip** (pySHACL engine negative test skipped by design when the engine is absent; structural negatives all pass).
- **Secrets scan:** regex sweep over scripts/src/test/docs/config for API keys, tokens, `AKIA`/`ghp_`/`sk-`/Bearer patterns — clean. No committed credentials.
- **No swallowed errors:** no empty `catch {}` anywhere; every `catch` either records, wraps with context, or exits non-zero. Validator exit-code contracts (`validate-external.mjs` `r.status ?? 1`; `validate-external-profiles.mjs` `--strict` fails on skipped) verified correct by read.
- **Adversarial live probes, changelog guards** (both copied into a fixture repo so their `__file__` resolution targets it): duplicate-bullet catch → **exit 1** ✓; released-heading deletion (working-tree and `--staged` modes) → **exit 1** with exact version + line ✓; allowlist hatch (`.changelog-heading-remove-allow`) → removes exactly the allowed version ✓; nested-label placeholder skip counts exact (`{nested-label: 2}`, 0 false dupes) ✓. Push-path and fork-point logic read line-by-line — correct (`CHANGELOG_GUARD_BASE` compared literally; moving bases merged at `git merge-base`).
- **Download pinning:** `setup-external-tools.mjs` verifies SHA-256 of every downloaded JRE/Saxon/jing/P5/TEI-stylesheets artifact *after* download and on cache reuse (`assertSha256`); pin table test green.
- **Byte-equality sync gates:** `validate-pilot.mjs` byte-compares every `data/pilot/*.json` against its `src/data/pilot/` twin and pins counts (250 cases, 15 review cases); `check-determinism.mjs` snapshots/restores the pilot corpus around two full pipeline runs and refuses a dirty tree.
- **Turtle/JSON-LD escaping:** `ttlString`/`str` use `JSON.stringify` escaping — valid Turtle; register TTL exporter sorts every list and iterates maps in sorted key order (byte-stability contract holds).
- **CI workflows:** `changelog-lint.yml`, `ci.yml`, `dependabot-auto-merge.yml` (major bumps excluded from auto-merge), `paper-priv-guard.yml` (fail-closed allowlist comment contract, deletions always pass, issue-on-push) — wiring read end-to-end, no dead triggers, pinned actions.
- **Dashboard data wiring:** every `FileAttachment` target resolves (the two apparent misses, `../locales-*.json`, exist at `src/` root — false positives re-checked).

## Auto-fix (PHASE 3, this run)

HIGH-1 gets a minimal fix in a second worktree off origin/main, same run: stamp each `.done.json`
with the chunk geometry it was produced under (`chunkSize`, `stride`) and refuse a mismatched resume
loudly (exit 1) instead of silently misaligning. Verification: the exact 150% probe above must
convert to a clean refusal, and a same-command resume must still skip done chunks and complete
`8/8 (100%)`. Result recorded in the fix PR; max 3 attempts, revert+record on failed verification.

_Repo: [sanskrit-lexicon/csl-standards](https://github.com/sanskrit-lexicon/csl-standards) · Hunt by GLM-5.3-Flash (zai-coding-plan), nightly auto-fix ruling MG 26-09-2026._

_Dr. Mārcis Gasūns_
