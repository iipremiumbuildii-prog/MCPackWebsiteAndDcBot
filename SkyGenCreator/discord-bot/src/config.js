// Configuration: read from the environment (and discord-bot/.env when present), validated with clear,
// owner-friendly errors. Secrets (token, bridge secret) are NON-enumerable so JSON.stringify / util.inspect /
// spreading the config never prints them; read them directly as config.token / config.bridgeSecret.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export class ConfigError extends Error {
  constructor(problems) {
    super(
      `Bot configuration problem${problems.length > 1 ? 's' : ''}:\n` +
        problems.map((p) => `  - ${p}`).join('\n') +
        '\nEdit discord-bot/.env (copy .env.example to .env if it does not exist yet) and start the bot again.',
    );
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const PLACEHOLDER = /^(change[-_ ]?me|replace[-_ ]?me|your[-_ ]|paste[-_ ]|xxx|todo$|<|\.\.\.)/i;
const SNOWFLAKE = /^\d{17,20}$/;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{10,}$/;
const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];

/** Parse a .env file body. Supports comments, `export KEY=...`, single/double quotes and inline " #" comments. */
export function parseEnv(text) {
  const out = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if (value.startsWith('"') && value.lastIndexOf('"') > 0) {
      value = value.slice(1, value.lastIndexOf('"')).replace(/\\n/g, '\n').replace(/\\"/g, '"');
    } else if (value.startsWith("'") && value.lastIndexOf("'") > 0) {
      value = value.slice(1, value.lastIndexOf("'"));
    } else {
      const hash = value.search(/\s#/);
      if (hash >= 0) value = value.slice(0, hash);
      value = value.trim();
    }
    out[m[1]] = value;
  }
  return out;
}

function readEnvFile(file) {
  try {
    return parseEnv(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new ConfigError([`could not read ${file}: ${err.message}`]);
  }
}

/**
 * loadConfig(opts?) -> frozen config.
 * opts.env      use this object instead of process.env (+ .env file); tests pass it.
 * opts.envFile  path of the .env file (default discord-bot/.env, or ENV_FILE).
 * opts.scope    'all' (default) | 'discord' (token/client/guild only, e.g. `npm run register`) | 'bridge'.
 */
export function loadConfig(opts = {}) {
  const scope = opts.scope ?? 'all';
  let env = opts.env;
  if (!env) {
    const file = opts.envFile ?? process.env.ENV_FILE ?? path.join(PACKAGE_ROOT, '.env');
    env = { ...readEnvFile(file), ...process.env }; // real environment variables win over the file
  }
  const problems = [];
  const str = (key) => (env[key] == null ? '' : String(env[key]).trim());
  const needDiscord = scope === 'all' || scope === 'discord';
  const needBridge = scope === 'all' || scope === 'bridge';

  const token = str('DISCORD_TOKEN');
  if (needDiscord) {
    if (!token) problems.push('DISCORD_TOKEN is missing. Developer Portal > your application > Bot > Reset Token, then paste it.');
    else if (PLACEHOLDER.test(token)) problems.push('DISCORD_TOKEN is still the example value. Paste the real bot token.');
    else if (!TOKEN_SHAPE.test(token))
      problems.push('DISCORD_TOKEN does not look like a bot token (three parts separated by dots). Use Bot > Reset Token - not the Client Secret or Public Key.');
  }

  const snowflake = (key, required, hint) => {
    const v = str(key);
    if (!v) {
      if (required) problems.push(`${key} is missing. ${hint}`);
      return null;
    }
    if (!SNOWFLAKE.test(v)) {
      problems.push(`${key} must be a Discord ID (17-20 digits), got "${v.slice(0, 40)}". ${hint}`);
      return null;
    }
    return v;
  };
  const clientId = snowflake('CLIENT_ID', needDiscord, 'Developer Portal > General Information > Application ID.');
  const guildId = snowflake('GUILD_ID', needDiscord, 'In Discord: Settings > Advanced > Developer Mode on, then right-click your server > Copy Server ID.');
  const roleHint = 'Right-click the role (Developer Mode on) > Copy Role ID, or leave it empty.';
  let staffRoleId = snowflake('STAFF_ROLE_ID', false, roleHint);
  let adminRoleId = snowflake('ADMIN_ROLE_ID', false, roleHint);
  // The @everyone role has the server's own id: as a staff/admin role it would give EVERY member /give or /console.
  const everyone = (key, id, what) => {
    if (!id || !guildId || id !== guildId) return id;
    problems.push(`${key} is your server ID, which is the @everyone role - every member would get ${what}. ${roleHint}`);
    return null;
  };
  staffRoleId = everyone('STAFF_ROLE_ID', staffRoleId, 'the staff commands');
  adminRoleId = everyone('ADMIN_ROLE_ID', adminRoleId, '/console (full server control)');

  const bridgeSecret = str('BRIDGE_SECRET');
  if (needBridge) {
    const hint = 'Generate one with "openssl rand -hex 32" and put the SAME value in the BDS variables.json as "bridge_secret".';
    if (!bridgeSecret) problems.push(`BRIDGE_SECRET is missing. ${hint}`);
    else if (PLACEHOLDER.test(bridgeSecret)) problems.push(`BRIDGE_SECRET is still the example value. ${hint}`);
    else if (bridgeSecret.length < 32) problems.push(`BRIDGE_SECRET is too short (${bridgeSecret.length} chars, need at least 32). ${hint}`);
    else if (bridgeSecret.length > 256 || /\s/.test(bridgeSecret)) problems.push(`BRIDGE_SECRET must be 32-256 characters with no spaces. ${hint}`);
  }

  const int = (key, def, min, max) => {
    const v = str(key);
    if (!v) return def;
    if (!/^-?\d+$/.test(v) || Number(v) < min || Number(v) > max) {
      problems.push(`${key} must be a whole number from ${min} to ${max}, got "${v.slice(0, 20)}".`);
      return def;
    }
    return Number(v);
  };
  const port = int('PORT', 8787, 1, 65535);
  const pollSeconds = int('POLL_SECONDS', 2, 1, 60);
  const trustProxy = int('BRIDGE_TRUST_PROXY', 0, 0, 5);
  const maxBodyBytes = int('BRIDGE_MAX_BODY_KB', 128, 8, 1024) * 1024;

  const bridgeHost = str('BRIDGE_HOST') || '0.0.0.0';
  if (!/^[A-Za-z0-9.:[\]-]{1,100}$/.test(bridgeHost)) problems.push(`BRIDGE_HOST "${bridgeHost.slice(0, 40)}" is not a valid host/IP.`);

  let bridgePrefix = str('BRIDGE_PATH_PREFIX').replace(/\/+$/, '');
  if (bridgePrefix && !bridgePrefix.startsWith('/')) bridgePrefix = `/${bridgePrefix}`;
  if (bridgePrefix && !/^(\/[A-Za-z0-9._~-]+)+$/.test(bridgePrefix)) {
    problems.push(`BRIDGE_PATH_PREFIX may only contain letters, digits, "/", ".", "_", "~" and "-", got "${bridgePrefix.slice(0, 40)}".`);
    bridgePrefix = '';
  }

  // Website (optional): the exact address(es) of the site allowed to read GET /public/v1/site from a browser,
  // e.g. https://premiumskygen.example (no path, no "*"). Empty = that read-only endpoint is off.
  const publicSiteOrigins = [];
  for (const raw of str('PUBLIC_SITE_ORIGINS').split(',')) {
    const origin = raw.trim().replace(/\/+$/, '').toLowerCase();
    if (!origin) continue;
    if (!/^https?:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(origin)) {
      problems.push(`PUBLIC_SITE_ORIGINS: "${raw.trim().slice(0, 60)}" is not a site address like https://example.com (no path, no "*").`);
    } else if (!publicSiteOrigins.includes(origin)) publicSiteOrigins.push(origin);
  }
  if (publicSiteOrigins.length > 10) problems.push('PUBLIC_SITE_ORIGINS lists more than 10 addresses.');

  const serverId = str('SERVER_ID') || 'main';
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(serverId)) problems.push(`SERVER_ID must be 1-32 letters, digits, "_" or "-" (it must match "server_id" in the BDS variables.json), got "${serverId.slice(0, 40)}".`);

  const dataDir = path.resolve(PACKAGE_ROOT, str('DATA_DIR') || 'data');

  const logLevel = (str('LOG_LEVEL') || 'info').toLowerCase();
  if (!LOG_LEVELS.includes(logLevel)) problems.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}, got "${logLevel.slice(0, 20)}".`);

  // Set by the Dockerfile; the bridge warns when BRIDGE_HOST is a loopback address inside a container.
  const inContainer = str('SKYGEN_IN_CONTAINER') === '1';

  // /invsee item pictures: where Minecraft's textures are read from (they are never copied into this repo).
  // Empty = look for them (the Windows game install, ../RP + ../BP next to this folder); "off" = coloured
  // tiles only; else folders separated by ";" - a game resource_packs folder or single pack folders.
  const invseeTextures = str('INVSEE_TEXTURES');
  if (invseeTextures.length > 4000) problems.push('INVSEE_TEXTURES is too long (max 4000 characters).');
  else if (/[\u0000-\u001f]/.test(invseeTextures)) problems.push('INVSEE_TEXTURES must be one line of folders separated by ";".');

  if (problems.length) throw new ConfigError(problems);

  const config = {
    clientId,
    guildId,
    port,
    bridgeHost,
    bridgePrefix,
    publicSiteOrigins: Object.freeze(publicSiteOrigins),
    dataDir,
    serverId,
    pollSeconds,
    trustProxy,
    maxBodyBytes,
    logLevel,
    staffRoleId,
    adminRoleId,
    inContainer,
    invseeTextures,
  };
  Object.defineProperty(config, 'token', { value: token || null, enumerable: false });
  Object.defineProperty(config, 'bridgeSecret', { value: bridgeSecret || null, enumerable: false });
  return Object.freeze(config);
}
