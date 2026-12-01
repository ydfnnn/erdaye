import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { chart } from "@rawgraphs/rawgraphs-core";
import { barchart, treemap, sankeydiagram } from "@rawgraphs/rawgraphs-charts";
import { parseCSV } from "../src/lib/csv.js";
import { validateDataset, validateMapping, inspectSvg, validateKnownCase, validateRenderedMarks } from "../src/lib/quality.js";
import { applySCIMGTheme, attachSvgMetadata } from "../src/lib/styleAdapter.js";
import { orderedStages } from "../src/charts/orderedStages.js";
import { setStateTopology, stateChoropleth } from "../src/charts/stateChoropleth.js";

const root = process.cwd();
const require = createRequire(import.meta.url);
const topology = require("us-atlas/states-10m.json");
setStateTopology(topology);

const cases = JSON.parse(fs.readFileSync(path.join(root, "src/data/cases.json"), "utf8"));
const implementations = { barchart, treemap, sankeydiagram, "ordered-stages": orderedStages, "state-choropleth": stateChoropleth };
const dom = new JSDOM("<!doctype html><html><body></body></html>");
const document = dom.window.document;
const outputDir = path.join(root, "artifacts/generated");
fs.mkdirSync(outputDir, { recursive: true });

function readSample(url) {
  const file = path.join(root, "public", url.replace(/^\//, ""));
  const text = fs.readFileSync(file, "utf8");
  return { file, text, parsed: parseCSV(text) };
}

function rawMapping(chartId, fields) {
  if (chartId === "barchart") return { bars: { value: fields.bars }, size: { value: fields.size } };
  if (chartId === "treemap") {
    const mapping = { hierarchy: { value: fields.hierarchy }, size: { value: fields.size } };
    if (fields.label) mapping.label = { value: [fields.label] };
    return mapping;
  }
  if (chartId === "sankeydiagram") return { source: { value: fields.source }, target: { value: fields.target }, size: { value: fields.size } };
  if (chartId === "ordered-stages") return { order: { value: fields.order }, label: { value: fields.label } };
  const mapping = { state: { value: fields.state }, value: { value: fields.value } };
  if (fields.label) mapping.label = { value: fields.label };
  return mapping;
}

function getVisualOptions(chartId, caseOptions = {}) {
  let defaults;
  if (chartId === "barchart") defaults = { width: 1040, height: 640, barsOrientation: "horizontal", sortBarsBy: "totalDescending", showLegend: false, padding: 3, background: "#ffffff" };
  else if (chartId === "treemap") defaults = { width: 1040, height: 680, showHierarchyLabels: true, padding: 3, background: "#ffffff" };
  else if (chartId === "sankeydiagram") defaults = { width: 1040, height: 680, nodesPadding: 20, nodesWidth: 12, alignment: "Left", iterations: 8, showValues: true, background: "#ffffff" };
  else if (chartId === "ordered-stages") defaults = { width: 1040, height: 460 };
  else defaults = { width: 1040, height: 680 };
  return { ...defaults, ...caseOptions };
}

function primaryKey(columns) {
  return columns.find((field) => /(^id$|_id$|_fips$)/i.test(field)) || null;
}

function renderOne({ caseId, chartId, fields, parsed, sourceText, sourceName, logic, tags, caseOptions = {}, themed }) {
  const dataCheck = validateDataset(parsed.rows, parsed.columns, parsed.dataTypes, primaryKey(parsed.columns));
  const mappingCheck = validateMapping(chartId, fields, parsed.columns, parsed.dataTypes);
  const caseCheck = validateKnownCase(caseId, parsed.rows);
  if (!dataCheck.passed || !mappingCheck.passed || !caseCheck.passed) {
    throw new Error(caseId + " validation failed: " + JSON.stringify({ dataCheck, mappingCheck, caseCheck }));
  }

  const mapping = rawMapping(chartId, fields);
  const beforeRows = JSON.stringify(parsed.rows);
  const beforeMapping = JSON.stringify(mapping);
  const rawChart = chart(implementations[chartId], {
    data: parsed.rows,
    mapping,
    visualOptions: getVisualOptions(chartId, caseOptions)
  });
  const container = document.createElement("div");
  container.innerHTML = rawChart.renderToString(document);
  const svg = container.querySelector("svg");
  if (!svg) throw new Error(caseId + " did not render an SVG.");

  if (themed) {
    applySCIMGTheme(svg, {
      chartId,
      preserveDataColor: chartId === "treemap" || chartId === "state-choropleth"
    });
  }

  const sourceHash = createHash("sha256").update(sourceText, "utf8").digest("hex");
  const styleLock = JSON.stringify(parsed.rows) === beforeRows && JSON.stringify(mapping) === beforeMapping;
  const geographyMatch = chartId !== "state-choropleth" || Number(svg.getAttribute("data-matched-geometries")) === parsed.rows.length;
  const svgCheck = inspectSvg(svg);
  const markCheck = validateRenderedMarks(chartId, svg, parsed.rows, fields);
  const checks = [
    { name: "dataset", passed: dataCheck.passed, errors: dataCheck.errors },
    { name: "mapping", passed: mappingCheck.passed, errors: mappingCheck.errors },
    { name: "case invariants", passed: caseCheck.passed, errors: caseCheck.errors },
    { name: "svg structure", passed: svgCheck.passed, errors: svgCheck.errors },
    { name: "chart marks", passed: markCheck.passed, errors: markCheck.errors },
    { name: "SC-IMG data lock", passed: styleLock, errors: styleLock ? [] : ["Data or mapping changed during style adaptation."] },
    { name: "geography join", passed: geographyMatch, errors: geographyMatch ? [] : ["Matched geometry count differs from input row count."] }
  ];
  const accepted = checks.every((item) => item.passed);
  const metadata = {
    case_id: caseId,
    chart_id: chartId,
    source_file: sourceName,
    source_sha256: sourceHash,
    data_rows: parsed.rows.length,
    mapping: fields,
    logic_primary: logic,
    presentation_tags: tags,
    render_engine: "RAWGraphs Core 1.0.0 + RAWGraphs Charts 1.1.0 / erdaye custom charts",
    scimg_profile_id: themed ? "SP-001" : null,
    scimg_version: themed ? "1.0.0" : null,
    active_rule_ids: themed ? ["S01", "S02", "S03", "S04"] : [],
    geography_source: chartId === "state-choropleth" ? "us-atlas 3.0.1 / Census cartographic state boundaries 2017" : null,
    acceptance_status: accepted ? "passed" : "failed",
    acceptance_checks: checks
  };
  attachSvgMetadata(svg, metadata);
  if (!accepted) throw new Error(caseId + " SVG acceptance failed: " + JSON.stringify(checks));
  return svg.outerHTML;
}

function writeArtifact(name, svg) {
  fs.writeFileSync(path.join(outputDir, name), svg, "utf8");
}

let count = 0;
for (const item of cases) {
  const { text, parsed, file } = readSample(item.csv);
  for (const themed of [false, true]) {
    const suffix = themed ? "scimg" : "neutral";
    const svg = renderOne({
      caseId: item.id,
      chartId: item.chart,
      fields: item.mapping,
      parsed,
      sourceText: text,
      sourceName: path.basename(file),
      logic: item.logic,
      tags: [item.tag, ...(item.tags || [])],
      caseOptions: item.visualOptions || {},
      themed
    });
    writeArtifact(item.id + "-" + item.chart + "-" + suffix + ".svg", svg);
    count += 1;
  }

  if (item.alternate) {
    const alternate = readSample(item.alternate.csv);
    for (const themed of [false, true]) {
      const suffix = themed ? "scimg" : "neutral";
      const svg = renderOne({
        caseId: item.id,
        chartId: item.alternate.chart,
        fields: item.alternate.mapping,
        parsed: alternate.parsed,
        sourceText: alternate.text,
        sourceName: path.basename(alternate.file),
        logic: item.logic,
        tags: [item.tag],
        themed
      });
      writeArtifact(item.id + "-" + item.alternate.chart + "-" + suffix + ".svg", svg);
      count += 1;
    }
  }
}

console.log("SVG artifacts rendered and accepted: " + count);
console.log("Output: " + outputDir);
