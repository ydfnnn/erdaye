const fs = require('node:fs');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const m = JSON.parse(fs.readFileSync('migration/2026-12-04/manifest.json', 'utf8'));
const ref = process.argv[2] || 'HEAD';
const records = cp.execFileSync('git', ['ls-tree', '-rz', '--full-tree', ref]).toString('utf8').split('\0').filter(Boolean);
const tree = new Map(records.map(record => {
  const tab = record.indexOf('\t');
  const [mode, type, sha] = record.slice(0, tab).split(' ');
  return [record.slice(tab + 1), {mode, type, sha}];
}));
const failures = [];
function check(path, sha, mode) {
  const actual = tree.get(path);
  if (!actual || actual.sha !== sha || actual.mode !== mode || actual.type !== 'blob') failures.push({path, expected: {sha, mode}, actual});
}
if (m.source.truncated || m.target.truncated || m.entries.length !== 118 || m.baselineEntries.length !== 158) throw Error('Incomplete audit inventory');
for (const e of m.baselineEntries) check(e.path, e.sha, e.mode);
for (const e of m.entries) {
  check(e.destination, e.sha, e.mode);
  if (e.canonicalAddition) check(e.canonicalAddition, e.sha, e.mode);
  const bytes = cp.execFileSync('git', ['show', ref + ':' + e.destination], {maxBuffer: 10 * 1024 * 1024});
  const sha = crypto.createHash('sha1').update(Buffer.from('blob ' + bytes.length + '\0')).update(bytes).digest('hex');
  if (sha !== e.sha || bytes.length !== e.size) failures.push({path:e.destination, reason:'raw byte hash/size mismatch'});
}
const result = {ref, sourceFiles: m.entries.length, snapshotTextFiles: m.entries.filter(e => e.destination.startsWith(m.snapshotPrefix)).length, canonicalAdditions: m.entries.filter(e => e.canonicalAddition).length, protectedBaselineFiles: m.baselineEntries.length, filesInResult: tree.size, failures};
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
