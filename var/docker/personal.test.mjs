import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./personal.mjs', import.meta.url));
const run = (args, options = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...options });
const core = {
  MAIN_URL: 'http://localhost:4007', FRONTEND_URL: 'http://localhost:4007',
  NEXT_PUBLIC_BACKEND_URL: 'http://localhost:4007/api', BACKEND_INTERNAL_URL: 'http://localhost:3000',
  JWT_SECRET: 'private-test-sentinel', DATABASE_URL: 'postgresql://db/test',
  REDIS_URL: 'redis://cache', TEMPORAL_ADDRESS: 'temporal:7233',
  UPLOAD_DIRECTORY: '/uploads',
};
const check = (environment) => run(['check', '--stdin'], { input: JSON.stringify({ services: { postiz: { environment } } }) });

test('new install writes matching DB credentials without leaking or overwriting them', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'postiz-personal-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'docker-compose.yaml'), 'services: {}');
  const first = run(['init'], { cwd });
  assert.equal(first.status, 0, first.stderr);
  const path = join(cwd, 'docker-compose.override.yaml');
  const yaml = readFileSync(path, 'utf8');
  const [, password] = yaml.match(/POSTGRES_PASSWORD: "([a-f0-9]+)"/);
  assert.ok(yaml.includes(`:${password}@postiz-postgres:`));
  assert.ok(!first.stdout.includes(password));
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o077, 0);
  assert.notEqual(run(['init'], { cwd }).status, 0);
  assert.equal(readFileSync(path, 'utf8'), yaml);
});

test('optional partial setup does not block the core or claim an account is connected', () => {
  const result = check({ ...core, LINKEDIN_CLIENT_ID: 'not-an-account-proof' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PARTIAL  LinkedIn.*needs LINKEDIN_CLIENT_SECRET/);
  assert.match(result.stdout, /OPTIONAL  Clipping needs configured R2/);
  assert.doesNotMatch(result.stdout, /private-test-sentinel|not-an-account-proof/);
});

test('invalid core URLs, sample secrets and incomplete active storage block readiness', () => {
  const result = check({ ...core, DATABASE_URL: 'https://private-test-sentinel', JWT_SECRET: 'random string for your JWT secret',
    STORAGE_PROVIDER: 'cloudflare', CLOUDFLARE_ACCESS_KEY: 'your-access-key' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /BLOCKED  DATABASE_URL/);
  assert.match(result.stdout, /BLOCKED  JWT_SECRET/);
  assert.match(result.stdout, /BLOCKED  CLOUDFLARE_ACCESS_KEY/);
  assert.doesNotMatch(result.stdout + result.stderr, /private-test-sentinel|your-access-key/);
});

test('malformed or wrong-project config is rejected without echoing its contents', () => {
  for (const input of ['{"private-test-sentinel"', '{"services":{"other":{}}}']) {
    const result = run(['check', '--stdin'], { input });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout + result.stderr, /private-test-sentinel/);
  }
});
