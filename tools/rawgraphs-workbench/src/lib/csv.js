import { csvParseRows } from "d3-dsv";

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function parseCSV(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const parsedRows = csvParseRows(source);
  if (!parsedRows.length || !parsedRows[0].length) {
    throw new Error("CSV 为空或缺少表头。");
  }

  const columns = parsedRows[0].map((value) => String(value ?? "").trim());
  if (columns.some((name) => !name)) {
    throw new Error("CSV 表头存在空字段名。");
  }
  const duplicates = columns.filter((name, index) => columns.indexOf(name) !== index);
  if (duplicates.length) {
    throw new Error("CSV 表头存在重复字段：" + [...new Set(duplicates)].join(", "));
  }

  const rawRows = parsedRows.slice(1).filter((row) => row.some((value) => String(value ?? "").trim() !== ""));
  const malformed = rawRows.findIndex((row) => row.length > columns.length);
  if (malformed >= 0) {
    throw new Error("第 " + (malformed + 2) + " 行字段数超过表头。");
  }

  const objects = rawRows.map((row) => {
    const item = {};
    columns.forEach((column, index) => {
      const value = row[index] === undefined ? "" : String(row[index]).trim();
      item[column] = value === "" ? null : value;
    });
    return item;
  });

  const dataTypes = {};
  for (const column of columns) {
    const values = objects.map((row) => row[column]).filter((value) => value !== null);
    if (/(^|_)(id|fips|code)$/i.test(column)) {
      dataTypes[column] = "string";
    } else if (values.length && values.every((value) => NUMBER_RE.test(value))) {
      dataTypes[column] = "number";
      objects.forEach((row) => {
        if (row[column] !== null) row[column] = Number(row[column]);
      });
    } else if (values.length && values.every((value) => ISO_DATE_RE.test(value) && !Number.isNaN(Date.parse(value)))) {
      dataTypes[column] = "date";
      objects.forEach((row) => {
        if (row[column] !== null) row[column] = new Date(row[column]);
      });
    } else {
      dataTypes[column] = "string";
    }
  }

  const missingByColumn = {};
  for (const column of columns) {
    missingByColumn[column] = objects.filter((row) => row[column] === null).length;
  }
  return { columns, rows: objects, dataTypes, missingByColumn };
}

export async function sha256(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, "0")).join("");
}

export function inferDefaultFields(columns, dataTypes) {
  const numeric = columns.find((column) => dataTypes[column] === "number");
  const categorical = columns.find((column) => dataTypes[column] === "string");
  return { numeric, categorical };
}
