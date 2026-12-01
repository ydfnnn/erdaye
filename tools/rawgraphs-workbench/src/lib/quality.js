const REQUIRED = {
  barchart: ["bars", "size"],
  treemap: ["hierarchy", "size"],
  sankeydiagram: ["source", "target"],
  "ordered-stages": ["order", "label"],
  "state-choropleth": ["state", "value"]
};

export function validateDataset(rows, columns, dataTypes, primaryKey = null) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(rows) || !rows.length) errors.push("数据集没有有效记录。");
  if (!Array.isArray(columns) || !columns.length) errors.push("数据集没有字段。");
  if (primaryKey && rows.some((row) => row[primaryKey] === null || row[primaryKey] === undefined || row[primaryKey] === "")) {
    errors.push("主键字段 " + primaryKey + " 存在空值。");
  }
  if (primaryKey && new Set(rows.map((row) => String(row[primaryKey]))).size !== rows.length) {
    errors.push("主键字段 " + primaryKey + " 存在重复值。");
  }
  const missing = {};
  for (const column of columns) {
    missing[column] = rows.filter((row) => row[column] === null || row[column] === undefined || row[column] === "").length;
    if (missing[column]) warnings.push(column + " 有 " + missing[column] + " 个缺失值。");
    if (dataTypes[column] === "number" && rows.some((row) => row[column] !== null && !Number.isFinite(Number(row[column])))) {
      errors.push("数值字段 " + column + " 含非有限值。");
    }
  }
  return { passed: errors.length === 0, errors, warnings, missing };
}

export function validateMapping(chartId, mapping, columns, dataTypes) {
  const errors = [];
  const required = REQUIRED[chartId] || [];
  for (const dimension of required) {
    const value = mapping[dimension];
    const fields = Array.isArray(value) ? value : [value];
    if (!fields.length || fields.some((field) => !field || !columns.includes(field))) {
      errors.push("必需维度 " + dimension + " 尚未映射到有效字段。");
    }
  }
  if (chartId === "barchart" && mapping.size && dataTypes[mapping.size] !== "number") {
    errors.push("Bar chart 的 size 字段必须是数值。");
  }
  if (chartId === "treemap" && mapping.size && dataTypes[mapping.size] !== "number") {
    errors.push("Treemap 的 size 字段必须是数值。");
  }
  if (chartId === "sankeydiagram" && mapping.size && dataTypes[mapping.size] !== "number") {
    errors.push("Sankey 的 size 字段必须是数值。");
  }
  if (chartId === "ordered-stages" && mapping.order && dataTypes[mapping.order] !== "number") {
    errors.push("顺序阶段图的 order 字段必须是数值。");
  }
  if (chartId === "state-choropleth" && mapping.value && dataTypes[mapping.value] !== "number") {
    errors.push("分级设色图的 value 字段必须是数值。");
  }
  return { passed: errors.length === 0, errors };
}

export function inspectSvg(svg) {
  const errors = [];
  const warnings = [];
  if (!svg || String(svg.tagName).toLowerCase() !== "svg") errors.push("输出根节点不是 SVG。");
  if (svg && !svg.getAttribute("viewBox") && !svg.getAttribute("width")) errors.push("SVG 缺少 viewBox 或 width。");
  const marks = svg ? svg.querySelectorAll("path,rect,circle,polygon,line").length : 0;
  if (!marks) errors.push("SVG 中没有可见图形元素。");

  const geometryAttributes = ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "d", "transform"];
  const invalidGeometry = [];
  if (svg) {
    svg.querySelectorAll("*").forEach((node) => {
      for (const attribute of geometryAttributes) {
        const value = node.getAttribute(attribute);
        if (value && /NaN|Infinity|undefined/.test(value)) invalidGeometry.push(attribute + "=" + value);
      }
    });
  }
  if (invalidGeometry.length) errors.push("SVG 几何属性包含无效值：" + invalidGeometry.slice(0, 3).join("; "));

  const emptyText = svg ? Array.from(svg.querySelectorAll("text")).filter((node) => !node.textContent.trim()).length : 0;
  if (emptyText) warnings.push("SVG 存在 " + emptyText + " 个空文本节点；RAWGraphs 某些坐标轴/图例会保留空占位节点。");
  return { passed: errors.length === 0, errors, warnings, marks, labels: svg ? svg.querySelectorAll("text").length : 0 };
}

export function validateRenderedMarks(chartId, svg, rows, mapping) {
  let expected = null;
  let actual = 0;
  if (chartId === "barchart") {
    expected = new Set(rows.map((row) => String(row[mapping.bars]))).size;
    actual = svg.querySelectorAll(".bars rect").length;
  } else if (chartId === "ordered-stages") {
    expected = rows.length;
    actual = svg.querySelectorAll("#stage-nodes circle").length;
  } else if (chartId === "state-choropleth") {
    expected = rows.length;
    actual = svg.querySelectorAll("#state-map path").length;
  } else if (chartId === "treemap") {
    expected = rows.length;
    actual = svg.querySelectorAll("rect").length;
  } else if (chartId === "sankeydiagram") {
    expected = rows.length;
    actual = svg.querySelectorAll("path").length;
  }
  const passed = expected === null ? actual > 0 : (chartId === "treemap" ? actual >= expected : actual === expected);
  return {
    passed,
    errors: passed ? [] : ["图形标记数量不符合数据映射：期望 " + expected + "，实际 " + actual + "。"],
    expected,
    actual
  };
}

export function validateKnownCase(caseId, rows) {
  const errors = [];
  if (caseId === "CASE-0001" && rows.length !== 15) errors.push("CASE-0001 应有 15 个都市圈记录。");
  if (caseId === "CASE-0002" && rows.length !== 5) errors.push("CASE-0002 阶段表应有 5 条记录。");
  if (["CASE-0003", "CASE-0004", "CASE-0005", "CASE-0006"].includes(caseId)) {
    if (rows.length !== 51) errors.push(caseId + " 应有 51 条州级记录。");
    const total = rows.reduce((sum, row) => sum + Number(row.population_2020 || 0), 0);
    if (total !== 331449281) errors.push(caseId + " 人口总量与 Census Table 2 不一致。");
    if (new Set(rows.map((row) => row.state_fips)).size !== 51) errors.push(caseId + " 的 state_fips 必须唯一。");
  }
  return { passed: errors.length === 0, errors };
}
