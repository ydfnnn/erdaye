import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { parseCSV } from "../src/lib/csv.js";
import { aggregateRows, normalizeShares, summarize } from "../src/lib/transforms.js";
import { validateDataset, validateMapping, validateKnownCase, inspectSvg } from "../src/lib/quality.js";
import { applySCIMGTheme, attachSvgMetadata } from "../src/lib/styleAdapter.js";

const csv = fs.readFileSync("public/samples/us-states-2020-population.csv", "utf8");
const parsed = parseCSV(csv);

test("CSV parser preserves FIPS identifiers and numeric population values", () => {
  assert.equal(parsed.rows.length, 51);
  assert.equal(parsed.rows[0].state_fips, "01");
  assert.equal(parsed.dataTypes.state_fips, "string");
  assert.equal(parsed.dataTypes.population_2020, "number");
});

test("Census state population total matches the official 50 states plus DC total", () => {
  const stats = summarize(parsed.rows, "population_2020");
  assert.equal(stats.sum, 331449281);
  assert.equal(stats.count, 51);
});

test("region aggregation preserves total population", () => {
  const result = aggregateRows(parsed.rows, ["region"], "population_2020", "sum");
  assert.equal(result.length, 4);
  assert.equal(result.reduce((sum, row) => sum + row.value, 0), 331449281);
});

test("mean and count aggregations are explicit and reproducible", () => {
  const rows = [{ group: "A", n: 2 }, { group: "A", n: 4 }, { group: "B", n: 10 }];
  const means = aggregateRows(rows, ["group"], "n", "mean");
  const counts = aggregateRows(rows, ["group"], null, "count");
  assert.equal(means.find((row) => row.group === "A").value, 3);
  assert.equal(counts.find((row) => row.group === "A").value, 2);
});

test("share normalization sums to one without mutating source rows", () => {
  const source = [{ label: "a", amount: 2 }, { label: "b", amount: 3 }];
  const normalized = normalizeShares(source, "amount");
  assert.ok(Math.abs(normalized.reduce((sum, row) => sum + row.share, 0) - 1) < 1e-12);
  assert.equal(source[0].share, undefined);
});

test("dataset, mapping and case invariants pass for the Census cases", () => {
  assert.equal(validateDataset(parsed.rows, parsed.columns, parsed.dataTypes, "state_fips").passed, true);
  assert.equal(validateMapping("barchart", { bars: "region", size: "population_2020" }, parsed.columns, parsed.dataTypes).passed, true);
  for (const id of ["CASE-0003", "CASE-0004", "CASE-0005", "CASE-0006"]) {
    assert.equal(validateKnownCase(id, parsed.rows).passed, true);
  }
});

test("invalid CSV headers are rejected", () => {
  assert.throws(() => parseCSV("name,name\na,b"), /重复字段/);
  assert.throws(() => parseCSV("name,,value\na,b,2"), /空字段名/);
});

test("SVG inspection and SC-IMG styling preserve data", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const svg = dom.window.document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100");
  svg.setAttribute("height", "100");
  svg.innerHTML = '<rect id="background" width="100" height="100" fill="#fff"></rect><g id="stage-nodes"><circle r="5"></circle><text>Stage</text></g>';
  const data = [{ stage: "A", value: 4 }];
  const snapshot = JSON.stringify(data);
  applySCIMGTheme(svg, { chartId: "ordered-stages" });
  attachSvgMetadata(svg, { case_id: "TEST", source_sha256: "abc" });
  assert.equal(JSON.stringify(data), snapshot);
  assert.equal(svg.getAttribute("data-scimg-profile"), "SP-001");
  assert.equal(svg.querySelectorAll("metadata").length, 1);
  assert.equal(inspectSvg(svg).passed, true);
});
