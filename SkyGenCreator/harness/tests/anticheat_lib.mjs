// Shared set-up for every anti-cheat test (scenario.anticheat_*.test.mjs). See ANTICHEAT_CONTRACT.md.
//
//   const A = await setupAntiCheat({ also: ["social"] });   // loads anticheat/ (+ other modules), boots
//   fresh();                                                  // between tests: no players, defaults, no flags
//   const p = addPlayer("Cheater", { location, view, gameMode: "Survival", tags: [], admin: false });
//   swing(p); hit(p, target); hurtBefore(p, target) ... -> fire the events the checks listen to
//   ticks(20)                                                 // advance the world (asserts no exceptions)
//   vl(p, "combat.cps"), flags(), alertsTo(staff), kicks(), bans()
//
// Time: system.currentTick is the mock's tick counter; Date.now() is tied to it (50 ms per tick,
// plus whatever advanceMs() added), so a check that reads either sees one consistent clock.
import assert from "node:assert/strict";
import { GameMode, ItemStack, system, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

export { assert, GameMode, H, ItemStack, system, ui, world };
export const S = "../../BP/scripts/";
export const M = {}; // core, menu, logs, punish, settings, modules, cmd - filled by setupAntiCheat()

// --- clock -----------------------------------------------------------------------------------------
const CLOCK_BASE = 1_800_000_000_000;
let extraMs = 0;
const realNow = Date.now;
Date.now = () => CLOCK_BASE + H.currentTick * 50 + extraMs;
/** Move the wall clock forward without running ticks (sub-tick timing, e.g. two clicks 30 ms apart). */
export function advanceMs(ms) {
    extraMs += ms;
}
export const realDateNow = realNow;

// --- boot ------------------------------------------------------------------------------------------
const commandsRun = []; // every overworld runCommand text (kick goes through /kick)

/**
 * Load anticheat/ and boot it. `also`: other module ids to import (BP/scripts/<id>/index.js) and
 * init before the anti-cheat starts, e.g. ["social"] for the chat formatter.
 */
export async function setupAntiCheat({ also = [] } = {}) {
    if (M.core) return M;
    M.modules = await import(`${S}core/modules.js`);
    M.cmd = await import(`${S}core/cmd.js`);
    M.settings = await import(`${S}core/settings.js`);
    for (const id of also) await import(`${S}${id}/index.js`);
    await import(`${S}anticheat/index.js`);
    M.core = await import(`${S}anticheat/core.js`);
    M.log = await import(`${S}anticheat/core_log.js`);
    M.menu = await import(`${S}anticheat/menu.js`);
    M.players = await import(`${S}anticheat/menu_players.js`);
    M.logs = await import(`${S}staff/logs.js`);
    M.punish = await import(`${S}staff/punish.js`);
    M.ui = await import(`${S}core/ui.js`);

    system.beforeEvents.startup.subscribe((ev) => M.cmd.registerAll(ev.customCommandRegistry));
    H.fireStartup();
    H.fireWorldLoad();
    for (const id of also) M.modules.getModule(id)?.init?.();
    M.modules.getModule("anticheat").init();

    const dim = H.dimension();
    const realRun = dim.runCommand;
    dim.runCommand = (text) => {
        commandsRun.push(String(text));
        if (String(text).startsWith("kick ")) return { successCount: 1 };
        return realRun(text);
    };
    H.runTicks(1);
    return M;
}

/** Between tests: every player gone, every config back to defaults, no flags, VL or messages. */
export function fresh() {
    for (const p of world.getAllPlayers()) H.removePlayer(p);
    M.core.resetCheckCfg();
    M.core.setAcCfg({ ...M.core.GLOBAL_DEFAULTS });
    M.core.clearFlags();
    M.core.resetRuntime();
    for (const id of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) H.dimension(id).__blocks.clear();
    commandsRun.length = 0;
    ui.clear();
    H.runTicks(2); // deferred work from the previous test lands now, then is forgotten
    H.clearWorldMessages();
    H.clearExceptions();
    H.clearWarnings();
}

// --- players ---------------------------------------------------------------------------------------
let serial = 0;
const unit = (v) => {
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / len, y: v.y / len, z: v.z / len };
};

/**
 * A new online player. opts: location {x,y,z} (default 0.5 65 0.5), view {x,y,z} (normalised),
 * gameMode "Survival"|"Creative"|"Adventure"|"Spectator", tags [], admin (adds the admin tag),
 * staff (adds the moderator tag), op, dimensionId, exact (keep `name` without a serial suffix).
 */
export function addPlayer(name = "P", opts = {}) {
    const p = H.addPlayer({
        name: opts.exact ? name : `${name}${++serial}`,
        op: !!opts.op,
        location: { ...(opts.location ?? { x: 0.5, y: 65, z: 0.5 }) },
        dimensionId: opts.dimensionId,
    });
    if (opts.view) p._viewDirection = unit(opts.view);
    if (opts.gameMode) p._gameMode = GameMode[opts.gameMode] ?? opts.gameMode;
    for (const t of opts.tags ?? []) p._tags.add(t);
    if (opts.admin) p._tags.add(M.settings.settings().adminTag);
    if (opts.staff) p._tags.add("sgmod");
    return p;
}

/** Point the player's view (and rotation, roughly) along a direction. */
export function look(p, dir) {
    p._viewDirection = unit(dir);
    p._rotation = { x: (-Math.asin(p._viewDirection.y) * 180) / Math.PI, y: (Math.atan2(-p._viewDirection.x, p._viewDirection.z) * 180) / Math.PI };
}

/** Move the player (and set movement state): move(p, {x,y,z}, { onGround, velocity, ...flags }). */
export function move(p, loc, state = {}) {
    p.location = { ...loc };
    if (state.velocity) p._velocity = { ...state.velocity };
    if ("onGround" in state) p.isOnGround = state.onGround;
    for (const k of ["isFalling", "isFlying", "isGliding", "isSwimming", "isInWater", "isClimbing", "isSprinting", "isJumping", "isSneaking"]) {
        if (k in state) p[k] = state[k];
    }
}

export function setBlock(loc, typeId, dimId = "minecraft:overworld") {
    H.setBlock(dimId, loc, typeId);
    return H.dimension(dimId).getBlock(loc);
}

export function block(loc, dimId = "minecraft:overworld") {
    return H.dimension(dimId).getBlock(loc);
}

export function effect(entity, id, amplifier = 0, duration = 600, fire = true) {
    H.setEffect(entity, id, amplifier, duration);
    if (fire) H.fireAfter("effectAdd", { entity, effect: entity.getEffect(id) });
}

/** Advance n ticks; fails the test if any scheduled callback threw. */
export function ticks(n = 1) {
    const errs = H.runTicks(n);
    if (errs.length) throw new Error(`exceptions during ticks: ${errs.map((e) => e?.stack ?? e).join("\n")}`);
}

/** Let promise chains (menus, async flows) settle. */
export async function settle(n = 8) {
    for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
}

// --- events the checks use -------------------------------------------------------------------------
export function swing(player, swingSource = "Attack", heldItemStack) {
    return H.fireAfter("playerSwingStart", { player, swingSource, heldItemStack });
}
export function hit(attacker, target) {
    return H.fireAfter("entityHitEntity", { damagingEntity: attacker, hitEntity: target });
}
/** world.beforeEvents.entityHurt - returns the event (ev.cancel). */
export function hurtBefore(attacker, target, damage = 1, cause = "entityAttack") {
    return H.fireBefore("entityHurt", { hurtEntity: target, damage, damageSource: { cause, damagingEntity: attacker } });
}
export function hurtAfter(attacker, target, damage = 1, cause = "entityAttack") {
    return H.fireAfter("entityHurt", { hurtEntity: target, damage, damageSource: { cause, damagingEntity: attacker } });
}
/** world.beforeEvents.playerBreakBlock (runs the core/events.js chain too) - returns the event. */
export function breakBefore(player, loc, typeId = "minecraft:stone", itemStack) {
    const b = setBlock(loc, typeId, player.dimension.id);
    return H.fireBefore("playerBreakBlock", { player, block: b, dimension: player.dimension, itemStack });
}
export function breakAfter(player, loc, typeId = "minecraft:stone", itemStack) {
    const b = block(loc, player.dimension.id);
    return H.fireAfter("playerBreakBlock", {
        player,
        block: b,
        dimension: player.dimension,
        itemStackBeforeBreak: itemStack,
        itemStackAfterBreak: itemStack,
        brokenBlockPermutation: { type: { id: typeId }, typeId },
    });
}
/** world.beforeEvents.playerPlaceBlock: `loc` is where the new block goes - returns the event. */
export function placeBefore(player, loc, typeId = "minecraft:stone", face = "Up") {
    const b = block(loc, player.dimension.id);
    return H.fireBefore("playerPlaceBlock", { player, block: b, dimension: player.dimension, face, faceLocation: { x: 0.5, y: 1, z: 0.5 }, permutationToPlace: { type: { id: typeId }, typeId } });
}
export function placeAfter(player, loc, typeId = "minecraft:stone") {
    const b = setBlock(loc, typeId, player.dimension.id);
    return H.fireAfter("playerPlaceBlock", { player, block: b, dimension: player.dimension });
}
export function useStart(player, itemId, useDuration = 0) {
    return H.fireAfter("itemStartUse", { source: player, itemStack: new ItemStack(itemId), useDuration });
}
export function useComplete(player, itemId, useDuration = 0) {
    return H.fireAfter("itemCompleteUse", { source: player, itemStack: new ItemStack(itemId), useDuration });
}
export function useRelease(player, itemId, useDuration = 0) {
    return H.fireAfter("itemReleaseUse", { source: player, itemStack: new ItemStack(itemId), useDuration });
}
/** world.beforeEvents.playerGameModeChange - returns the event (ev.cancel). */
export function gameModeBefore(player, to, from = player.getGameMode()) {
    return H.fireBefore("playerGameModeChange", { player, fromGameMode: from, toGameMode: GameMode[to] ?? to });
}
export function gameModeAfter(player, to, from = player.getGameMode()) {
    player._gameMode = GameMode[to] ?? to;
    return H.fireAfter("playerGameModeChange", { player, fromGameMode: from, toGameMode: player._gameMode });
}
/** A chat line (world.beforeEvents.chatSend, then vanilla delivery unless cancelled) - the event. */
export function chat(player, message) {
    return H.chat(player, message);
}
export function spawn(player, initialSpawn = false) {
    return H.fireAfter("playerSpawn", { player, initialSpawn });
}

// --- reading results -------------------------------------------------------------------------------
export const plain = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");
export const vl = (p, id) => M.core.vlOf(p, id);
export const flags = (n = 50) => M.core.recentFlags(n);
/** Flags of one check (newest first), optionally only for one player. */
export const flagsFor = (id, p) => flags(200).filter((f) => f.c === id && (!p || f.p === p.id));
/** The [AC] lines a staff member received (plain text). */
export const alertsTo = (p) => p.messages.filter((m) => m.includes("[AC]")).map(plain);
export const kicks = () => commandsRun.filter((c) => c.startsWith("kick "));
export const bans = () => M.punish.listBans();
export const acLog = () => M.logs.readLog("ac");
export const cfg = (id) => M.core.checkCfg(id);
export const setCfg = (id, patch) => M.core.setCheckCfg(id, patch);
/** Turn the alert cooldown off so every flag alerts / logs separately. */
export const noCooldown = () => M.core.setAcCfg({ alertCooldownSec: 0 });

/**
 * The six chat-CONTENT checks. They ship OFF (the owner wants unfiltered chat); an admin can turn
 * each one on. Invalid Names (chat.names) is a join check and stays on.
 */
export const CHAT_CONTENT_CHECKS = ["chat.spam", "chat.repeat", "chat.caps", "chat.links", "chat.mentions", "chat.commands"];
/** Turn the chat-content checks on (as an admin would) for a test of their behaviour. */
export function chatChecksOn(ids = CHAT_CONTENT_CHECKS) {
    for (const id of ids) M.core.setCheckCfg(id, { on: true });
}
