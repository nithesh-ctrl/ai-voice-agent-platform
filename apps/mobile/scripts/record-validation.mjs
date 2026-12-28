import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [target, osVersion, buildType, result, limitation = ''] = process.argv.slice(2);
if (!target || !osVersion || !buildType || !result) {
  console.error('Usage: npm run record-validation -- <target> <os-version> <build-type> <pass|fail> [limitation]');
  process.exit(1);
}

const path = resolve(process.cwd(), 'validation-matrix.json');
const matrix = JSON.parse(readFileSync(path, 'utf8'));
matrix.results.push({
  target,
  osVersion,
  buildType,
  result,
  limitation,
  recordedAt: new Date().toISOString(),
});
writeFileSync(path, JSON.stringify(matrix, null, 2));
console.log(`Recorded ${target} validation result.`);
