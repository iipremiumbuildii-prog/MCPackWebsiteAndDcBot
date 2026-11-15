// Config + logger (bot-core). Uses obviously fake values only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import { describe, test } from 'node:test';
import { ConfigError, PACKAGE_ROOT, loadConfig, parseEnv } from '../src/config.js';
import { createLogger } from '../src/logger.js';

const FAKE_TOKEN = `fake_token_for_tests_only.abcdef.${'x'.repeat(30)}`;
const FAKE_SECRET = 'fake-secret-for-tests-only-0123456789abcdef';
const good = (over = {}) => ({
  DISCORD_TOKEN: FAKE_TOKEN,
  CLIENT_ID: '100000000000000010',
  GUILD_ID: '100000000000000020',
  BRIDGE_SECRET: FAKE_SECRET,
  ...over,
});

describe('loadConfig', () => {
  test('defaults and shape', () => {
    const c = loadConfig({ env: good() });
    assert.equal(c.port, 8787);
    assert.equal(c.bridgePrefix, '');
    assert.equal(c.serverId, 'main');
    assert.equal(c.pollSeconds, 2);
    assert.equal(c.dataDir, path.join(PACKAGE_ROOT, 'data'));
    assert.equal(c.token, FAKE_TOKEN);
    assert.equal(c.bridgeSecret, FAKE_SECRET);
    assert.equal(c.staffRoleId, null);
    assert.ok(Object.isFrozen(c));
  });

  test('secrets never show up when the config is printed', () => {
    const c = loadConfig({ env: good() });
    for (const text of [JSON.stringify(c), util.inspect(c), JSON.stringify({ ...c })]) {
      assert.ok(!text.includes(FAKE_TOKEN) && !text.includes(FAKE_SECRET), text);
    }
  });

  test('lists every problem with a hint', () => {
    assert.throws(
      () => loadConfig({ env: {} }),
      (err) =>
        err instanceof ConfigError &&
        err.problems.length === 4 &&
        /DISCORD_TOKEN is missing/.test(err.message) &&
        /CLIENT_ID is missing/.test(err.message) &&
        /Copy Server ID/.test(err.message) &&
        /openssl rand -hex 32/.test(err.message),
    );
  });

  test('the untouched .env.example is refused, not half-accepted', () => {
    const example = parseEnv(fs.readFileSync(path.join(PACKAGE_ROOT, '.env.example'), 'utf8'));
    assert.throws(() => loadConfig({ env: example }), (err) => /example value/.test(err.message) && /CLIENT_ID is missing/.test(err.message));
  });

  test('bad values', () => {
    const bad = (over, re) => assert.throws(() => loadConfig({ env: good(over) }), re);
    bad({ DISCORD_TOKEN: 'a-client-secret-without-dots-0123456789' }, /does not look like a bot token/);
    bad({ BRIDGE_SECRET: 'short' }, /too short/);
    bad({ BRIDGE_SECRET: `${FAKE_SECRET} with space` }, /no spaces/);
    bad({ CLIENT_ID: 'abc' }, /Discord ID/);
    bad({ PORT: '70000' }, /PORT/);
    bad({ SERVER_ID: 'bad id' }, /SERVER_ID/);
    bad({ BRIDGE_PATH_PREFIX: '/a b' }, /BRIDGE_PATH_PREFIX/);
    bad({ LOG_LEVEL: 'loud' }, /LOG_LEVEL/);
    bad({ STAFF_ROLE_ID: 'role' }, /STAFF_ROLE_ID/);
  });

  test('a staff/admin role id equal to the server id (@everyone) is refused', () => {
    const guild = good().GUILD_ID;
    assert.throws(() => loadConfig({ env: good({ ADMIN_ROLE_ID: guild }) }), (err) => /ADMIN_ROLE_ID is your server ID/.test(err.message) && /@everyone/.test(err.message));
    assert.throws(() => loadConfig({ env: good({ STAFF_ROLE_ID: guild }) }), /STAFF_ROLE_ID is your server ID/);
    const ok = loadConfig({ env: good({ STAFF_ROLE_ID: '100000000000000030', ADMIN_ROLE_ID: '100000000000000040' }) });
    assert.deepEqual([ok.staffRoleId, ok.adminRoleId], ['100000000000000030', '100000000000000040']);
  });

  test('inContainer comes from SKYGEN_IN_CONTAINER (set by the Dockerfile)', () => {
    assert.equal(loadConfig({ env: good() }).inContainer, false);
    assert.equal(loadConfig({ env: good({ SKYGEN_IN_CONTAINER: '1' }) }).inContainer, true);
    const dockerfile = fs.readFileSync(path.join(PACKAGE_ROOT, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /SKYGEN_IN_CONTAINER=1/);
    assert.match(dockerfile, /-p 127\.0\.0\.1:8787:8787/);
  });

  test('normalizes and scopes', () => {
    const c = loadConfig({ env: good({ BRIDGE_PATH_PREFIX: 'sg/', PORT: '9000', BRIDGE_TRUST_PROXY: '1', BRIDGE_MAX_BODY_KB: '64' }) });
    assert.deepEqual([c.bridgePrefix, c.port, c.trustProxy, c.maxBodyBytes], ['/sg', 9000, 1, 65536]);
    const reg = loadConfig({ env: good({ BRIDGE_SECRET: '' }), scope: 'discord' });
    assert.equal(reg.bridgeSecret, null, 'npm run register does not need the bridge secret');
    assert.throws(() => loadConfig({ env: good({ BRIDGE_SECRET: '' }) }), /BRIDGE_SECRET is missing/);
  });
});

describe('PUBLIC_SITE_ORIGINS (the website endpoint)', () => {
  test('off by default; a list of site addresses is cleaned up (lower case, no trailing slash, no duplicates)', () => {
    assert.deepEqual([...loadConfig({ env: good() }).publicSiteOrigins], []);
    const c = loadConfig({ env: good({ PUBLIC_SITE_ORIGINS: 'https://Premium.Example/, http://localhost:5500 ,https://premium.example' }) });
    assert.deepEqual([...c.publicSiteOrigins], ['https://premium.example', 'http://localhost:5500']);
    assert.ok(Object.isFrozen(c.publicSiteOrigins));
  });

  test('"*", paths and non-http addresses are refused with the setting named', () => {
    for (const value of ['*', 'https://example.com/shop', 'example.com', 'ftp://example.com', 'https://exa mple.com']) {
      assert.throws(() => loadConfig({ env: good({ PUBLIC_SITE_ORIGINS: value }) }), /PUBLIC_SITE_ORIGINS/, value);
    }
  });
});

describe('parseEnv', () => {
  test('comments, quotes, export, inline comments', () => {
    const env = parseEnv(['# c', 'export A=1', 'B="two words" ', "C='x # y'", 'D=plain # note', 'bad line', 'E='].join('\n'));
    assert.deepEqual(env, { A: '1', B: 'two words', C: 'x # y', D: 'plain', E: '' });
  });
});

describe('logger', () => {
  test('redacts secrets and token-shaped strings', () => {
    const lines = [];
    const log = createLogger({ secrets: [FAKE_SECRET], sink: (_, l) => lines.push(l) });
    log.info(`secret=${FAKE_SECRET}`, { header: FAKE_SECRET });
    log.warn(`token ${'A'.repeat(24)}.${'b'.repeat(6)}.${'c'.repeat(27)}`);
    log.debug('hidden at info level');
    assert.equal(lines.length, 2);
    assert.ok(!lines.join('\n').includes(FAKE_SECRET));
    assert.match(lines[1], /\[redacted-token]/);
    log.child('bridge').info(`again ${FAKE_SECRET}`);
    assert.match(lines[2], /INFO {2}\[bridge] again \[redacted]$/, 'children keep the scope and the redaction');
  });
});
