// Discord-side settings the owner changes with /setup. Stored in store.settings so they survive restarts.

export const SETTING = Object.freeze({
  logChannel: "discord.logChannelId",
  chatChannel: "discord.chatChannelId",
  staffRole: "discord.staffRoleId",
  adminRole: "discord.adminRoleId",
  linkedRole: "discord.linkedRoleId",
  banSync: "discord.banSync",
  packages: "discord.packagesCache",
  playerlistChannel: "discord.playerlistChannelId", // the live "who's online" list (discord/playerlist.js)
});

export function getSetting(store, key, fallback = null) {
  try {
    const v = store?.settings?.get(key, fallback);
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export async function setSetting(store, key, value) {
  await store.settings.set(key, value);
}

const SNOWFLAKE = /^\d{15,25}$/;

/** A stored channel/role id, or null when unset or malformed. */
export function getId(store, key) {
  const v = getSetting(store, key, null);
  return typeof v === "string" && SNOWFLAKE.test(v) ? v : null;
}

/** Settings key where bot-core's bridge keeps the last package list ({ list, at }). */
export const BRIDGE_PACKAGES_KEY = "bridge.packages";

/**
 * The game's package list for /give package: { at, list: [{ id, name, about }] }. Read from the bridge
 * (bridge.packages()), else its stored copy, else this module's own cache (filled by the "packages" event).
 */
export function getPackages(ctx) {
  const sources = [];
  try {
    if (typeof ctx?.bridge?.packages === "function") sources.push(ctx.bridge.packages());
  } catch {
    // fall through to the stored copies
  }
  sources.push(getSetting(ctx?.store, BRIDGE_PACKAGES_KEY, null), getSetting(ctx?.store, SETTING.packages, null));
  for (const src of sources) {
    if (src && Array.isArray(src.list) && src.list.length) return { at: Number(src.at) || 0, list: cleanPackages(src.list) };
  }
  const at = Math.max(0, ...sources.map((s) => Number(s?.at) || 0));
  return { at, list: [] };
}

/** Keeps only well-formed package entries (game data is validated before it is stored). */
export function cleanPackages(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const p of list) {
    if (!p || typeof p !== "object") continue;
    const id = typeof p.id === "string" ? p.id.trim().slice(0, 64) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 64) : id;
    const about = typeof p.about === "string" ? p.about.trim().slice(0, 200) : "";
    out.push({ id, name, about });
    if (out.length >= 200) break;
  }
  return out;
}
