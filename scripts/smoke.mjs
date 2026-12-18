import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const target = resolve(process.argv[2]);
const standalone = !target.endsWith('.js');
const cwd = mkdtempSync(join(tmpdir(), 'wts smoke-'));
const exe = standalone ? join(cwd, basename(target)) : process.execPath;
const env = { ...process.env, HOME: cwd, USERPROFILE: cwd, NO_UPDATE_NOTIFIER: '1' };
const run = (...args) => promisify(execFile)(exe, standalone ? args : [target, ...args], {
  cwd, env, timeout: 30000, windowsHide: true,
});

// Exercise a real SDK call without a network provider, credentials or user files.
const server = createServer((req, res) => {
  req.resume();
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: 'echo smoke' } }] }));
});
try {
  if (standalone) copyFileSync(target, exe);
  assert.equal((await run('--version')).stdout.trim(), version);
  assert.match((await run('--help')).stdout, /WhatTheShell/);
  assert.match((await run('shell-init', 'powershell')).stdout, /Set-PSReadLineKeyHandler/);
  await assert.rejects(run('g', '--inline', 'test'), { code: 2, stdout: '', stderr: /API key not set/ });

  await new Promise((accept, reject) => server.once('error', reject).listen(0, '127.0.0.1', accept));
  mkdirSync(join(cwd, '.wts'), { recursive: true });
  writeFileSync(join(cwd, '.wts/config.toml'), [
    'api_key = "smoke-test"',
    `base_url = "http://127.0.0.1:${server.address().port}/v1"`,
    'context_enable = false',
  ].join('\n'));
  assert.equal((await run('g', '--inline', 'test')).stdout.trim(), 'echo smoke');
  assert.match((await run('a', 'test')).stdout, /echo smoke/);
  assert.match((await run('history')).stdout, /test/);
  console.log(`Smoke tests passed for ${target} (${version})`);
} finally {
  server.close();
  rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
