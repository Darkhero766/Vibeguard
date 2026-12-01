#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(scriptsDir, '..');
const repoDir = resolve(apiDir, '../..');

const nodeMajor = Number(process.versions.node.split('.')[0]);
const nodeMinor = Number(process.versions.node.split('.')[1]);
if (nodeMajor < 24 || (nodeMajor === 24 && nodeMinor < 15)) {
  console.error('Foxy qualification requires Node.js 24.15.0 or newer.');
  process.exit(2);
}

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const tasks = [
  { name: 'Workspace TypeScript project references', command: pnpm, args: ['exec', 'tsc', '-b', '--pretty', 'false'], cwd: repoDir },
  { name: 'VibeSane website typecheck', command: pnpm, args: ['--filter', '@workspace/vibeguard', 'run', 'typecheck'], cwd: repoDir },
  { name: 'API typecheck', command: pnpm, args: ['--filter', '@workspace/api-server', 'run', 'typecheck'], cwd: repoDir },
  { name: 'SUE regression tests', command: pnpm, args: ['--filter', '@workspace/api-server', 'run', 'test:sue'], cwd: repoDir },
  { name: 'Foxy website source contract', command: pnpm, args: ['--filter', '@workspace/vibeguard', 'run', 'test:foxy:page'], cwd: repoDir },
  { name: 'VibeSane website build', command: pnpm, args: ['--filter', '@workspace/vibeguard', 'run', 'build'], cwd: repoDir },
  { name: 'Staging output guard', command: process.execPath, args: [resolve(repoDir, 'artifacts/vibeguard/scripts/staging-postbuild.mjs')], cwd: repoDir },
  { name: 'Foxy static preview generation', command: process.execPath, args: [resolve(repoDir, 'artifacts/vibeguard/scripts/build-foxy-preview.mjs')], cwd: repoDir },
  { name: 'Foxy static preview contract', command: pnpm, args: ['--filter', '@workspace/vibeguard', 'run', 'test:foxy:preview'], cwd: repoDir },
  { name: 'Cross-platform connector and installer tests', command: pnpm, args: ['--filter', '@workspace/api-server', 'run', 'test:agentshield:connect'], cwd: repoDir },
  { name: 'External benchmark harness unit tests', command: pnpm, args: ['--filter', '@workspace/api-server', 'run', 'test:agentshield:external-benchmark'], cwd: repoDir },
  { name: 'Complete Foxy release qualification', command: pnpm, args: ['--filter', '@workspace/api-server', 'run', 'test:agentshield:release-qualification'], cwd: repoDir },
];

function run(task) {
  return new Promise((resolveRun) => {
    const started = Date.now();
    const child = spawn(task.command, task.args, {
      cwd: task.cwd,
      env: {
        ...process.env,
        VITE_DEPLOYMENT_ENV: 'staging',
        VITE_FOXY_BETA_INSTALL_ENABLED: 'false',
        CI: process.env.CI || 'true',
      },
      stdio: 'inherit',
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    child.once('error', (error) => resolveRun({
      name: task.name,
      status: 'FAIL',
      exitCode: 127,
      durationMs: Date.now() - started,
      error: error.message,
    }));
    child.once('close', (code, signal) => resolveRun({
      name: task.name,
      status: code === 0 ? 'PASS' : 'FAIL',
      exitCode: code ?? 128,
      signal: signal || null,
      durationMs: Date.now() - started,
    }));
  });
}

async function main() {
  const results = [];
  for (const task of tasks) {
    console.log('\n=== ' + task.name + ' ===');
    const result = await run(task);
    results.push(result);
    console.log(result.status + ' (' + result.durationMs + ' ms)');
    if (result.status === 'FAIL') {
      console.error('\nFoxy full qualification stopped at: ' + task.name);
      console.error(JSON.stringify({ status: 'FAIL', results }, null, 2));
      process.exitCode = 1;
      return;
    }
  }
  const totalMs = results.reduce((sum, item) => sum + item.durationMs, 0);
  console.log('\nFoxy full qualification passed.');
  console.log(JSON.stringify({
    status: 'PASS',
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    durationMs: totalMs,
    hostAcceptance: 'NOT INCLUDED — run the live host acceptance matrix separately',
    productionTouched: false,
    results,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
