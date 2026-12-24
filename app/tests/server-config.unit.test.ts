import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { loadServerConfig } from '../src/config/server-config.ts';

const DATABASE_URL = 'postgresql://app:rotated-value@localhost:5432/app';
const JWT_SECRET = 'k'.repeat(48);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const refuses = (env: Record<string, string | undefined>, pattern: RegExp) =>
  assert.throws(() => loadServerConfig(env), pattern);

test('server config: both secrets are required', () => {
  refuses({}, /DATABASE_URL is not set[\s\S]*JWT_SECRET is not set/);
  refuses({ DATABASE_URL, JWT_SECRET: '   ' }, /JWT_SECRET is not set/);
});

test('server config: short and previously published secrets are refused', () => {
  refuses({ DATABASE_URL, JWT_SECRET: 'short' }, /at least 32 characters/);
  refuses({ DATABASE_URL, JWT_SECRET: ['dev', 'secret', 'change', 'in', 'production'].join('-') }, /revoked value/);
});

test('server config: valid values start with closed defaults', () => {
  assert.deepEqual(loadServerConfig({ DATABASE_URL, JWT_SECRET }), {
    databaseUrl: DATABASE_URL,
    jwtSecret: JWT_SECRET,
    port: 3100,
    host: '127.0.0.1',
    corsOrigin: false,
    logLevel: 'info',
  });
});

test('server: the process exits instead of starting without secrets', () => {
  const { DATABASE_URL: _db, JWT_SECRET: _jwt, ...env } = process.env;
  const run = spawnSync(process.execPath, ['server-api.ts'], {
    cwd: ROOT,
    env: { ...env, PORT: '0', HOST: '127.0.0.1' },
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.equal(run.error, undefined, 'the server kept running without secrets');
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /Server configuration refused/);
});
