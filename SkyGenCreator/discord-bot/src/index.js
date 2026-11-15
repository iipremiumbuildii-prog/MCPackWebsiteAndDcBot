// Entry point: config -> store -> bridge (HTTP endpoint the Bedrock server polls) -> Discord.
// Stops cleanly on SIGINT/SIGTERM (pm2, Docker, Ctrl+C): Discord first, then the bridge, then the store.
import { createPublicSite } from './bridge/public.js';
import { startBridge } from './bridge/server.js';
import { ConfigError, loadConfig } from './config.js';
import { catalogPath, loadCatalog } from './donations/catalog.js';
import { startDiscord } from './discord/index.js';
import { createLogger } from './logger.js';
import { openStore } from './store/index.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err instanceof ConfigError ? err.message : err);
  process.exit(1);
}

const log = createLogger({ level: config.logLevel, secrets: [config.token, config.bridgeSecret] });
let store = null;
let bridge = null;
let discord = null;
let stopping = false;

async function shutdown(reason, code = 0) {
  if (stopping) return;
  stopping = true;
  log.info(`shutting down (${reason})`);
  setTimeout(() => process.exit(code || 1), 10_000).unref(); // never hang on exit
  try {
    await discord?.stop();
  } catch (err) {
    log.warn('Discord did not stop cleanly:', err);
  }
  try {
    await bridge?.close();
  } catch (err) {
    log.warn('the bridge did not stop cleanly:', err);
  }
  try {
    store?.close();
  } catch (err) {
    log.error('the store could not be closed cleanly:', err);
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => log.error('unhandled promise rejection:', err));
process.on('uncaughtException', (err) => {
  log.error('uncaught exception:', err);
  shutdown('uncaught exception', 1);
});

async function main() {
  log.info(`SkyGen Discord bot starting (node ${process.version}, server id "${config.serverId}", data in ${config.dataDir})`);
  store = openStore(config.dataDir, { log: log.child('store'), serverId: config.serverId });
  // The website's read-only endpoint (off unless PUBLIC_SITE_ORIGINS is set): it reads the same donations.json the
  // Discord donation posts come from, so a price changed there changes on the site too.
  const publicSite = createPublicSite({
    config,
    log: log.child('site'),
    loadShop: () => loadCatalog(catalogPath({ config }), { seed: false, upgrade: false }),
  });
  bridge = startBridge({ store, config, log: log.child('bridge'), publicSite });
  await bridge.ready;
  if (publicSite) log.info(`website endpoint on: GET ${publicSite.path} for ${config.publicSiteOrigins.join(', ')}`);
  discord = await startDiscord({ store, bridge, config, log });
  log.info('ready: Discord is connected and the bridge is waiting for the Minecraft server');
}

main().catch((err) => {
  log.error(err?.message ?? err);
  if (err?.cause) log.debug('cause:', err.cause);
  shutdown('startup failed', 1);
});
