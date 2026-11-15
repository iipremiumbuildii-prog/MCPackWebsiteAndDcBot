// Posting panels from the bot: the verify panel and the role panels. A panel the bot posted before in the
// same channel is edited instead of posted again (refs in store.settings "community.posted"), so running
// "/community post roles" after adding a role just updates the existing messages.

import { KEYS, getConfig, readSetting, resolveChannel, writeSetting, isId } from "./config.js";
import { buildVerifyPanel, gateRole } from "./verify.js";
import { buildRolePanels, panelsFromConfig, sendable } from "./roles.js";
import { messageById } from "./util.js";

async function upsert(channel, ref, payload) {
  if (ref?.channelId === channel.id && isId(ref.messageId)) {
    const old = await messageById(channel, ref.messageId);
    if (old) {
      try {
        await old.edit(payload);
        return { message: old, edited: true };
      } catch {
        // deleted or not ours any more: post a new one
      }
    }
  }
  const message = await channel.send(payload);
  return { message, edited: false };
}

const loadPosted = (store) => readSetting(store, KEYS.posted, {}) ?? {};

/** -> { ok, channel, edited, role, problem? } */
export async function postVerifyPanel(rt, guild, channel = null) {
  const cfg = getConfig(rt.store);
  const ch = channel ?? (await resolveChannel(guild, null, "verify"));
  if (!ch) return { ok: false, problem: "No verify channel found - pick one with the channel option." };
  const { role, problem } = await gateRole(guild, cfg);
  if (!role) return { ok: false, problem };
  const rules = await resolveChannel(guild, null, "rules");
  const payload = buildVerifyPanel({ roleId: role.id, serverName: cfg.serverName, rulesChannelId: rules?.id ?? null, minAgeDays: cfg.verify.minAgeDays });
  const posted = loadPosted(rt.store);
  const { message, edited } = await upsert(ch, posted.verify, payload);
  await writeSetting(rt.store, KEYS.posted, { ...loadPosted(rt.store), verify: { channelId: ch.id, messageId: message.id } });
  return { ok: true, channel: ch, edited, role, problem };
}

/** -> { ok, channel, posted: n, edited: n, panels } */
export async function postRolePanels(rt, guild, channel = null) {
  const cfg = getConfig(rt.store);
  const ch = channel ?? (await resolveChannel(guild, null, "roles"));
  if (!ch) return { ok: false, problem: "No reaction-roles channel found - pick one with the channel option." };
  const panels = panelsFromConfig(rt, guild);
  const payloads = buildRolePanels(panels, { serverName: cfg.serverName });
  if (!payloads.length) return { ok: false, problem: "No role panels yet. Use **/community roles defaults** or **/community roles add** first." };
  const refs = { ...(loadPosted(rt.store).roles ?? {}) };
  let posted = 0;
  let edited = 0;
  for (const p of payloads) {
    const res = await upsert(ch, refs[p.panelId], sendable(p));
    refs[p.panelId] = { channelId: ch.id, messageId: res.message.id };
    if (res.edited) edited++;
    else posted++;
  }
  await writeSetting(rt.store, KEYS.posted, { ...loadPosted(rt.store), roles: refs });
  return { ok: true, channel: ch, posted, edited, panels };
}
