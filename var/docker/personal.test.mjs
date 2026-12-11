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
  // the clipper shares the media volume, is reached by the app over the Compose network only, and a
  // plain `up` neither builds nor starts it
  assert.match(yaml, /\n  clipper:\n    build: \.\/var\/docker\/clipper\n    profiles: \["clipping"\]\n(?:    .*\n)*      - postiz-uploads:\/uploads\/\n/);
  assert.doesNotMatch(yaml.slice(yaml.indexOf('\n  clipper:')), /ports:/);
  assert.ok(yaml.includes('RUNPOD_API_URL: "http://clipper:8000/v2"'));
  assert.ok(yaml.includes('LOCAL_CLIPPER_URL: "http://clipper:8000"'));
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

test('local clipping is reported once the clipper service is set, and ready with an AI key', () => {
  const clipper = {
    RUNPOD_API_URL: 'http://clipper:8000/v2', RUNPOD_API_KEY: 'local', RUNPOD_INGEST_ENDPOINT_ID: 'ingest',
    RUNPOD_CLIPPER_ENDPOINT_ID: 'clip', LOCAL_CLIPPER_URL: 'http://clipper:8000',
  };
  const partial = check({ ...core, ...clipper });
  assert.equal(partial.status, 0, partial.stderr);
  assert.match(partial.stdout, /PARTIAL  Local clipping.*: needs OPENAI_API_KEY/);
  assert.doesNotMatch(partial.stdout, /Clipping needs configured R2/);
  const ready = check({ ...core, ...clipper, OPENAI_API_KEY: 'private-test-sentinel' });
  assert.equal(ready.status, 0, ready.stderr);
  assert.match(ready.stdout, /SET  Local clipping/);
  assert.doesNotMatch(ready.stdout, /private-test-sentinel|clipper:8000|upstream app image/);
  // the pinned upstream image has no local clipping
  const upstream = run(['check', '--stdin'], { input: JSON.stringify({ services: { postiz: {
    image: 'ghcr.io/gitroomhq/postiz-app:v2.26.3', environment: { ...core, ...clipper },
  } } }) });
  assert.match(upstream.stdout, /NOTE  The upstream app image ignores the clipper/);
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
