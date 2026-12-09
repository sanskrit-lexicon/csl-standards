import test from "node:test";
import assert from "node:assert/strict";
import {
  PINS,
  SCH_BASE,
  SCH_COMMIT,
  SCH_FILES,
  TEI_STYLESHEETS_ODD2ODD_SHA256
} from "../scripts/lib/external-tools-pins.mjs";

test("every external tool pin carries a name, version, https URL and 64-hex SHA-256", () => {
  for (const pin of PINS) {
    assert.ok(pin.name, "name");
    assert.ok(pin.version, `version for ${pin.name}`);
    assert.match(pin.url, /^https:\/\//, `https URL for ${pin.name}`);
    assert.match(pin.sha256, /^[0-9a-f]{64}$/, `sha256 for ${pin.name}`);
  }
});

test("pin URLs are unique: one artifact, one source", () => {
  const urls = PINS.map(pin => pin.url);
  assert.equal(new Set(urls).size, urls.length);
});

test("the Schematron skeleton is commit-pinned and every file is content-pinned", () => {
  assert.match(SCH_COMMIT, /^[0-9a-f]{40}$/);
  assert.ok(SCH_BASE.includes(SCH_COMMIT));
  assert.equal(SCH_FILES.size, 4);
  for (const [file, sha256] of SCH_FILES) {
    assert.match(file, /\.xsl$/);
    assert.match(sha256, /^[0-9a-f]{64}$/);
    assert.ok(PINS.some(pin => pin.url === `${SCH_BASE}/${file}` && pin.sha256 === sha256));
  }
});

test("the TEI Stylesheets pin also fixes odd2odd.xsl", () => {
  const pin = PINS.find(pin => pin.name === "TEI Stylesheets");
  assert.ok(pin);
  assert.deepEqual(pin.extra, [{ label: "odd2odd.xsl", sha256: TEI_STYLESHEETS_ODD2ODD_SHA256 }]);
  assert.match(TEI_STYLESHEETS_ODD2ODD_SHA256, /^[0-9a-f]{64}$/);
});
