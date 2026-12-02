import "./styles.css";
import { chart } from "@rawgraphs/rawgraphs-core";
import { barchart, treemap, sankeydiagram } from "@rawgraphs/rawgraphs-charts";
import cases from "./data/cases.json";
import { parseCSV, sha256 } from "./lib/csv.js";
import { aggregateRows } from "./lib/transforms.js";
import { validateDataset, validateMapping, inspectSvg, validateKnownCase, validateRenderedMarks } from "./lib/quality.js";
import { applySCIMGTheme, attachSvgMetadata } from "./lib/styleAdapter.js";
import { orderedStages } from "./charts/orderedStages.js";
import { setStateTopology, stateChoropleth } from "./charts/stateChoropleth.js";
import topology from "us-atlas/states-10m.json";

setStateTopology(topology);

const $ = (selector) => document.querySelector(selector);
const state = {
  rows: [],
  originalRows: [],
  columns: [],
  dataTypes: {},
  sourceText: "",
  sourceName: "",
  caseId: null,
  caseConfig: null,
  mappingPreset: {},
  transform: null,
  derived: false,
  lastSvg: null,
  lastMetadata: null
};

const chartImplementations = {
  barchart,
  treemap,
  sankeydiagram,
  "ordered-stages": orderedStages,
  "state-choropleth": stateChoropleth
};

function safeText(element, value) {
  element.textContent = value == null ? "" : String(value);
}

function setStatus(message, kind = "neutral") {
  const node = $("#status");
  node.textContent = message;
  node.dataset.kind = kind;
}

function sampleUrl(path) {
  return path.replace(/^\//, "./");
}

function populateCases() {
  const select = $("#case-select");
  select.innerHTML = "";
  for (const item of cases) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.id + " · " + item.title;
    select.appendChild(option);
  }
}

function populateSelect(select, values, selectedValue = "") {
  select.innerHTML = "";
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "请选择字段";
  select.appendChild(empty);
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  }
  if (selectedValue && values.includes(selectedValue)) select.value = selectedValue;
}

function renderSummary() {
  const summary = $("#dataset-summary");
  const numeric = state.columns.filter((field) => state.dataTypes[field] === "number").length;
  const missing = Object.values(state.missingByColumn || {}).reduce((sum, value) => sum + value, 0);
  summary.innerHTML = "";
  [
    [state.rows.length, "记录"],
    [state.columns.length, "字段"],
    [numeric, "数值字段"],
    [missing, "缺失单元格"]
  ].forEach(([value, label]) => {
    const item = document.createElement("div");
    item.className = "summary-item";
    const strong = document.createElement("strong");
    strong.textContent = Number(value).toLocaleString("en-US");
    const small = document.createElement("span");
    small.textContent = label;
    item.append(strong, small);
    summary.appendChild(item);
  });
}

function renderPreview() {
  const table = $("#preview-table");
  table.innerHTML = "";
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const field of state.columns) {
    const th = document.createElement("th");
    th.textContent = field + " · " + state.dataTypes[field];
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  const tbody = document.createElement("tbody");
  state.rows.slice(0, 8).forEach((row) => {
    const tr = document.createElement("tr");
    for (const field of state.columns) {
      const td = document.createElement("td");
      const value = row[field];
      td.textContent = value instanceof Date ? value.toISOString().slice(0, 10) : (value == null ? "—" : String(value));
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  table.append(thead, tbody);
}

function renderTransformFields() {
  const strings = state.columns.filter((field) => state.dataTypes[field] === "string");
  const numeric = state.columns.filter((field) => state.dataTypes[field] === "number");
  populateSelect($("#group-field"), strings.length ? strings : state.columns);
  populateSelect($("#measure-field"), numeric);
}

function fieldSpec(chartId) {
  const all = state.columns;
  const numeric = all.filter((field) => state.dataTypes[field] === "number");
  const strings = all.filter((field) => state.dataTypes[field] === "string");
  if (chartId === "barchart") return [
    { id: "bars", label: "类别 / Bars", fields: all, value: state.mappingPreset.bars || strings[0] },
    { id: "size", label: "数值 / Size", fields: numeric, value: state.mappingPreset.size || numeric[0] }
  ];
  if (chartId === "treemap") return [
    { id: "hierarchy", label: "层级字段 / Hierarchy（可多选）", fields: all, value: state.mappingPreset.hierarchy || strings.slice(0, 3), multiple: true },
    { id: "size", label: "面积数值 / Size", fields: numeric, value: state.mappingPreset.size || numeric[0] },
    { id: "label", label: "标签 / Label（可选）", fields: all, value: state.mappingPreset.label || "" }
  ];
  if (chartId === "sankeydiagram") return [
    { id: "source", label: "起点 / Source", fields: all, value: state.mappingPreset.source || strings[0] },
    { id: "target", label: "终点 / Target", fields: all, value: state.mappingPreset.target || strings[1] || strings[0] },
    { id: "size", label: "流量权重 / Size", fields: numeric, value: state.mappingPreset.size || numeric[0] }
  ];
  if (chartId === "ordered-stages") return [
    { id: "order", label: "顺序字段 / Order", fields: numeric, value: state.mappingPreset.order || numeric[0] },
    { id: "label", label: "阶段标签 / Label", fields: all, value: state.mappingPreset.label || strings[0] }
  ];
  return [
    { id: "state", label: "州级 FIPS / State ID", fields: all, value: state.mappingPreset.state || all.find((field) => /fips/i.test(field)) || strings[0] },
    { id: "value", label: "数值 / Value", fields: numeric, value: state.mappingPreset.value || numeric[0] },
    { id: "label", label: "显示名称 / Label（可选）", fields: all, value: state.mappingPreset.label || strings.find((field) => /state|name/i.test(field)) || "" }
  ];
}

function renderMappingFields() {
  const container = $("#mapping-fields");
  container.innerHTML = "";
  if (!state.rows.length) return;
  for (const spec of fieldSpec($("#chart-type").value)) {
    const label = document.createElement("label");
    label.className = "field";
    const span = document.createElement("span");
    span.textContent = spec.label;
    const select = document.createElement("select");
    select.id = "map-" + spec.id;
    if (spec.multiple) {
      select.multiple = true;
      select.size = Math.min(5, Math.max(3, spec.fields.length));
    }
    const fields = spec.id === "hierarchy" && spec.multiple ? spec.fields : ["", ...spec.fields];
    for (const field of fields) {
      const option = document.createElement("option");
      option.value = field;
      option.textContent = field || "不使用";
      select.appendChild(option);
    }
    if (spec.multiple) {
      const selected = Array.isArray(spec.value) ? spec.value : [];
      Array.from(select.options).forEach((option) => { option.selected = selected.includes(option.value); });
    } else if (spec.value && spec.fields.includes(spec.value)) {
      select.value = spec.value;
    } else {
      select.value = "";
    }
    label.append(span, select);
    container.appendChild(label);
  }
}

function readMapping() {
  const chartId = $("#chart-type").value;
  const value = (id) => $("#map-" + id)?.value || "";
  const values = (id) => Array.from($("#map-" + id)?.selectedOptions || []).map((option) => option.value).filter(Boolean);
  if (chartId === "barchart") return { bars: value("bars"), size: value("size") };
  if (chartId === "treemap") return { hierarchy: values("hierarchy"), size: value("size"), label: value("label") };
  if (chartId === "sankeydiagram") return { source: value("source"), target: value("target"), size: value("size") };
  if (chartId === "ordered-stages") return { order: value("order"), label: value("label") };
  return { state: value("state"), value: value("value"), label: value("label") };
}

function toRawMapping(chartId, fields) {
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

function visualOptions(chartId) {
  let defaults;
  if (chartId === "barchart") defaults = {
    width: 1040, height: 640, barsOrientation: "horizontal", sortBarsBy: "totalDescending",
    showLegend: false, showSeriesLabels: false, padding: 3, background: "#ffffff"
  };
  else if (chartId === "treemap") defaults = {
    width: 1040, height: 680, showHierarchyLabels: true, showLabelsOutline: false,
    padding: 3, background: "#ffffff"
  };
  else if (chartId === "sankeydiagram") defaults = {
    width: 1040, height: 680, nodesPadding: 20, nodesWidth: 12, alignment: "Left",
    iterations: 8, showValues: true, background: "#ffffff"
  };
  else if (chartId === "ordered-stages") defaults = { width: 1040, height: 460 };
  else defaults = { width: 1040, height: 680 };
  return { ...defaults, ...(state.caseConfig?.visualOptions || {}) };
}

function selectPrimaryKey() {
  return state.columns.find((field) => /(^id$|_id$|_fips$)/i.test(field)) || null;
}

async function loadCsvText(text, name, caseConfig = null, sourcePath = "") {
  const parsed = parseCSV(text);
  state.rows = parsed.rows;
  state.originalRows = parsed.rows.map((row) => ({ ...row }));
  state.columns = parsed.columns;
  state.dataTypes = parsed.dataTypes;
  state.missingByColumn = parsed.missingByColumn;
  state.sourceText = text;
  state.sourceName = name;
  state.caseId = caseConfig?.id || null;
  state.caseConfig = caseConfig;
  state.mappingPreset = caseConfig?.mapping || {};
  state.transform = null;
  state.derived = false;
  state.lastSvg = null;
  state.lastMetadata = null;
  $("#export-svg").disabled = true;
  $("#case-note").innerHTML = "";
  if (caseConfig?.note) safeText($("#case-note"), caseConfig.note);
  renderSummary();
  renderPreview();
  renderTransformFields();
  $("#chart-type").value = caseConfig?.chart || "barchart";
  renderMappingFields();
  $("#quality-report").innerHTML = "";
  $("#chart-container").innerHTML = '<div class="empty">数据已载入，请执行字段映射与渲染</div>';
  setStatus(name + " 已载入：" + parsed.rows.length + " 行 × " + parsed.columns.length + " 列。", "success");

  if (caseConfig?.alternate) {
    const button = document.createElement("button");
    button.className = "text-button";
    button.textContent = "载入该案例的关系边表（Sankey）";
    button.addEventListener("click", async () => {
      try {
        const response = await fetch(sampleUrl(caseConfig.alternate.csv));
        if (!response.ok) throw new Error("无法读取关系 CSV。");
        const alternateText = await response.text();
        const alternate = parseCSV(alternateText);
        state.rows = alternate.rows;
        state.originalRows = alternate.rows.map((row) => ({ ...row }));
        state.columns = alternate.columns;
        state.dataTypes = alternate.dataTypes;
        state.missingByColumn = alternate.missingByColumn;
        state.sourceText = alternateText;
        state.sourceName = caseConfig.alternate.csv.split("/").pop();
        state.mappingPreset = caseConfig.alternate.mapping;
        state.transform = null;
        state.derived = false;
        $("#chart-type").value = caseConfig.alternate.chart;
        renderSummary();
        renderPreview();
        renderTransformFields();
        renderMappingFields();
        setStatus("已切换到 CASE-0002 关系边表；link_weight=1 仅代表一条关系记录。", "success");
      } catch (error) {
        setStatus(error.message, "error");
      }
    });
    $("#case-note").appendChild(button);
  }
}

async function loadCase(caseId) {
  const item = cases.find((entry) => entry.id === caseId);
  if (!item) return;
  $("#case-select").value = item.id;
  try {
    setStatus("正在载入 " + item.id + " …");
    const response = await fetch(sampleUrl(item.csv));
    if (!response.ok) throw new Error("案例 CSV 请求失败：" + response.status);
    await loadCsvText(await response.text(), item.csv.split("/").pop(), item, item.csv);
  } catch (error) {
    setStatus(error.message, "error");
  }
}

function renderQuality(items) {
  const container = $("#quality-report");
  container.innerHTML = "";
  for (const item of items) {
    const block = document.createElement("div");
    block.className = "quality-item " + (item.passed ? "pass" : "fail");
    const heading = document.createElement("strong");
    heading.textContent = (item.passed ? "✓ " : "✕ ") + item.name;
    block.appendChild(heading);
    const messages = [...(item.errors || []), ...(item.warnings || [])];
    if (messages.length) {
      const list = document.createElement("ul");
      messages.forEach((message) => {
        const li = document.createElement("li");
        li.textContent = message;
        list.appendChild(li);
      });
      block.appendChild(list);
    } else {
      const text = document.createElement("span");
      text.textContent = "检查通过";
      block.appendChild(text);
    }
    container.appendChild(block);
  }
}

async function renderChart() {
  if (!state.rows.length) {
    setStatus("请先导入 CSV。", "error");
    return;
  }
  const chartId = $("#chart-type").value;
  const fields = readMapping();
  const mappingCheck = validateMapping(chartId, fields, state.columns, state.dataTypes);
  const dataCheck = validateDataset(state.rows, state.columns, state.dataTypes, selectPrimaryKey());
  const knownCheck = state.caseId && !state.derived ? validateKnownCase(state.caseId, state.rows) : { passed: true, errors: [] };
  if (!mappingCheck.passed || !dataCheck.passed || !knownCheck.passed) {
    renderQuality([
      { name: "数据质量", ...dataCheck },
      { name: "字段映射", ...mappingCheck },
      { name: "案例不变量", ...knownCheck }
    ]);
    setStatus("数据或字段映射未通过，已阻止渲染。", "error");
    return;
  }

  try {
    setStatus("RAWGraphs 正在映射和渲染…");
    const mapping = toRawMapping(chartId, fields);
    const implementation = chartImplementations[chartId];
    const container = $("#chart-container");
    const rawChart = chart(implementation, {
      data: state.rows,
      mapping,
      visualOptions: visualOptions(chartId)
    });
    rawChart.renderToDOM(container);
    const svg = container.querySelector("svg");
    if (!svg) throw new Error("RAWGraphs 未返回 SVG 根元素。");

    const dataSnapshot = JSON.stringify(state.rows);
    const mappingSnapshot = JSON.stringify(mapping);
    const themeEnabled = $("#scimg-toggle").checked;
    if (themeEnabled) {
      applySCIMGTheme(svg, {
        chartId,
        preserveDataColor: Boolean(fields.color || chartId === "treemap" || chartId === "state-choropleth")
      });
    }

    const sourceHash = await sha256(state.sourceText);
    const metadata = {
      case_id: state.caseId || "USER-UPLOAD",
      chart_id: chartId,
      source_file: state.sourceName,
      source_sha256: sourceHash,
      data_rows: state.rows.length,
      mapping: fields,
      transforms: state.transform,
      logic_primary: state.caseConfig?.logic || "待人工判定",
      presentation_tags: state.caseConfig ? [state.caseConfig.tag, ...(state.caseConfig.tags || [])] : [],
      render_engine: "RAWGraphs Core 1.0.0 + RAWGraphs Charts 1.1.0 / erdaye custom charts",
      scimg_profile_id: themeEnabled ? "SP-001" : null,
      scimg_version: themeEnabled ? "1.0.0" : null,
      active_rule_ids: themeEnabled ? ["S01", "S02", "S03", "S04"] : [],
      geography_source: chartId === "state-choropleth" ? "us-atlas 3.0.1 / Census cartographic state boundaries 2017" : null,
      acceptance_status: "pending"
    };
    attachSvgMetadata(svg, metadata);

    const svgCheck = inspectSvg(svg);
    const markCheck = validateRenderedMarks(chartId, svg, state.rows, fields);
    const styleLockCheck = JSON.stringify(state.rows) === dataSnapshot && JSON.stringify(mapping) === mappingSnapshot;
    const geographyCheck = chartId !== "state-choropleth" || Number(svg.getAttribute("data-matched-geometries")) === state.rows.length;
    const checks = [
      { name: "数据质量", ...dataCheck },
      { name: "字段映射", ...mappingCheck },
      { name: "案例不变量", ...knownCheck },
      { name: "SVG 结构", ...svgCheck },
      { name: "图形标记数量", ...markCheck },
      { name: "SC-IMG 数据锁定", passed: styleLockCheck, errors: styleLockCheck ? [] : ["样式适配改变了数据或映射对象。"] },
      { name: "地理匹配", passed: geographyCheck, errors: geographyCheck ? [] : ["地图几何匹配数量与数据记录数不一致。"] }
    ];
    const accepted = checks.every((item) => item.passed);
    metadata.acceptance_status = accepted ? "passed" : "failed";
    metadata.acceptance_checks = checks.map((item) => ({ name: item.name, passed: item.passed, errors: item.errors || [] }));
    attachSvgMetadata(svg, metadata);

    state.lastSvg = svg.outerHTML;
    state.lastMetadata = metadata;
    $("#export-svg").disabled = !accepted;
    renderQuality(checks);
    setStatus(accepted ? "渲染完成：SVG 与数据验收全部通过。" : "渲染完成，但质量门槛未全部通过；暂不允许导出。", accepted ? "success" : "error");
  } catch (error) {
    $("#chart-container").innerHTML = '<div class="empty error-text"></div>';
    safeText($("#chart-container .empty"), error.message);
    state.lastSvg = null;
    $("#export-svg").disabled = true;
    setStatus("渲染失败：" + error.message, "error");
  }
}

function exportSvg() {
  if (!state.lastSvg) return;
  const blob = new Blob([state.lastSvg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const base = (state.caseId || "USER-UPLOAD") + "-" + $("#chart-type").value;
  link.href = url;
  link.download = base + ".svg";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function runAggregation() {
  if (!state.originalRows.length) return;
  try {
    const groupField = $("#group-field").value;
    const measureField = $("#measure-field").value;
    const operation = $("#operation").value;
    const result = aggregateRows(state.originalRows, [groupField], measureField, operation);
    state.rows = result;
    state.columns = [groupField, "value", "record_count"];
    state.dataTypes = { [groupField]: state.dataTypes[groupField] || "string", value: "number", record_count: "number" };
    state.missingByColumn = { [groupField]: 0, value: result.filter((row) => row.value === null).length, record_count: 0 };
    state.mappingPreset = { bars: groupField, size: "value" };
    state.transform = { group_by: [groupField], measure: measureField || null, operation, source_rows: state.originalRows.length, output_rows: result.length };
    state.derived = true;
    renderSummary();
    renderPreview();
    renderMappingFields();
    setStatus("预聚合完成：" + result.length + " 组。原始 CSV 未被覆盖。", "success");
  } catch (error) {
    setStatus(error.message, "error");
  }
}

function resetData() {
  if (!state.originalRows.length) return;
  state.rows = state.originalRows.map((row) => ({ ...row }));
  state.columns = Object.keys(state.rows[0] || {});
  state.dataTypes = parseCSV(state.sourceText).dataTypes;
  state.missingByColumn = parseCSV(state.sourceText).missingByColumn;
  state.mappingPreset = state.caseConfig?.mapping || {};
  state.transform = null;
  state.derived = false;
  renderSummary();
  renderPreview();
  renderTransformFields();
  renderMappingFields();
  setStatus("已恢复原始 CSV 数据。", "success");
}

populateCases();
$("#load-case").addEventListener("click", () => loadCase($("#case-select").value));
$("#case-select").addEventListener("change", () => loadCase($("#case-select").value));
$("#chart-type").addEventListener("change", renderMappingFields);
$("#render").addEventListener("click", renderChart);
$("#export-svg").addEventListener("click", exportSvg);
$("#aggregate").addEventListener("click", runAggregation);
$("#reset-data").addEventListener("click", resetData);
$("#csv-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await loadCsvText(await file.text(), file.name, null);
  } catch (error) {
    setStatus(error.message, "error");
  }
});

loadCase("CASE-0003");
