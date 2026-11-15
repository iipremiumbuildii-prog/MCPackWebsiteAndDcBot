// Live reaction-role panels: the running bot keeps the role panels (roles.js DEFAULT_PANELS, or panels staff built
// with /community) posted in #📍・reaction-roles and answers their buttons and menus.
//   - Roles: a panel role the server doesn't have yet is made ONCE, with no permissions and not mentionable
//     (Discord puts new roles at the bottom, below the bot's own role). Existing roles are reused by name or alias
//     ("🆙・Realm Update Ping") and their ids remembered. A role the panels used (made by the bot or found by
//     name) that staff delete or rename later is not made again; showing its panel again (/setup
//     reaction-roles) brings it back. Without Manage Roles the bot says so once in the log.
//   - Roles the bot can't hand out (above its own role, moderation permissions, staff/verify/linked roles) are
//     left off the panels with one log line, and come back by themselves once fixed (role changes re-sync).
//   - Messages: one bot message per panel. Its id and a hash of what it shows live in store.settings
//     "community.posted".roles (shared with /community post roles), so a restart edits the same message, an
//     unchanged one is left alone, a deleted one is posted again and a lost id is found again among the bot's
//     own recent messages in that channel - never a second copy. Other bots' posts (Carl-bot) are never touched.
// Settings "community.rolepanels": { channelId: id | null (find #reaction-roles) | false (off), hidden: [panelId],
// made: { roleKey: roleId } (roles the bot made), seen: { roleKey: roleId } (server roles found by name) }.
// Changed with /setup reaction-roles (roles-setup.js).

import crypto from "node:crypto";
import { Events, PermissionFlagsBits } from "discord.js";
import { KEYS, channelById, getConfig, isId, normalizeName, readSetting, resolveChannel, writeSetting } from "./config.js";
import { DEFAULT_PANELS, SELECT_ID, buildRolePanels, cleanPanels, colourBlockers, createDefaultRoles, findPanelRole, handleSelect, handleToggle, resolvePanels, sendable } from "./roles.js";
import { parseCustomId } from "./interactions.js";
import { botMember, privateReply, roleProblem } from "./util.js";
import { runtimeOf } from "./runtime.js";

export const SETTINGS_KEY = "community.rolepanels";
export const SYNC_EVERY_MS = 15 * 60_000; // re-check the posted panels (one deleted while the bot couldn't see it)
export const SETTLE_MS = 5000; // role changes come in bursts (dragging the role order): one sync once they settle
const GONE = new Set([10003, 10008]); // Unknown Channel / Unknown Message: really deleted, safe to post again
const SCAN_LIMIT = 50;
const PANEL_ID = /^[a-z0-9-]{1,20}$/;

const roleKey = (entry) => normalizeName(entry?.name);
const plain = (x) => (typeof x?.toJSON === "function" ? x.toJSON() : x);
const errText = (err) => String(err?.message ?? err).slice(0, 200);

function idMap(raw) {
  const out = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw).slice(0, 300)) if (k && isId(v)) out[k] = v;
  }
  return out;
}

/** The stored settings, cleaned: { channelId: id | null | false, hidden: [panelId], made: { key: roleId }, seen: { key: roleId } }. */
export function rolePanelSettings(store) {
  const raw = readSetting(store, SETTINGS_KEY, {}) ?? {};
  return {
    channelId: raw.channelId === false ? false : isId(raw.channelId) ? raw.channelId : null,
    hidden: Array.isArray(raw.hidden) ? [...new Set(raw.hidden.filter((x) => typeof x === "string" && PANEL_ID.test(x)))].slice(0, 20) : [],
    made: idMap(raw.made),
    seen: idMap(raw.seen),
  };
}

export async function saveRolePanelSettings(store, patch) {
  await writeSetting(store, SETTINGS_KEY, { ...rolePanelSettings(store), ...patch });
  return rolePanelSettings(store);
}

/** Every panel, hidden ones too: a staff-built /community panel wins over the default with the same id. */
export function allPanels(store) {
  const cfg = getConfig(store);
  const custom = cfg.panels?.length ? cleanPanels(cfg.panels) : [];
  const list = DEFAULT_PANELS.map((d) => custom.find((p) => p.id === d.id) ?? d);
  for (const p of custom) if (!list.some((x) => x.id === p.id)) list.push(p);
  return list;
}

export function shownPanels(store) {
  const { hidden } = rolePanelSettings(store);
  return allPanels(store).filter((p) => !hidden.includes(p.id));
}

/** Short hash of what a panel message shows (embeds + components): unchanged panels are not edited again. */
export function panelSig(payload) {
  const body = sendable(payload);
  const json = JSON.stringify([(body.embeds ?? []).map(plain), (body.components ?? []).map(plain)]);
  return crypto.createHash("sha1").update(json).digest("hex").slice(0, 16);
}

/** True when a message is the bot's copy of `panel` (same title, or that panel's menu). */
export function looksLikePanel(message, panel) {
  const e = message?.embeds?.[0];
  if ((e?.title ?? e?.data?.title) === panel.title) return true;
  for (const row of message?.components ?? []) {
    for (const c of plain(row)?.components ?? []) if ((c?.custom_id ?? c?.customId) === `${SELECT_ID}:${panel.id}`) return true;
  }
  return false;
}

/**
 * A toggle's role comes from its custom id, so it must really be a button on the clicked message: a forged id
 * can't hand out a role that is on no panel (menus are already limited to their message's own options).
 */
function buttonOnMessage(interaction) {
  const rows = interaction?.message?.components;
  if (!Array.isArray(rows)) return true; // no message data to check against
  return rows.some((row) => (plain(row)?.components ?? []).some((c) => (c?.custom_id ?? c?.customId) === interaction.customId));
}

/** Panel roles the bot made earlier carry their id, so a role staff renamed still counts (and isn't made twice). */
function withMadeIds(panels, made, guild) {
  const has = (id) => isId(id) && Boolean(guild.roles?.cache?.get?.(id));
  return panels.map((p) => ({ ...p, roles: (p.roles ?? []).map((r) => (!isId(r.roleId) && has(made[roleKey(r)]) ? { ...r, roleId: made[roleKey(r)] } : r)) }));
}

function guildRoles(guild) {
  const cache = guild?.roles?.cache;
  return cache && typeof cache.values === "function" ? [...cache.values()] : [];
}

/** false only when Discord says the bot lacks Manage Roles (unknown = try, and report what Discord answers). */
function canManageRoles(guild) {
  const perms = botMember(guild)?.permissions;
  try {
    return !perms || typeof perms.has !== "function" || perms.has(PermissionFlagsBits.ManageRoles);
  } catch {
    return true;
  }
}

/** A message by id, fresh from Discord. -> message | null (deleted) | undefined (couldn't check: access, network). */
async function fetchFresh(channel, id) {
  if (!isId(id) || typeof channel?.messages?.fetch !== "function") return null;
  try {
    return (await channel.messages.fetch({ message: id, force: true })) ?? null;
  } catch (err) {
    return GONE.has(err?.code) ? null : undefined;
  }
}

async function ownRecent(channel, botId) {
  if (!botId || typeof channel?.messages?.fetch !== "function") return [];
  try {
    const got = await channel.messages.fetch({ limit: SCAN_LIMIT });
    const list = got ? [...(typeof got.values === "function" ? got.values() : got)] : [];
    return list.filter((m) => m?.author?.id === botId);
  } catch {
    return [];
  }
}

/** opts: settleMs (role-change debounce). -> { sync, schedule, stop, onInteraction, isPanelMessage, last } */
export function createRolePanels(ctx, { settleMs = SETTLE_MS } = {}) {
  const told = new Set();
  let chain = Promise.resolve();
  let timer = null;
  let stopped = false;
  let last = null;
  const rt = () => runtimeOf(ctx);
  const once = (key, level, text) => {
    if (told.has(key)) return;
    told.add(key);
    rt().log[level](text);
  };

  /**
   * Makes the shown panels' missing roles and remembers the server roles the others were found as (seen). A role
   * the panels used before (made, or seen) that has no match now was deleted or renamed by staff: it is left off
   * and NOT made again. -> { created: [names], gone: [names], problem }
   */
  async function ensureRoles(guild, panels, s) {
    const all = guildRoles(guild);
    const seen = { ...s.seen };
    const todo = [];
    for (const r of panels.flatMap((p) => p.roles ?? [])) {
      if (!r?.name || isId(r.roleId)) continue; // staff-built entry, or a role the bot made that still exists
      const hit = findPanelRole(all, r, guild);
      if (hit) seen[roleKey(r)] = hit.id;
      else todo.push(r);
    }
    if (JSON.stringify(seen) !== JSON.stringify(s.seen)) await saveRolePanelSettings(rt().store, { seen });
    const held = (r) => isId(s.made[roleKey(r)]) || isId(s.seen[roleKey(r)]);
    const gone = todo.filter(held).map((r) => r.name);
    const need = todo.filter((r) => !held(r));
    if (gone.length) once(`gone:${gone.join("|")}`, "info", `[roles] ${gone.length} role(s) the panels used were deleted or renamed on the server, so they are left off and not made again: ${gone.join(", ")}. /setup reaction-roles panel:<panel> show:True makes them again.`);
    if (!need.length) return { created: [], gone, problem: null };
    if (!canManageRoles(guild)) {
      once("no-manage-roles", "warn", `[roles] the bot needs the Manage Roles permission to create ${need.length} reaction role(s) (${need.map((r) => r.name).join(", ")}) and to hand roles out. Turn it on for the bot's role in Server Settings > Roles - the panels update by themselves.`);
      return { created: [], gone, problem: "manage_roles" };
    }
    const made = { ...s.made };
    const created = [];
    let problem = null;
    // saved after every role, so a crash or a failure half way still knows which roles the bot made
    const onCreate = async (r, role) => {
      made[roleKey(r)] = role.id;
      created.push(r.name);
      await saveRolePanelSettings(rt().store, { made });
    };
    try {
      await createDefaultRoles(guild, panels, { styled: true, pingable: false, skip: held, onCreate });
    } catch (err) {
      problem = errText(err);
      once(`create:${problem}`, "warn", `[roles] couldn't create a reaction role: ${problem} (the bot needs Manage Roles; a server holds at most 250 roles)`);
    }
    if (created.length) rt().log.info(`[roles] created ${created.length} reaction role(s) with no permissions, not mentionable: ${created.join(", ")}`);
    return { created, gone, problem };
  }

  /** Drops roles the bot can't or mustn't hand out. -> { panels, blocked: [{ panel, roleId, name, problem }] } */
  function usable(panels, guild) {
    const guarded = rt().protectedRoleIds(guild);
    const blocked = [];
    const out = panels.map((p) => ({
      ...p,
      roles: p.roles.filter((r) => {
        const role = guild.roles?.cache?.get?.(r.roleId) ?? null;
        const problem = guarded.has(r.roleId) ? `${role?.name ?? r.name} is a staff, linked or verify role` : roleProblem(role, guild);
        if (problem) blocked.push({ panel: p.id, roleId: r.roleId, name: role?.name ?? r.name, problem: problem.replace(/\*\*/g, "") });
        return !problem;
      }),
    }));
    return { panels: out, blocked };
  }

  function reportBlocked(guild, blocked) {
    if (!blocked.length) return;
    const below = blocked.filter((b) => b.problem.startsWith("Drag the bot's role"));
    const parts = [];
    if (below.length) parts.push(`drag the bot's role (${botMember(guild)?.roles?.highest?.name ?? "the bot's role"}) above ${below.map((b) => `@${b.name}`).join(", ")} in Server Settings > Roles`);
    const byProblem = new Map();
    for (const b of blocked.filter((x) => !below.includes(x))) byProblem.set(b.problem, [...(byProblem.get(b.problem) ?? []), `@${b.name}`]);
    for (const [problem, names] of byProblem) parts.push(names.length > 1 ? `${problem} (${names.join(", ")})` : `${names[0]}: ${problem}`);
    const key = `blocked:${blocked.map((b) => `${b.roleId}=${b.problem}`).sort().join("|")}`;
    once(key, "warn", `[roles] ${blocked.length} role(s) are left off the role panels until fixed - ${parts.join("; ")}. They are added by themselves once fixed.`);
  }

  async function upsert(channel, ref, payload, panel, findOwn, force) {
    const body = sendable(payload);
    const sig = panelSig(payload);
    const here = ref?.channelId === channel.id && isId(ref?.messageId);
    let message = here ? await fetchFresh(channel, ref.messageId) : null;
    if (message === undefined) return { result: "failed", ref, why: "the bot can't read its panel message (needs Read Message History)" };
    if (!message && !here) message = await findOwn(panel);
    const next = (m) => ({ channelId: channel.id, messageId: m.id, sig });
    const old = ref && !here ? ref : null; // it was in another channel: that copy goes once this one is up
    if (message && here && !force && ref.sig === sig) return { result: "unchanged", ref };
    if (message) {
      try {
        await message.edit(body);
        return { result: "edited", ref: next(message), old };
      } catch (err) {
        if (!GONE.has(err?.code)) return { result: "failed", ref, why: errText(err) };
      }
    }
    try {
      const sent = await channel.send(body);
      return { result: "posted", ref: next(sent), old };
    } catch (err) {
      return { result: "failed", ref, why: `${errText(err)} - the bot needs View Channel, Send Messages, Embed Links and Read Message History there` };
    }
  }

  /** Removes the bot's own old panel message (moved to another channel, or the panel was hidden). */
  async function retire(guild, ref, botId) {
    if (!botId || !isId(ref?.channelId) || !isId(ref?.messageId)) return false;
    const ch = await channelById(guild, ref.channelId);
    const m = ch ? await fetchFresh(ch, ref.messageId) : null;
    if (!m || m.author?.id !== botId) return false;
    try {
      await m.delete();
      return true;
    } catch {
      return false;
    }
  }

  async function syncNow({ force = false } = {}) {
    const store = rt().store;
    const guild = await rt().guild();
    if (!guild) return { ok: false, reason: "no_guild" };
    const s = rolePanelSettings(store);
    if (s.channelId === false) return { ok: false, reason: "off" };
    const channel = await resolveChannel(guild, s.channelId, "roles");
    if (!channel) {
      const text = s.channelId ? `the role panel channel <#${s.channelId}> is gone - pick another with /setup reaction-roles` : "no #reaction-roles channel found, so the role panels are not posted - pick one with /setup reaction-roles";
      once(`no-channel:${s.channelId}`, "info", `[roles] ${text}`);
      return { ok: false, reason: "no_channel" };
    }
    const botId = ctx.client?.user?.id ?? botMember(guild)?.id ?? null;
    const roles = await ensureRoles(guild, withMadeIds(shownPanels(store), s.made, guild), s);
    const { panels: resolved, missing } = resolvePanels(withMadeIds(shownPanels(store), rolePanelSettings(store).made, guild), guild);
    const { panels, blocked } = usable(resolved, guild);
    reportBlocked(guild, blocked);
    const colours = panels.find((p) => p.id === "colours");
    const hiding = colours?.roles.length ? colourBlockers(guild, colours.roles.map((r) => r.roleId)) : [];
    if (hiding.length) {
      const names = `${hiding.slice(0, 8).map((r) => `@${r.name}`).join(", ")}${hiding.length > 8 ? ` and ${hiding.length - 8} more` : ""}`;
      once(`colours:${hiding.map((r) => r.id).join()}`, "info", `[roles] a name shows the colour of its highest coloured role, so ${names} win over the 🎨 name colours for members who have them - to let the picked colour show, drag the name-colour roles above the ones most members have (keep the bot's role above them)`);
    }
    const payloads = buildRolePanels(panels, { serverName: getConfig(store).serverName });
    const before = readSetting(store, KEYS.posted, {})?.roles ?? {};
    const refs = { ...before };
    const counts = { posted: 0, edited: 0, unchanged: 0, failed: 0, removed: 0 };
    const taken = new Set(Object.values(refs).map((r) => r?.messageId));
    let recent = null;
    const findOwn = async (panel) => {
      recent ??= await ownRecent(channel, botId);
      const hit = recent.find((m) => !taken.has(m.id) && looksLikePanel(m, panel)) ?? null;
      if (hit) taken.add(hit.id);
      return hit;
    };
    for (const p of payloads) {
      const res = await upsert(channel, refs[p.panelId], p, panels.find((x) => x.id === p.panelId), findOwn, force);
      counts[res.result]++;
      if (res.ref) refs[p.panelId] = res.ref;
      if (res.old) await retire(guild, res.old, botId); // moved to another channel: the old copy goes
      if (res.why) once(`fail:${channel.id}:${res.why}`, "warn", `[roles] role panels in #${channel.name ?? channel.id}: ${res.why}`);
    }
    for (const id of s.hidden) {
      if (!refs[id]) continue;
      if (await retire(guild, refs[id], botId)) counts.removed++;
      delete refs[id];
    }
    if (JSON.stringify(refs) !== JSON.stringify(before)) await writeSetting(store, KEYS.posted, { ...(readSetting(store, KEYS.posted, {}) ?? {}), roles: refs });
    if (counts.posted || counts.edited || counts.removed) {
      rt().log.info(`[roles] role panels in #${channel.name ?? channel.id}: ${counts.posted} posted, ${counts.edited} updated, ${counts.unchanged} unchanged${counts.removed ? `, ${counts.removed} removed` : ""}`);
    }
    return {
      ok: counts.failed === 0 && !roles.problem,
      channel,
      ...counts,
      created: roles.created,
      gone: roles.gone,
      rolesProblem: roles.problem,
      blocked,
      colourBlockers: hiding.map((r) => ({ id: r.id, name: r.name })),
      missing: missing.map((m) => m.name),
      panels: panels.map((p) => ({ id: p.id, title: p.title, roles: p.roles.length })),
    };
  }

  /** One sync at a time; resolves with its result (never rejects). opts: { force } edits even unchanged panels. */
  function sync(opts = {}) {
    const run = chain.then(async () => {
      if (stopped) return { ok: false, reason: "stopped" };
      try {
        return await syncNow(opts);
      } catch (err) {
        rt().log.warn(`[roles] role panel sync failed: ${err?.stack ?? err}`);
        return { ok: false, reason: "error", error: errText(err) };
      }
    });
    chain = run.then((res) => void (last = res));
    return run;
  }

  /** A sync after `delay` ms; asks made while one is pending are merged into it. */
  function schedule(delay = settleMs) {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      void sync();
    }, Math.max(0, delay));
    timer.unref?.();
  }

  /** Our role buttons and menus (sgc:rr:...). -> true when handled, false when not ours. */
  async function onInteraction(interaction) {
    const parsed = parseCustomId(interaction?.customId);
    const button = typeof interaction?.isButton === "function" && interaction.isButton();
    const select = typeof interaction?.isStringSelectMenu === "function" && interaction.isStringSelectMenu();
    if (!((parsed?.kind === "toggle" && button) || (parsed?.kind === "select" && select))) return false;
    if (!interaction.guild || interaction.guildId !== ctx.config.guildId) {
      await privateReply(interaction, "error", "Wrong server", "This button only works in its own server.");
      return true;
    }
    if (parsed.kind === "toggle" && !buttonOnMessage(interaction)) {
      await privateReply(interaction, "muted", "Old button", "That button isn't on this panel any more.");
      return true;
    }
    try {
      if (parsed.kind === "toggle") await handleToggle(rt(), interaction, parsed.roleId);
      else await handleSelect(rt(), interaction);
    } catch (err) {
      rt().log.error(`[roles] ${interaction.customId} by ${interaction.user?.id} failed: ${err?.stack ?? err}`);
      await privateReply(interaction, "error", "Something went wrong", "That didn't work because of a bot error. It was logged for the owner - try again in a moment.");
    }
    return true;
  }

  return {
    sync,
    schedule,
    onInteraction,
    last: () => last,
    isPanelMessage: (id) => Boolean(id) && Object.values(readSetting(rt().store, KEYS.posted, {})?.roles ?? {}).some((r) => r?.messageId === id),
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * Attaches the role panels to a logged-in client: role buttons/menus, a sync soon after start, after role
 * changes (order, permissions, deletes) and after one of its messages is deleted, plus a check every 15 minutes.
 * opts: firstMs, everyMs, settleMs (tests). -> detach()
 */
export function wireRolePanels(client, ctx, { firstMs = 2000, everyMs = SYNC_EVERY_MS, ...opts } = {}) {
  if (!client || typeof client.on !== "function" || !ctx?.store || !ctx?.config) return () => {};
  ctx.rolePanels?.stop?.();
  const panels = createRolePanels(ctx, opts);
  ctx.rolePanels = panels;
  const ours = (x) => (x?.guild?.id ?? x?.guildId) === ctx.config.guildId;
  const guard = (name, fn) => (...args) => {
    Promise.resolve()
      .then(() => fn(...args))
      .catch((err) => runtimeOf(ctx).log.error(`[roles] ${name} failed: ${err?.stack ?? err}`));
  };
  const listeners = [
    [Events.InteractionCreate, guard("role button", (i) => panels.onInteraction(i))],
    [Events.GuildRoleUpdate, guard("role update", (_old, role) => ours(role) && panels.schedule())],
    [Events.GuildRoleDelete, guard("role delete", (role) => ours(role) && panels.schedule())],
    // only arrives with the GuildMessages intent; the 15-minute check catches the rest
    [Events.MessageDelete, guard("panel delete", (m) => ours(m) && panels.isPanelMessage(m?.id) && panels.schedule(1000))],
  ];
  for (const [event, fn] of listeners) client.on(event, fn);
  const every = setInterval(() => panels.schedule(0), everyMs);
  every.unref?.();
  panels.schedule(firstMs);
  return () => {
    clearInterval(every);
    panels.stop();
    for (const [event, fn] of listeners) client.off?.(event, fn);
    if (ctx.rolePanels === panels) ctx.rolePanels = null;
  };
}
