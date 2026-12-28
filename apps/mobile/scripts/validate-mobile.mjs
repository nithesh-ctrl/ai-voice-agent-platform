import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const output = resolve(root, 'validation-output');
const report = {
  startedAt: new Date().toISOString(),
  platform: process.platform,
  checks: [],
};

function run(name, command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    shell: true,
  });
  report.checks.push({
    name,
    command: [command, ...args].join(' '),
    exitCode: result.status ?? -1,
    passed: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`.trim().slice(-6000),
  });
  if (result.status !== 0) process.exitCode = 1;
}

if (existsSync(output)) rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

run('TypeScript', 'npm.cmd', ['run', 'typecheck']);
run('Expo Doctor', 'npx.cmd', ['expo-doctor']);
run('Android export', 'npx.cmd', ['expo', 'export', '--platform', 'android', '--output-dir', resolve(output, 'android')]);
run('iOS export', 'npx.cmd', ['expo', 'export', '--platform', 'ios', '--output-dir', resolve(output, 'ios')]);

report.completedAt = new Date().toISOString();
report.passed = report.checks.every((check) => check.passed);
writeFileSync(resolve(output, 'validation-report.json'), JSON.stringify(report, null, 2));

if (!report.passed) {
  console.error(`Mobile validation failed. See ${resolve(output, 'validation-report.json')}`);
} else {
  console.log(`Mobile validation passed. See ${resolve(output, 'validation-report.json')}`);
}
