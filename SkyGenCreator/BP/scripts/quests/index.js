// quests/index.js - Quests, Achievements and Redeem Codes (daily rewards live in social/daily.js).
// main.js imports this for side effects: commands and the module entry are declared here, and the
// event wiring happens in init() once the world exists.
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { flow } from "../core/ui.js";
import { posKey } from "../core/util.js";
import { isGenBlock } from "../gens/registry.js";
import { vanillaBlockOf } from "../gens/genloot.js";
import { openQuestAdmin } from "./admin_quests.js";
import { checkAchievements, countAchievementEvent } from "./achievements.js";
import { now } from "./clock.js";
import { questSettings } from "./defs.js";
import { countQuestEvent, notifyFinished, questCounter, refreshQuests } from "./progress.js";
import { redeemCode } from "./redeem.js";
import { flushDirty, flushState, forgetState } from "./state.js";
import { ICONS, openAchievements, openQuests, openRedeem, reportRedeem } from "./ui_player.js";

// ---------------------------------------------------------------------------------------------
// Event-counted objectives
// ---------------------------------------------------------------------------------------------

// Spots where somebody placed a block recently. Breaking such a block, or placing again on the
// same spot, does not count - otherwise "place 100" / "break 200" are done by tapping one block
// in and out. Gen blocks regrow where they stand, so breaking one always counts.
const PLACED_MAX = 4096;
const placed = new Map(); // posKey -> true, oldest first

function wasPlaced(key) {
    return placed.has(key);
}

function markPlaced(key) {
    placed.delete(key);
    placed.set(key, true);
    if (placed.size > PLACED_MAX) placed.delete(placed.keys().next().value);
}

export function countEvent(player, type, id, amount = 1) {
    if (!id) return;
    if (questSettings().enabled) countQuestEvent(player, type, id, amount);
    countAchievementEvent(player, type, id, amount);
}

function onBreak(ev) {
    const pos = ev.block.location;
    const key = posKey(ev.dimension, pos);
    // The spot stays marked, so placing on it again does not count either.
    const counts = isGenBlock(ev.dimension, pos) || !wasPlaced(key);
    // A gen block counts as the block it stands for, so a "break coal ore" quest still sees coal ore.
    if (counts) countEvent(ev.player, "break", vanillaBlockOf(ev.brokenBlockPermutation?.type?.id));
}

function onPlace(ev) {
    const key = posKey(ev.dimension, ev.block.location);
    const counts = !wasPlaced(key);
    markPlaced(key);
    if (counts) countEvent(ev.player, "place", ev.block.typeId);
}

// Players are counted through the kills stat (kill_players); this is every other kill.
function onDie(ev) {
    const killer = ev.damageSource?.damagingEntity;
    if (killer?.typeId !== "minecraft:player") return;
    const dead = ev.deadEntity;
    if (!dead || dead.typeId === "minecraft:player") return;
    countEvent(killer, "kill_mobs", dead.typeId);
}

// itemCompleteUse also fires for things like loading a crossbow, so only food and drinks count.
function isConsumable(stack) {
    if (!stack) return false;
    if (/potion|milk_bucket/.test(stack.typeId)) return true;
    try {
        return !!stack.getComponent("minecraft:food");
    } catch {
        return false;
    }
}

function onConsume(ev) {
    if (ev.source?.typeId !== "minecraft:player" || !isConsumable(ev.itemStack)) return;
    countEvent(ev.source, "consume", ev.itemStack.typeId);
}

// ---------------------------------------------------------------------------------------------
// Sweep: resets, stat objectives, achievements
// ---------------------------------------------------------------------------------------------

function sweepPlayer(player, t = now(), cfg = questSettings()) {
    if (cfg.enabled) {
        refreshQuests(player, t, cfg);
        notifyFinished(player);
    }
    checkAchievements(player, cfg);
}

// Exported for tests; runs every five seconds in game.
export function sweepNow() {
    const cfg = questSettings();
    const t = now();
    const players = world.getAllPlayers();
    for (const player of players) {
        try {
            sweepPlayer(player, t, cfg);
        } catch (e) {
            warnThrottled("quests.sweep", e);
        }
    }
    flushDirty(players);
}

function init() {
    world.afterEvents.playerBreakBlock.subscribe(safe("quests.break", onBreak));
    world.afterEvents.playerPlaceBlock.subscribe(safe("quests.place", onPlace));
    world.afterEvents.entityDie.subscribe(safe("quests.kill", onDie));
    world.afterEvents.itemCompleteUse.subscribe(safe("quests.consume", onConsume));
    world.afterEvents.playerSpawn.subscribe(
        safe("quests.join", (ev) => {
            if (ev.initialSpawn) sweepPlayer(ev.player);
        }),
    );
    world.beforeEvents.playerLeave.subscribe((ev) => {
        try {
            flushState(ev.player);
        } catch {
            // the sweep already wrote everything older than five seconds
        }
        forgetState(ev.player.id);
    });
    // A world closing is not a playerLeave for everyone: without this the last few seconds of
    // block-break and kill progress would be lost on every restart.
    system.beforeEvents.shutdown.subscribe(() => {
        try {
            flushDirty(world.getAllPlayers());
        } catch (e) {
            console.warn(`[SkyGen] quest shutdown flush failed: ${e}`);
        }
    });
    every(100, "quests.sweep", sweepNow);
}

// ---------------------------------------------------------------------------------------------
// Commands and menus
// ---------------------------------------------------------------------------------------------

command({ name: "quests", description: "Your daily, weekly and one-time quests" }, (ctx) => flow(ctx.player, (p) => openQuests(p)));

command({ name: "achievements", description: "Your achievements and what comes next" }, (ctx) =>
    flow(ctx.player, (p) => openAchievements(p)),
);

command(
    { name: "redeem", description: "Redeem a code, or open the redeem screen", params: [{ name: "code", type: "string", optional: true }] },
    (ctx, code) => {
        if (!code) return flow(ctx.player, (p) => openRedeem(p));
        return reportRedeem(ctx.player, redeemCode(ctx.player, code));
    },
);

command({ name: "questadmin", description: "Edit quests, achievements and redeem codes", permission: "admin" }, (ctx) =>
    flow(ctx.player, (p) => openQuestAdmin(p)),
);

registerModule({
    id: "quests",
    init,
    // {quests}: daily + weekly quests done, e.g. 3/5 ("none" while quests are off).
    hud(player) {
        return { quests: questCounter(player) };
    },
    adminMenu: { text: "Quests & Rewards", icon: ICONS.quests, open: openQuestAdmin },
    playerMenu: [
        { text: "Quests", icon: ICONS.quests, group: "server", open: openQuests },
        { text: "Achievements", icon: ICONS.achievements, group: "server", open: openAchievements },
        { text: "Redeem Code", icon: ICONS.redeem, group: "server", open: openRedeem },
    ],
});
