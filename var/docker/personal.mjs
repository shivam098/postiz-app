import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const override = 'docker-compose.override.yaml';
const r2 = [
  'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_ACCESS_KEY', 'CLOUDFLARE_SECRET_ACCESS_KEY',
  'CLOUDFLARE_REGION', 'CLOUDFLARE_BUCKETNAME', 'CLOUDFLARE_BUCKET_URL',
];
// the clipper service (var/docker/clipper) stands in for RunPod and Deepgram
const clipper = [
  'RUNPOD_API_URL', 'RUNPOD_API_KEY', 'RUNPOD_INGEST_ENDPOINT_ID', 'RUNPOD_CLIPPER_ENDPOINT_ID', 'LOCAL_CLIPPER_URL',
];

function init() {
  if (!existsSync('docker-compose.yaml')) throw new Error('Run init from the root of a fresh Postiz checkout.');
  if (['compose.override.yml', 'compose.override.yaml', 'docker-compose.override.yml', override].some(existsSync)) {
    throw new Error('An override already exists. Nothing was changed. Use check for an existing installation.');
  }
  const password = randomBytes(32).toString('hex');
  const secret = randomBytes(48).toString('hex');
  const yaml = `# Private local installation. Back this up privately; never commit or share it.
# Every part restarts by itself when Docker starts again (after a reboot).
services:
  postiz:
    # this fork's published build of Postiz v2.26.3; the official image
    # (ghcr.io/gitroomhq/postiz-app) has none of the fork's features
    image: ghcr.io/shivam098/postiz-app:v2.26.3-free.1@sha256:c6351dcbd304d7f19827b191cabb5a16b72812a3e553679ef65b3b892a057c6e
    restart: unless-stopped
    ports: !override ["127.0.0.1:4007:5000"]
    environment:
      JWT_SECRET: "${secret}"
      DATABASE_URL: "postgresql://postiz-user:${password}@postiz-postgres:5432/postiz-db-local"
      # Clipping of media library videos on this computer, by the clipper service
      # below. Needs an app image built from this fork and an AI model
      # (OPENAI_API_KEY, see SELF-HOST.md).
      RUNPOD_API_URL: "http://clipper:8000/v2"
      RUNPOD_API_KEY: "local"
      RUNPOD_INGEST_ENDPOINT_ID: "ingest"
      RUNPOD_CLIPPER_ENDPOINT_ID: "clip"
      LOCAL_CLIPPER_URL: "http://clipper:8000"
      # Add optional provider settings here when you need them.
  postiz-postgres:
    restart: unless-stopped
    environment:
      POSTGRES_PASSWORD: "${password}"
  temporal:
    restart: unless-stopped
    ports: !override ["127.0.0.1:7233:7233"]
  temporal-ui:
    restart: unless-stopped
    ports: !override ["127.0.0.1:8080:8080"]
  spotlight:
    restart: unless-stopped
    ports: !override ["127.0.0.1:8969:8969"]
  temporal-postgresql:
    restart: unless-stopped
  temporal-elasticsearch:
    restart: unless-stopped
  temporal-admin-tools:
    restart: unless-stopped
  # Cuts, captions and transcribes videos for clipping. Only built and started
  # when named: docker compose up -d clipper postiz. It reads and writes the
  # media volume and has no port.
  clipper:
    build: ./var/docker/clipper
    profiles: ["clipping"]
    restart: unless-stopped
    volumes:
      - postiz-uploads:/uploads/
    networks:
      - postiz-network
`;
  writeFileSync(override, yaml, { flag: 'wx', mode: 0o600 });
  console.log(`Created ${override} for a NEW installation. No containers started. Next: node var/docker/personal.mjs check`);
}

function inspect(config) {
  const env = config?.services?.postiz?.environment;
  if (!env || typeof env !== 'object' || Array.isArray(env)) {
    throw new Error('Expected Compose JSON with services.postiz.environment. Use the root deployment Compose file.');
  }
  const value = (key) => String(env[key] ?? '').trim();
  const supplied = (key) => {
    const v = value(key);
    return v !== '' && !/^(?:your-|change[-_ ]?me$|random string\b)/i.test(v) && !v.includes('your-bucket-url.r2.');
  };
  let blocked = false;
  function required(label, ok, hint) {
    console.log(`${ok ? 'OK' : 'BLOCKED'}  ${label}${ok ? '' : ': ' + hint}`);
    if (!ok) blocked = true;
  }
  function optional(label, keys) {
    const missing = keys.filter((k) => !supplied(k));
    const status = !missing.length ? 'SET' : missing.length === keys.length ? 'OPTIONAL' : 'PARTIAL';
    console.log(`${status}  ${label}${missing.length ? ': needs ' + missing.join(', ') : ''}`);
  }
  function url(key, protocols) {
    if (!supplied(key) || !URL.canParse(value(key))) return false;
    const u = new URL(value(key));
    return Boolean(u.hostname) && protocols.includes(u.protocol);
  }

  console.log('Configuration only: no services, licenses, accounts or remote posts are tested. Values are never printed.');
  for (const key of ['MAIN_URL', 'FRONTEND_URL', 'NEXT_PUBLIC_BACKEND_URL', 'BACKEND_INTERNAL_URL']) {
    required(key, url(key, ['http:', 'https:']), 'set an absolute HTTP(S) URL');
  }
  required('JWT_SECRET', supplied('JWT_SECRET'), 'replace the example secret; use init only for a new installation');
  required('DATABASE_URL', url('DATABASE_URL', ['postgres:', 'postgresql:']), 'set a PostgreSQL connection URL');
  required('REDIS_URL', url('REDIS_URL', ['redis:', 'rediss:']), 'set a Redis connection URL');
  required('TEMPORAL_ADDRESS', supplied('TEMPORAL_ADDRESS'), 'set the workflow service address');
  const storage = value('STORAGE_PROVIDER') || 'local';
  required('Storage mode', ['local', 'cloudflare'].includes(storage), 'choose local or cloudflare');
  if (storage === 'local') {
    required('UPLOAD_DIRECTORY', supplied('UPLOAD_DIRECTORY'), 'set a local media path');
  } else if (storage === 'cloudflare') {
    for (const key of r2) required(key, supplied(key), 'required for the selected R2 storage');
  }
  if (url('MAIN_URL', ['http:', 'https:']) && new URL(value('MAIN_URL')).protocol === 'http:') {
    console.log('NOTE  HTTP is fine for local practice. Remote OAuth callbacks and pull-by-URL media may need public HTTPS.');
  }
  optional('LinkedIn app (profile / Page)', ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET']);
  optional('YouTube app', ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET']);
  optional('Meta app (Facebook / Instagram via Facebook)', ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET']);
  optional('AI authoring key', ['OPENAI_API_KEY']);
  if (storage === 'cloudflare' && r2.every(supplied)) {
    optional('Clipping app keys (external workers also required)', [
      'RUNPOD_API_KEY', 'RUNPOD_INGEST_ENDPOINT_ID', 'RUNPOD_CLIPPER_ENDPOINT_ID', 'DEEPGRAM_API_KEY', 'OPENAI_API_KEY',
    ]);
  } else if (storage === 'local' && clipper.some(supplied)) {
    optional('Local clipping (clipper service and an AI model)', [...clipper, 'OPENAI_API_KEY']);
    if (String(config.services.postiz.image ?? '').startsWith('ghcr.io/gitroomhq/postiz-app')) {
      console.log('NOTE  The upstream app image ignores the clipper: clipping needs an app image built from this fork.');
    }
  } else {
    console.log('OPTIONAL  Clipping needs configured R2 storage, ingest/render workers and vendor keys, or the local clipper service.');
  }
  console.log(blocked ? 'Core settings need attention. See SELF-HOST.md.' : 'Core settings supplied. Start the stack and verify it before scheduling.');
  return blocked ? 1 : 0;
}

function check(stdin) {
  let input;
  if (stdin) {
    input = readFileSync(0, 'utf8');
  } else {
    const result = spawnSync('docker', ['compose', 'config', '--format', 'json'], { encoding: 'utf8' });
    if (result.error?.code === 'ENOENT') throw new Error('Docker CLI not found. Install Docker with Compose v2.24.4 or newer.');
    if (result.error || result.status !== 0) throw new Error('Compose could not resolve the project. Check file names and interpolation locally; do not share raw configuration or errors.');
    input = result.stdout;
  }
  let config;
  try {
    config = JSON.parse(input);
  } catch {
    // A JSON parser error can quote nearby credentials from the input.
    throw new Error('Invalid Compose JSON. Pipe docker compose config --format json into check --stdin.');
  }
  return inspect(config);
}

try {
  const args = process.argv.slice(2).join(' ');
  if (args === 'init') init();
  else if (args === 'check' || args === 'check --stdin') process.exitCode = check(args.endsWith('--stdin'));
  else throw new Error('Usage: node var/docker/personal.mjs init | check [--stdin]');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
