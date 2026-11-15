// Game -> Discord: bridge events become log lines, chat messages, roles and reply updates.
// Every handler is isolated: a failure is logged and never reaches the bridge or crashes the bot.

import { makeEmbed, field, codeBlock, editOf, ok } from "./embeds.js";
import { esc, clip, shortId, describeCommand, statusLabel, formatDuration } from "./format.js";
import { SETTING, cleanPackages, getId, setSetting } from "./settings.js";
import { addLinkedRole, removeLinkedRole } from "./roles.js";
import { PENDING_KEEP_MS } from "../commands/connect.js";
import { onCodeResult, onCodeRedeemed, onCodeRevoked } from "./redeem-events.js";

/** Command types whose results are not worth a log line. */
export const QUIET_RESULT_TYPES = new Set(["chat", "packages.list", "link.result", "unlink", "inv.see"]);

function safe(ctx, name, fn) {
  return (evt) => {
    try {
      Promise.resolve(fn(evt)).catch((err) => ctx.log.warn(`[discord] ${name} handler failed: ${err?.stack ?? err}`));
    } catch (err) {
      ctx.log.warn(`[discord] ${name} handler failed: ${err?.stack ?? err}`);
    }
  };
}

/** Log title prefix per command type; gives (and anything else) are "Delivery". */
const RESULT_TITLES = {
  "mod.ban": "Minecraft ban", "mod.unban": "Minecraft unban", "mod.kick": "Minecraft kick", console: "Console",
  "code.create": "Redeem code", "code.revoke": "Code revoke",
};

/** The log channel never shows a full redeem code, even inside the game's answer. */
const maskCodes = (text) => String(text).replace(/\b(SG-[A-Z0-9]{4}-)[A-Z0-9]{4}\b/gi, "$1****");

export async function onCmdResult(ctx, evt) {
  ctx.results.handle(evt);
  const rec = await ctx.store.queue.get(evt.cmdId);
  const cmd = rec?.cmd;
  if (cmd?.type?.startsWith("code.")) {
    await onCodeResult(ctx, evt, cmd).catch((err) => ctx.log.warn(`[discord] code result handler failed: ${err?.stack ?? err}`));
  }
  if (!cmd || QUIET_RESULT_TYPES.has(cmd.type)) return;
  const kind = evt.ok === false || evt.status === "failed" ? "error" : evt.status === "queued" ? "info" : "ok";
  const raw = evt.detail ? maskCodes(evt.detail) : "";
  const detail = raw ? (cmd.type === "console" ? codeBlock(raw) : esc(raw)) : null;
  const fields = [field("Status", statusLabel(evt.status)), field("Id", `\`${shortId(cmd.id)}\``), field("By", esc(cmd.by ?? "-"))];
  if (detail) fields.push(field("Server said", detail, false));
  const title = `${RESULT_TITLES[cmd.type] ?? "Delivery"} ${statusLabel(evt.status).toLowerCase()}`;
  await ctx.audit.send(makeEmbed(kind, title, esc(describeCommand(cmd)), fields));
}

export async function onLinked(ctx, evt) {
  const { discordId, name } = evt ?? {};
  if (typeof discordId !== "string") return;
  const role = await addLinkedRole(ctx, discordId);
  const pending = ctx.state.pendingConnect.get(discordId);
  if (pending) {
    ctx.state.pendingConnect.delete(discordId);
    if (Date.now() - pending.at < PENDING_KEEP_MS) {
      const extra = getId(ctx.store, SETTING.linkedRole) && role === "added" ? [field("Role", `You got <@&${getId(ctx.store, SETTING.linkedRole)}>.`)] : [];
      await pending.interaction
        .editReply(editOf(ok("Linked!", `Your Discord is now linked to **${esc(name)}** in Minecraft.`, extra)))
        .catch((err) => ctx.log.debug(`[discord] couldn't update the /connect reply: ${err?.message ?? err}`));
    }
  }
  const fields = [field("Discord", `<@${discordId}>`), field("Minecraft", esc(name))];
  if (role === "failed") fields.push(field("Role", "Couldn't give the linked role - check Manage Roles and the role order.", false));
  if (role === "unsafe") {
    fields.push(field("Role", "Not given: the Linked role now has moderator permissions or is the staff/admin role. Fix it, then run /setup linked-role.", false));
  }
  await ctx.audit.send(makeEmbed("ok", "Account linked", undefined, fields));
}

/** The player unlinked from the in-game menu. The bridge may already have removed the link. */
export async function onGameUnlink(ctx, evt) {
  const discordId = evt?.discordId ?? (await ctx.store.links.byPlayer(evt?.playerId))?.discordId;
  if (!discordId) return;
  const link = await ctx.store.links.byDiscord(discordId);
  if (link && link.playerId === evt.playerId) await ctx.store.links.remove(discordId);
  await removeLinkedRole(ctx, discordId);
  await ctx.audit.send(
    makeEmbed("muted", "Account unlinked (in game)", undefined, [field("Discord", `<@${discordId}>`), field("Minecraft", esc(evt.name ?? link?.name ?? evt.playerId))]),
  );
}

export async function onGameMod(ctx, evt, unban) {
  const fields = [field("Player", esc(evt.name)), field("By", esc(evt.by ?? "in game"))];
  if (!unban) fields.push(field("Length", formatDuration(evt.seconds ?? 0)));
  if (evt.reason) fields.push(field("Reason", esc(evt.reason), false));
  const link = evt.playerId ? await ctx.store.links.byPlayer(evt.playerId) : await ctx.store.links.byName(evt.name);
  if (link?.discordId) fields.push(field("Discord", `<@${link.discordId}>`));
  await ctx.audit.send(makeEmbed(unban ? "ok" : "warn", unban ? "Unbanned in Minecraft" : "Banned in Minecraft", undefined, fields));
}

export async function onGameChat(ctx, evt) {
  const name = esc(clip(evt.name, 32));
  const text = esc(clip(String(evt.text ?? "").replace(/\s+/g, " "), 1500));
  if (!text) return;
  await ctx.audit.chat(`**${name}**: ${text}`);
}

/** bot-core's bridge keeps the list itself (bridge.packages()); cache it here only when it doesn't. */
export async function onPackages(ctx, evt) {
  if (typeof ctx.bridge.packages === "function") return;
  const list = cleanPackages(evt?.list);
  await setSetting(ctx.store, SETTING.packages, { at: Date.now(), list });
}

/** Minecraft server connected / stopped syncing -> one muted log line (at most one per minute each). */
export async function onConnection(ctx, up) {
  const key = up ? "connectedLogAt" : "disconnectedLogAt";
  const now = Date.now();
  if (now - (ctx.state[key] ?? 0) < 60_000) return;
  ctx.state[key] = now;
  const text = up ? "The Minecraft server is connected to the bot." : "The Minecraft server stopped talking to the bot. Deliveries wait until it's back.";
  await ctx.audit.send(makeEmbed(up ? "ok" : "warn", up ? "Server connected" : "Server disconnected", text));
}

/** Attaches the bridge listeners once (they survive a Discord client re-login). Returns a detach function. */
export function wireBridge(ctx) {
  const b = ctx.bridge;
  const handlers = {
    "cmd.result": safe(ctx, "cmd.result", (e) => onCmdResult(ctx, e)),
    linked: safe(ctx, "linked", (e) => onLinked(ctx, e)),
    unlink: safe(ctx, "unlink", (e) => onGameUnlink(ctx, e)),
    chat: safe(ctx, "chat", (e) => onGameChat(ctx, e)),
    join: safe(ctx, "join", (e) => ctx.audit.chat(`**${esc(e.name)}** joined the server`)),
    leave: safe(ctx, "leave", (e) => ctx.audit.chat(`**${esc(e.name)}** left the server`)),
    ban: safe(ctx, "ban", (e) => onGameMod(ctx, e, false)),
    unban: safe(ctx, "unban", (e) => onGameMod(ctx, e, true)),
    status: safe(ctx, "status", (e) => {
      ctx.state.lastStatus = { online: Array.isArray(e.online) ? e.online : [], max: e.max, tps: e.tps, at: Date.now() };
    }),
    packages: safe(ctx, "packages", (e) => onPackages(ctx, e)),
    "inv.data": safe(ctx, "inv.data", (e) => ctx.invData?.handle(e)), // /invsee waits for it by command id
    "code.redeemed": (e, rec) => safe(ctx, "code.redeemed", () => onCodeRedeemed(ctx, e, rec))(e),
    "code.revoked": (e, rec) => safe(ctx, "code.revoked", () => onCodeRevoked(ctx, e, rec))(e),
    connected: safe(ctx, "connected", () => onConnection(ctx, true)),
    disconnected: safe(ctx, "disconnected", () => onConnection(ctx, false)),
  };
  for (const [name, fn] of Object.entries(handlers)) b.on(name, fn);
  return () => {
    for (const [name, fn] of Object.entries(handlers)) (typeof b.off === "function" ? b.off : b.removeListener).call(b, name, fn);
  };
}

