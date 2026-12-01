import fs from "node:fs";
import { csvParse } from "d3-dsv";

const cases = JSON.parse(fs.readFileSync("src/data/cases.json", "utf8"));
const crosswalkText = fs.readFileSync("src/data/presentation-crosswalk.csv", "utf8");
const crosswalk = csvParse(crosswalkText);
const requiredLogics = ["编年型", "层级型", "编目型", "字母表型", "地理图型"];
const represented = new Set(cases.map((item) => item.logic));
const missingLogics = requiredLogics.filter((logic) => !represented.has(logic));
const invalidRows = crosswalk.filter((row) => !row.tag_id || !row.validation_status || !row.execution_class);
const ids = crosswalk.map((row) => row.tag_id);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
const validStatuses = new Set(["verified", "partial", "not-tested"]);
const badStatuses = crosswalk.filter((row) => !validStatuses.has(row.validation_status));
if (crosswalk.length !== 17) throw new Error("Expected 17 presentation tags; got " + crosswalk.length);
if (missingLogics.length) throw new Error("Missing primary logic coverage: " + missingLogics.join(", "));
if (invalidRows.length || duplicateIds.length || badStatuses.length) throw new Error("Presentation crosswalk has incomplete or duplicate rows.");
if (cases.length < 6) throw new Error("Expected the two existing cases plus four Census data cases.");
console.log(JSON.stringify({
  caseCount: cases.length,
  baseLogics: requiredLogics,
  presentationTags: crosswalk.length,
  validationStatusCounts: crosswalk.reduce((acc, row) => { acc[row.validation_status] = (acc[row.validation_status] || 0) + 1; return acc; }, {})
}, null, 2));
