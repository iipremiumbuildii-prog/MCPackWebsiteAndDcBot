// Discord side entry point for src/index.js (bot-core):
//
//   import { startDiscord } from './discord/index.js';
//   const discord = await startDiscord({ store, bridge, config, log });
//   ...on shutdown: await discord.stop();
//
// It builds the ctx, attaches the bridge listeners once, creates the client with the right intents, logs in
// and waits until Discord says "ready". If Discord refuses a privileged intent that isn't switched on in the
// Developer Portal (close code 4014 - discord.js does not reject login() for that), it logs in again without
// it and says which toggle to turn on, instead of hanging or crashing.

import { Events } from "discord.js";
import { createClient, isDisallowedIntents } from "./client.js";
import { makeContext } from "./context.js";
import { wireBridge } from "./events.js";
import { wirePlayerlist } from "./playerlist.js";
import { wireTickets } from "../tickets/index.js";
import { wireDonations } from "../donations/index.js";
import { wireClient } from "./gateway.js";
import { loadCommands } from "./commands.js";
import { SETTING, getId } from "./settings.js";
import { publishUpdates } from "./updates.js";
import { wireRolePanels } from "../community/rolesync.js";

export { createClient } from "./client.js";
export { registerCommands } from "./register.js";

const INVALID_TOKEN = 4004;
const DISALLOWED_INTENTS = 4014;

/** Resolves on ClientReady; rejects on a fatal gateway close (bad token, disallowed intents) or timeout. */
export function waitReady(client, ms) {
  let cancel = () => {};
  const promise = new Promise((resolve, reject) => {
    const off = () => {
      clearTimeout(timer);
      client.off(Events.ClientReady, onReady);
      client.off(Events.ShardDisconnect, onClose);
      client.off(Events.ShardError, onError);
    };
    const fail = (err) => {
      off();
      reject(err);
    };
    const onReady = () => {
      off();
      resolve();
    };
    const onClose = (ev) => {
      if (ev?.code === DISALLOWED_INTENTS) fail(Object.assign(new Error("Used disallowed intents"), { code: DISALLOWED_INTENTS }));
      else if (ev?.code === INVALID_TOKEN) fail(Object.assign(new Error("An invalid token was provided"), { code: "TokenInvalid" }));
    };
    const onError = (err) => {
      if (isDisallowedIntents(err)) fail(Object.assign(new Error("Used disallowed intents"), { code: DISALLOWED_INTENTS }));
    };
    const timer = setTimeout(() => fail(new Error("Discord login timed out (no ready event)")), ms);
    timer.unref?.();
    client.on(Events.ClientReady, onReady);
    client.on(Events.ShardDisconnect, onClose);
    client.on(Events.ShardError, onError);
    cancel = () => {
      off();
      resolve();
    };
  });
  promise.catch(() => {});
  return { promise, cancel };
}

export async function startDiscord({ store, bridge, config, log, loginTimeoutMs = 60000, clientFactory = createClient }) {
  const ctx = makeContext({ store, bridge, config, log });
  const commands = loadCommands();
  const detachEvents = wireBridge(ctx);
  const detachList = wirePlayerlist(ctx);
  const detachTickets = wireTickets(ctx); // ticket panels + 1 minute check (tickets/index.js)
  const detachDonations = wireDonations(ctx); // donation item posts from data/donations.json (donations/index.js)
  const detachBridge = () => {
    detachDonations();
    detachTickets();
    detachList();
    detachEvents();
  };

  const wantChat = Boolean(getId(store, SETTING.chatChannel));
  const attempts = [
    { members: true, chatBridge: wantChat },
    ...(wantChat ? [{ members: true, chatBridge: false }] : []),
    { members: false, chatBridge: false },
  ];

  let lastErr = null;
  for (const [n, opts] of attempts.entries()) {
    const client = clientFactory(config, opts);
    ctx.client = client;
    ctx.state.intents = { ...opts, limited: n > 0 };
    wireClient(client, ctx, commands);
    const ready = waitReady(client, loginTimeoutMs);
    try {
      await client.login(config.token);
      await ready.promise;
      if (n > 0) {
        const off = [];
        if (!opts.members) off.push("Server Members Intent");
        if (wantChat && !opts.chatBridge) off.push("Message Content Intent");
        ctx.log.warn(`[discord] logged in WITHOUT ${off.join(" and ")} - switch ${off.length > 1 ? "them" : "it"} on in the Developer Portal (Bot tab) and restart for full features.`);
      }
      lastErr = null;
      break;
    } catch (err) {
      ready.cancel();
      lastErr = err;
      ctx.client = null;
      await Promise.resolve(client.destroy()).catch(() => {});
      if (!isDisallowedIntents(err)) break;
      ctx.log.warn(`[discord] Discord refused a privileged intent (${JSON.stringify(opts)}); trying with fewer.`);
    }
  }
  if (lastErr) {
    detachBridge();
    throw friendlyLoginError(lastErr);
  }
  ctx.playerlist?.schedule(); // logged in: bring the live player list up to date
  ctx.tickets?.schedule(); // logged in: put the ticket panels up (or find the ones from before the restart)
  ctx.donations?.start(); // logged in: post / update the donation items, then watch the catalog file
  void publishUpdates(ctx); // post update log entries not posted yet (discord/updates.js; never throws)
  const detachRolePanels = wireRolePanels(ctx.client, ctx); // role panels in #reaction-roles + their buttons (community/rolesync.js)

  return {
    ctx,
    get client() {
      return ctx.client;
    },
    async stop() {
      detachRolePanels();
      detachBridge();
      const c = ctx.client;
      ctx.client = null;
      if (c) await Promise.resolve(c.destroy()).catch(() => {});
    },
  };
}

/** Turns discord.js login errors into one clear sentence for the owner. Never includes the token. */
export function friendlyLoginError(err) {
  const msg = String(err?.message ?? err);
  let text = `Discord login failed: ${msg}`;
  if (err?.code === "TokenInvalid" || /invalid token|token/i.test(msg)) {
    text = "Discord login failed: DISCORD_TOKEN is wrong or was reset. Developer Portal > Bot > Reset Token, paste it in .env, restart.";
  } else if (isDisallowedIntents(err)) {
    text = "Discord login failed: turn on Server Members Intent in the Developer Portal (Bot tab), then restart.";
  }
  const out = new Error(text);
  out.cause = err;
  return out;
}
