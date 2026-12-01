export function summarize(rows, field) {
  const values = rows.map((row) => Number(row[field])).filter(Number.isFinite);
  if (!values.length) return { count: 0, sum: null, mean: null, min: null, max: null };
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    count: values.length,
    sum,
    mean: sum / values.length,
    min: Math.min(...values),
    max: Math.max(...values)
  };
}

export function aggregateRows(rows, groupFields, measureField, operation = "sum") {
  if (!Array.isArray(groupFields) || !groupFields.length) {
    throw new Error("预聚合至少需要一个分组字段。");
  }
  if (operation !== "count" && !measureField) {
    throw new Error("当前统计方式需要选择数值字段。");
  }
  const groups = new Map();
  for (const row of rows) {
    const keyValues = groupFields.map((field) => row[field] ?? "");
    const key = JSON.stringify(keyValues);
    if (!groups.has(key)) groups.set(key, { keyValues, rows: [] });
    groups.get(key).rows.push(row);
  }

  return Array.from(groups.values(), (group) => {
    const values = group.rows.map((row) => Number(row[measureField])).filter(Number.isFinite);
    let value;
    if (operation === "count") value = group.rows.length;
    else if (operation === "sum") value = values.reduce((total, item) => total + item, 0);
    else if (operation === "mean") value = values.length ? values.reduce((total, item) => total + item, 0) / values.length : null;
    else if (operation === "min") value = values.length ? Math.min(...values) : null;
    else if (operation === "max") value = values.length ? Math.max(...values) : null;
    else throw new Error("不支持的聚合方式：" + operation);

    const item = {};
    groupFields.forEach((field, index) => { item[field] = group.keyValues[index]; });
    item.value = value;
    item.record_count = group.rows.length;
    return item;
  });
}

export function sortRows(rows, field, direction = "asc") {
  const sign = direction === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const left = a[field];
    const right = b[field];
    if (typeof left === "number" && typeof right === "number") return (left - right) * sign;
    return String(left ?? "").localeCompare(String(right ?? ""), "en") * sign;
  });
}

export function normalizeShares(rows, valueField, outputField = "share") {
  const total = rows.reduce((sum, row) => sum + Number(row[valueField] || 0), 0);
  if (!Number.isFinite(total) || total === 0) throw new Error("总量为 0 或无效，不能计算占比。");
  return rows.map((row) => ({ ...row, [outputField]: Number(row[valueField]) / total }));
}
