// Builds the ctx every command receives: { store, bridge, config, log } from bot-core plus the Discord-side
// services (audit log channel, result waiters, the /invsee picture maker, small in-memory state).

import { createAudit } from "./logs.js";
import { createResults } from "./results.js";
import { createInvsee } from "../invsee/index.js";

export const RESULT_WAIT_MS = 15000;

function normalizeLog(log) {
  const base = log ?? console;
  const pick = (name, fallback) => (typeof base[name] === "function" ? base[name].bind(base) : fallback);
  const error = pick("error", console.error.bind(console));
  const warn = pick("warn", error);
  const info = pick("info", pick("log", warn));
  return { error, warn, info, debug: pick("debug", () => {}) };
}

export function makeContext({ store, bridge, config, log, getClient, resultWaitMs = RESULT_WAIT_MS }) {
  if (!store || !bridge || !config) throw new Error("makeContext needs store, bridge and config");
  const logger = normalizeLog(log);
  const ctx = {
    store,
    bridge,
    config,
    log: logger,
    resultWaitMs,
    client: null,
    results: createResults({ defaultMs: resultWaitMs }),
    invData: createResults({ defaultMs: resultWaitMs }), // /invsee: the game's inv.data events, by command id
    invsee: createInvsee({ setting: config.invseeTextures, log: logger }), // the picture maker (reads nothing until used)
    state: {
      lastStatus: null,
      pendingConnect: new Map(),
      chatCooldown: new Map(),
      chatBucket: null, // overall Discord -> Minecraft chat limit (gateway.js takeChatToken)
      intents: { members: true, chatBridge: false, limited: false },
      packagesAskedAt: 0,
      codeDrafts: new Map(), // /generate previews waiting for Confirm: token -> { userId, draft, at }
      codeReplies: new Map(), // code.create id -> { interaction, at }: reply to update when the game answers late
      invseeShares: new Map(), // /invsee "Post in channel": token -> { userId, inv, png, at }
    },
  };
  ctx.audit = createAudit({ getClient: getClient ?? (() => ctx.client), store, log: logger });
  return ctx;
}

/** Bridge status in one shape, whatever bot-core returns: online may be a count or a list of names. */
export function statusOf(ctx) {
  let s = {};
  try {
    s = ctx.bridge.status() ?? {};
  } catch {
    s = {};
  }
  const last = ctx.state?.lastStatus;
  const names = Array.isArray(s.online) ? s.online : Array.isArray(last?.online) ? last.online : null;
  const count = names ? names.length : Number.isFinite(Number(s.online)) ? Number(s.online) : 0;
  const lastSync = Number(s.lastSyncMs ?? s.lastSyncAt ?? 0);
  // lastSyncMs is a unix-ms time stamp; small values would be "ms ago", converted here.
  const lastSyncAt = lastSync > 1e12 ? lastSync : lastSync > 0 ? Date.now() - lastSync : 0;
  const tps = Number(s.tps ?? last?.tps);
  const max = Number(s.max ?? last?.max);
  return {
    connected: Boolean(s.connected),
    lastSyncAt,
    names: names ? names.filter((n) => typeof n === "string").slice(0, 500) : null,
    count,
    max: Number.isFinite(max) && max > 0 ? max : null,
    tps: Number.isFinite(tps) && tps > 0 ? tps : null,
  };
}
