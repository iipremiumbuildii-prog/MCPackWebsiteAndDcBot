// End-to-end world for e2e.test.js (not a test file itself): the REAL bot (store + signed HTTP bridge + the
// Discord command side with a fake discord.js client), the REAL SkyGen Discord Link pack (link_pack/scripts/
// main.js, unchanged, with a fake @minecraft/server-net that does real HTTP), and the REAL SkyGen Creator pack
// (BP/scripts/main.js) running in the project's harness mock - one process, one world.
//
//   Discord (fake client) -> bot commands -> store queue -> HTTP + HMAC -> link pack -> "sg:discord" -> main pack
//   main pack -> "sglink:out" -> link pack outbox -> HTTP + HMAC -> bot -> Discord log / replies
//
// What is simulated, and only this: the Discord gateway (a fake client object), the engine's script-event queue
// (the harness mock does not fire system after-events; `bus` delivers them on the next tick, sourceType
// "Server", 2048-char limit, like the link pack's own fake), and the passing of time (`clock.advance` moves
// Date.now for everyone at once, so the bot's re-send delay and the link pack's 30 s re-relay can be crossed
// without waiting). Nothing in the three parts is stubbed or patched.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import netNode from "node:net";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const at = (rel) => path.join(ROOT, rel);
const urlOf = (rel) => pathToFileURL(at(rel)).href;
/** The bot folder alone (e.g. on the VPS) has no game or link pack: the e2e test is skipped there. */
export const HAVE_WORLD = ["BP/scripts/main.js", "link_pack/scripts/main.js", "harness/mock/server.js", "link_pack/test/fake/server-net.js"].every((p) =>
  fs.existsSync(at(p)),
);

// --- one clock for everybody (installed before anything below is imported) --------------------------------
const realNow = Date.now.bind(Date);
let skewMs = 0;
Date.now = () => realNow() + skewMs;
export const clock = {
  /** Let `ms` pass for the bot, the link pack and the game at once. */
  advance(ms) {
    skewMs += ms;
  },
};

// --- module hooks: @minecraft/* -> the harness mock / link pack fakes; pack .js files parsed as ESM -----------
const MOCK = urlOf("harness/mock/server.js");
const SHIM = "sg-e2e:minecraft-server";
let hooked = false;
function installHooks() {
  if (hooked) return;
  hooked = true;
  const rootUrl = pathToFileURL(ROOT + path.sep).href;
  const esm = ["BP/", "harness/", "link_pack/"].map((d) => rootUrl + d);
  const map = {
    "@minecraft/server": SHIM,
    "@minecraft/server-ui": urlOf("harness/mock/server-ui.js"),
    "@minecraft/server-net": urlOf("link_pack/test/fake/server-net.js"),
    "@minecraft/server-admin": urlOf("link_pack/test/fake/server-admin.js"),
  };
  registerHooks({
    resolve(spec, context, next) {
      if (map[spec]) return { url: map[spec], shortCircuit: true };
      if (spec === MOCK) return { url: MOCK, shortCircuit: true };
      // like harness/loader.mjs: a feature module that does not exist yet is an empty stub
      const idx = /^\.\/(\w+)\/index\.js$/.exec(spec);
      if (idx && context.parentURL?.startsWith(`${rootUrl}BP/`) && !fs.existsSync(fileURLToPath(new URL(spec, context.parentURL)))) {
        return { url: `sg-e2e-stub:${idx[1]}`, shortCircuit: true };
      }
      return next(spec, context);
    },
    load(url, context, next) {
      // The harness mock is built from the 2.11.0-beta typings but does not export ScriptEventSource, which the
      // link pack imports; the shim adds the engine's values and re-exports the one mock instance.
      if (url === SHIM) {
        const src = `export * from ${JSON.stringify(MOCK)};\nexport const ScriptEventSource = Object.freeze({ Block: "Block", Entity: "Entity", NPCDialogue: "NPCDialogue", Server: "Server" });\n`;
        return { format: "module", source: src, shortCircuit: true };
      }
      if (url.startsWith("sg-e2e-stub:")) return { format: "module", source: "export default {};", shortCircuit: true };
      const plain = url.split("?")[0];
      if (plain.endsWith(".js") && esm.some((d) => plain.startsWith(d))) {
        return { format: "module", source: fs.readFileSync(fileURLToPath(plain)), shortCircuit: true };
      }
      return next(url, context);
    },
  });
}

const settle = () => new Promise((r) => setImmediate(r));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = netNode.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Test-only values (never real): a token in the right shape and a 43-character secret. */
export const TEST_TOKEN = "e2eFakeToken0.notreal.e2eFakeTokenNotReal";
export const TEST_SECRET = "e2e-only-not-a-real-secret-0123456789abcdef";

/** Boots the whole chain. Returns the world `W` the tests drive. */
export async function bootWorld() {
  installHooks();
  const mc = await import(MOCK);
  const ui = (await import(urlOf("harness/mock/server-ui.js"))).__uiHarness;
  const H = mc.__harness;
  const { system } = mc;

  // console capture (the packs print to the BDS console); dumped by the test on failure
  const lines = [];
  const realConsole = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of Object.keys(realConsole)) console[k] = (...a) => lines.push(`${k}: ${a.map(String).join(" ")}`);

  // --- the engine's script-event queue ---------------------------------------------------------------
  const subs = [];
  const sig = system.afterEvents.scriptEventReceive;
  const realSubscribe = sig.subscribe.bind(sig);
  sig.subscribe = (cb, options) => {
    subs.push({ cb, namespaces: options?.namespaces });
    return realSubscribe(cb, options);
  };
  const bus = { pending: [], held: [], log: [], holdIf: null };
  system.sendScriptEvent = (id, message) => {
    if (H.phase === "early") throw new Error("sendScriptEvent can't be called in early-execution mode");
    if (typeof id !== "string" || !/^[a-z0-9_]+:[a-z0-9_.-]+$/i.test(id)) throw new Error(`NamespaceNameError: ${id}`);
    if (typeof message !== "string" || message.length > 2048) throw new Error(`script event message too long (${message?.length})`);
    const ev = { id, message, sourceType: "Server" };
    bus.log.push(ev);
    (bus.holdIf?.(ev) ? bus.held : bus.pending).push(ev);
  };
  bus.dispatch = () => {
    const batch = bus.pending.splice(0);
    for (const ev of batch) {
      for (const s of [...subs]) {
        if (s.namespaces && !s.namespaces.some((ns) => ev.id.startsWith(`${ns}:`))) continue;
        try {
          s.cb({ ...ev });
        } catch (e) {
          lines.push(`bus: a ${ev.id} subscriber threw: ${e?.stack ?? e}`);
        }
      }
    }
  };
  /** Hold back script events matching `pred` (a lagging server); release() lets them through, in order. */
  bus.hold = (pred) => (bus.holdIf = pred);
  bus.release = () => {
    bus.holdIf = null;
    bus.pending.push(...bus.held.splice(0));
  };
  /** What a player / command block typing /scriptevent looks like. */
  bus.foreign = (id, message, sourceType = "Entity", sourceEntity = {}) => bus.pending.push({ id, message, sourceType, sourceEntity });
  /** Events the main pack sent (parsed; frames skipped), optionally only those still held. */
  bus.outEvents = (from = bus.log) =>
    from.filter((e) => e.id === "sglink:out" && e.message.startsWith("{")).map((e) => JSON.parse(e.message));

  // --- the two packs, loaded the way a BDS loads them (early phase, then startup, then world load) --------
  const port = await freePort();
  const admin = await import(urlOf("link_pack/test/fake/server-admin.js"));
  const net = await import(urlOf("link_pack/test/fake/server-net.js"));
  admin.adminControl.set({ bridge_url: `http://127.0.0.1:${port}`, bridge_secret: TEST_SECRET, server_id: "main" });
  // a man in the middle: tamper(fn) rewrites reply bodies on their way to the link pack (fn = null: off)
  const realRequest = net.http.request;
  let tamperFn = null;
  net.http.request = (req) =>
    realRequest(req).then((res) => {
      const body = tamperFn ? tamperFn(res.body) : res.body;
      return body === res.body ? res : new net.HttpResponse(res.request, res.status, body, res.headers);
    });
  const tamper = (fn) => (tamperFn = fn);
  H.enableBetaChatSend();
  await import(urlOf("BP/scripts/main.js"));
  await import(urlOf("link_pack/scripts/main.js"));
  const bp = (rel) => import(urlOf(`BP/scripts/${rel}`));
  const game = {
    bridge: await bp("discord/bridge.js"),
    links: await bp("discord/links.js"),
    deliver: await bp("discord/deliver.js"),
    money: await bp("core/money.js"),
    punish: await bp("staff/punish.js"),
    codes: await bp("discord/codes.js"), // /generate redeem codes (revokeInGame = the admin screen's revoke)
  };
  H.fireStartup();
  H.fireWorldLoad();
  (await bp("social/rules.js")).rulesData().showOnFirstJoin = false;
  (await bp("core/settings.js")).setSetting("setupOffered", true);

  // --- bot side -------------------------------------------------------------------------------------------
  const { Events } = await import("discord.js");
  const { loadConfig } = await import("../src/config.js");
  const { openStore } = await import("../src/store/index.js");
  const { startBridge } = await import("../src/bridge/server.js");
  const { startDiscord } = await import("../src/discord/index.js");
  const F = await import("./commands.fakes.js");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-e2e-"));
  const config = loadConfig({
    env: {
      DISCORD_TOKEN: TEST_TOKEN,
      CLIENT_ID: F.CLIENT,
      GUILD_ID: F.GUILD,
      BRIDGE_SECRET: TEST_SECRET,
      PORT: String(port),
      BRIDGE_HOST: "127.0.0.1",
      POLL_SECONDS: "1",
      DATA_DIR: dataDir,
    },
  });
  const botLines = [];
  const botLog = {
    debug() {},
    info: (...a) => botLines.push(`info ${a.join(" ")}`),
    warn: (...a) => botLines.push(`warn ${a.join(" ")}`),
    error: (...a) => botLines.push(`error ${a.map((x) => x?.stack ?? x).join(" ")}`),
    child: () => botLog,
  };
  const guild = F.fakeGuild();
  const logCh = F.fakeChannel(F.LOG_CH);
  const chatCh = F.fakeChannel(F.CHAT_CH);

  function fakeClient(opts) {
    const c = Object.assign(new EventEmitter(), { opts, user: { id: F.BOT_ID, tag: "SkyGen#0001", username: "SkyGen" } });
    c.guilds = { cache: new Map([[guild.id, guild]]), fetch: async () => guild };
    const chans = new Map([logCh, chatCh].map((ch) => [ch.id, ch]));
    c.channels = { cache: chans, fetch: async (id) => chans.get(id) ?? Promise.reject(new Error("Unknown Channel")) };
    c.login = async (token) => {
      if (token !== TEST_TOKEN) throw new Error("wrong token");
      setImmediate(() => c.emit(Events.ClientReady, c));
      return "ok";
    };
    c.destroy = async () => {
      c.destroyed = true;
      c.removeAllListeners();
    };
    return c;
  }

  let bot = null;
  async function startBot() {
    const store = openStore(config.dataDir, { log: botLog, serverId: config.serverId });
    // the owner's /setup choices (stored settings, as /setup writes them)
    store.settings.set("discord.logChannelId", F.LOG_CH);
    store.settings.set("discord.chatChannelId", F.CHAT_CH);
    const bridge = startBridge({ store, config, log: botLog });
    await bridge.ready;
    const discord = await startDiscord({ store, bridge, config, log: botLog, clientFactory: fakeClient });
    bot = { store, bridge, discord, ctx: discord.ctx, client: discord.client };
    return bot;
  }
  /** A crash: the HTTP server and Discord go away, the store is NOT closed (nothing gets a last write). */
  async function crashBot() {
    await bot.discord.stop();
    await bot.bridge.close();
    bot = null;
  }

  // --- driving ----------------------------------------------------------------------------------------------
  /** One game tick (script events first), unless a request is in flight: then real I/O gets a turn. */
  async function step() {
    if (net.netControl.inFlight === 0) {
      bus.dispatch();
      H.runTicks(1);
    }
    await settle();
  }
  async function pump(cond, label = "condition", { maxTicks = 6000, maxMs = 60000 } = {}) {
    const t0 = realNow();
    let ticks = 0;
    while (!(await cond())) {
      if (ticks++ > maxTicks || realNow() - t0 > maxMs) throw new Error(`e2e timed out waiting for: ${label}`);
      await step();
    }
  }
  const ticks = async (n) => {
    for (let i = 0; i < n; i++) await step();
  };

  function join(name, opts = {}) {
    const p = H.addPlayer({ name, location: { x: 5, y: 70, z: 5 }, ...opts });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
  }
  function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.removePlayer(p);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
  }
  function rejoin(p) {
    H.rejoinPlayer(p);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
  }
  function countItem(p, typeId) {
    const c = p.getComponent("minecraft:inventory").container;
    let n = 0;
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === typeId) n += c.getItem(i).amount;
    return n;
  }

  /** A slash command typed in Discord, sent through the real router. Returns the fake interaction. */
  function slash({ name, sub = null, opts = {}, who = F.user(), perms = [], roles = [] }) {
    const i = F.fakeInteraction({ name, sub, opts, who, perms, roles, guild });
    bot.client.emit(Events.InteractionCreate, i);
    return i;
  }
  // the reply as a member reads it: Discord markdown escapes (\- \( \_ ...) removed
  const textOf = (i) => F.textOf(i.calls.at(-1)?.[1]).replace(/\\([^A-Za-z0-9\s])/g, "$1");
  /** Pump until the interaction's reply is final (not "sending..." / not just deferred). */
  async function reply(i, label = `/${i.commandName}`) {
    await pump(() => i.calls.length > 0 && i.calls.at(-1)[0] !== "defer" && !/sending\.\.\./.test(textOf(i)), label);
    return textOf(i);
  }
  /** A member's message in the chat-bridge channel. */
  function discordMessage(who, content) {
    const m = { id: String(realNow()), channelId: F.CHAT_CH, guildId: F.GUILD, author: who, member: { displayName: who.username }, content, cleanContent: content };
    Object.assign(m, { attachments: new Map(), stickers: new Map(), webhookId: null, system: false });
    bot.client.emit(Events.MessageCreate, m);
  }

  async function close() {
    for (const [k, fn] of Object.entries(realConsole)) console[k] = fn;
    if (bot) {
      await bot.discord.stop();
      await bot.bridge.close();
      bot.store.close();
      bot = null;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  const packCrypto = await import(urlOf("link_pack/scripts/crypto.js"));
  return {
    H, ui, mc, game, net, bus, lines, botLines, config, F, Events, guild, logCh, chatCh, port, packCrypto, tamper,
    get bot() {
      return bot;
    },
    startBot, crashBot, step, pump, ticks, join, leave, rejoin, countItem, slash, reply, textOf, discordMessage, close,
  };
}
