// anticheat/items_creative.js - the Creative Lock of the ITEMS group (registered in items.js).
//
// A Bedrock client cannot change its own game mode on the server: a non-admin only ends up in
// creative because an admin ran /gamemode, a command block or function did, or the world's default
// game mode is creative. So the lock never blames the player - no VL, no flag. It puts them back
// (block) and tells staff, once per player per 10 s: "Helper was put in creative - sent back to
// survival. Staff > Game Mode allows it." Alert mode only tells staff (once a minute while it lasts).
//
// Allowed in creative: a staff Game Mode pass (items_permit.js), builders and moderators per the
// check's toggles. What a player held when they left creative WITH permission (and every listed item
// that passed through their inventory while allowed in creative) goes on their keep list, so
// Illegal Items never takes a builder's barriers when they switch back to survival.
//
// Sending a flying player back to survival over the void would kill them and drop their inventory:
// they are first put on the ground below them, or at spawn when there is none, with a few seconds of
// slow falling and resistance.
import { GameMode, system, world } from "@minecraft/server";
import { loadJSON } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { settings } from "../core/settings.js";
import { opt } from "../staff/config.js";
import { addLog } from "../staff/logs.js";
import { checkCfg, exempt, isChecked, isExempt } from "./core.js";
import { tellStaff } from "./core_log.js";
import { inAnyFamily } from "./items_families.js";
import { clearCreativePass, hasCreativePass, keepItems, keptItems } from "./items_permit.js";
import { carriedItems, isIllegalId } from "./items_scan.js";

export const CREATIVE = "items.creative";
export const CREATIVE_REPEAT = 1200; // alert mode: a player left in creative is reported again once a minute
const NOTICE_TICKS = 200; // block mode: one notice per player per 10 s (a command block repeating /gamemode)
const LAND_DROP = 3; // blocks: a drop this small onto real ground is harmless, no teleport
const LAND_TICKS = 100; // slow falling + resistance after a landing teleport

const lastSeen = new Map(); // player id -> tick the lock last dealt with them (alert repeat)
const noticed = new Map(); // player id -> tick of the last staff notice

/**
 * May this player be in creative right now (pass, builder tag, moderator tag per the toggles)? The
 * role TAGS, not isBuilder / isStaff: those count every admin, and an admin is either exempt already
 * (core) or asked to be checked like a player (Test me, or Exempt admins off).
 */
export function creativeAllowed(player, cfg = checkCfg(CREATIVE)) {
    if (hasCreativePass(player)) return true;
    if (cfg.builders && player.hasTag(String(settings().builderTag))) return true;
    return !!cfg.staff && player.hasTag(String(opt("modTag")));
}

/** Was creative allowed for this player - the lock lets them, or the lock is not watching them at all? */
function permitted(player) {
    return creativeAllowed(player) || !isChecked(player, CREATIVE);
}

const plain = (t) => String(t).replace(/§./g, "");

function tell(player, text) {
    try {
        player.sendMessage(`§c[AC]§r §7${text}`);
    } catch {
        // left in between
    }
}

// Safe in a before-event: tellStaff and the log line are deferred.
function notice(player, text) {
    const now = system.currentTick;
    const last = noticed.get(player.id);
    if (last !== undefined && now - last < NOTICE_TICKS) return;
    noticed.set(player.id, now);
    const name = String(player.name);
    tellStaff(`§e[AC]§r ${name} §7${text}`);
    system.run(() => {
        try {
            addLog("ac", name, `Creative Lock: ${plain(text)}`);
        } catch (e) {
            warnThrottled("ac.items.creative.log", e);
        }
    });
}

const modeName = (m) => String(m).toLowerCase();

// Read-only context: cancel + notice only; the player's message goes through system.run.
export function onModeBefore(ev) {
    if (ev.toGameMode !== GameMode.Creative) return;
    const player = ev.player;
    if (!isChecked(player, CREATIVE) || isExempt(player, "all") || creativeAllowed(player)) return;
    lastSeen.set(player.id, system.currentTick); // the stay check does not repeat the notice at once
    if (checkCfg(CREATIVE).action !== "block") {
        notice(player, "was put in creative without a pass. Staff > Game Mode gives one.");
        return;
    }
    ev.cancel = true;
    notice(player, `was put in creative - kept in ${modeName(ev.fromGameMode)}. Staff > Game Mode allows it.`);
    system.run(() => tell(player, "Creative mode is locked for players."));
}

/** What a player carried out of creative with permission stays theirs; the pass ends. */
export function onModeAfter(ev) {
    const to = ev.toGameMode;
    if (to !== GameMode.Survival && to !== GameMode.Adventure) return;
    const player = ev.player;
    const from = ev.fromGameMode;
    if ((from === GameMode.Creative || from === GameMode.Spectator) && permitted(player)) keepListed(player, carriedItems(player));
    clearCreativePass(player);
}

const listed = (id) => inAnyFamily(id) || isIllegalId(id);

function keepListed(player, stacks) {
    const ids = stacks.map((s) => s.typeId).filter(listed);
    if (ids.length) keepItems(player, ids);
}

/** Inventory change: a listed item that reaches an allowed creative player's inventory stays theirs. */
export function noteCreativeItem(player, stack) {
    if (!stack || !listed(stack.typeId) || player.getGameMode() !== GameMode.Creative) return;
    if (!keptItems(player).has(stack.typeId) && permitted(player)) keepItems(player, [stack.typeId]);
}

// --- a safe landing --------------------------------------------------------------------------------

/** The Y to stand on below `at` (top of the first solid block), or undefined: void, lava, unloaded. */
function groundBelow(dim, at) {
    const range = dim.heightRange;
    const x = Math.floor(at.x);
    const z = Math.floor(at.z);
    for (let y = Math.min(Math.floor(at.y), range.max - 1); y >= range.min; y--) {
        const b = dim.getBlock({ x, y, z });
        if (!b) return undefined;
        if (b.isAir) continue;
        return b.typeId.includes("lava") ? undefined : y + 1;
    }
    return undefined;
}

/** The server's /spawn (world/warps.js store), else the player's spawn point, else the world spawn. */
function toSpawn(player) {
    const s = loadJSON("warps", undefined)?.spawn;
    if (s?.pos && typeof s.dim === "string") {
        player.teleport(s.pos, { dimension: world.getDimension(s.dim), rotation: s.rot });
        return;
    }
    const sp = player.getSpawnPoint();
    if (sp) {
        player.teleport({ x: sp.x + 0.5, y: sp.y, z: sp.z + 0.5 }, { dimension: sp.dimension });
        return;
    }
    const dimension = world.getDimension("minecraft:overworld");
    const pos = { ...world.getDefaultSpawnLocation() };
    const range = dimension.heightRange;
    pos.y = Math.min(Math.max(pos.y, range.min + 1), range.max - 1); // 32767 = "the surface"
    player.teleport(pos, { dimension });
}

/** Before a flying player loses creative: onto the ground below, or to spawn over the void. */
export function landSafely(player) {
    try {
        if (player.isOnGround) return false;
        const dim = player.dimension;
        const at = player.location;
        const ground = groundBelow(dim, at);
        if (ground !== undefined && at.y - ground <= LAND_DROP) return false;
        exempt(player, "move", LAND_TICKS);
        if (ground !== undefined) player.teleport({ x: at.x, y: ground, z: at.z }, { dimension: dim });
        else toSpawn(player);
        player.addEffect("slow_falling", LAND_TICKS, { amplifier: 0, showParticles: false });
        player.addEffect("resistance", LAND_TICKS, { amplifier: 4, showParticles: false });
        return true;
    } catch (e) {
        warnThrottled("ac.items.creative.land", e);
        return false;
    }
}

/** A player found IN creative (joined like that, or a change the before-event never saw). */
export function checkCreativeStay(player) {
    if (player.getGameMode() !== GameMode.Creative || !isChecked(player, CREATIVE) || isExempt(player, "all")) return false;
    const cfg = checkCfg(CREATIVE);
    if (creativeAllowed(player, cfg)) return false;
    const now = system.currentTick;
    const last = lastSeen.get(player.id);
    if (cfg.action !== "block") {
        if (last !== undefined && now - last < CREATIVE_REPEAT) return false;
        lastSeen.set(player.id, now);
        notice(player, "is in creative without a pass. Staff > Game Mode gives one.");
        return false;
    }
    lastSeen.set(player.id, now);
    const to = cfg.sendTo === "adventure" ? GameMode.Adventure : GameMode.Survival;
    landSafely(player);
    player.setGameMode(to);
    notice(player, `was in creative - sent back to ${modeName(to)}. Staff > Game Mode allows it.`);
    tell(player, `Creative mode is locked for players - you are back in ${modeName(to)}.`);
    return true;
}

export function forgetCreative(playerId) {
    lastSeen.delete(playerId);
    noticed.delete(playerId);
}
