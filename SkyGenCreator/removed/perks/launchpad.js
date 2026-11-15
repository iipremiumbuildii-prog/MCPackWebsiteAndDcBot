// perks/launchpad.js — admin marks a block (the pressure plate / block they are looking at) as a
// launchpad with a power and a direction; a player standing on it is launched. Fall damage is
// negated for a few seconds with slow_falling - the API has no "ignore next fall" call, so a timed
// effect is the closest stand-in (documented on the admin screen too).
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every } from "../core/events.js";
import { Store } from "../core/db.js";
import { menu } from "../core/ui.js";
import { floorVec, lookDirection, posKey, vecStr } from "../core/util.js";

const LOOK_RANGE = 12;
const RELAUNCH_COOLDOWN_TICKS = 10; // guards against a double-trigger before physics moves them off the block
const SAFETY_SECONDS = 4; // how long slow_falling covers the landing

const store = new Store("launchpads", () => ({}));
const lastLaunch = new Map(); // player.id -> tick

function data() {
    return store.data;
}

export function listLaunchpads() {
    return Object.values(data());
}

export function setLaunchpad(dimId, pos, power, direction, createdBy) {
    const key = posKey(dimId, pos);
    data()[key] = { dim: dimId, pos: { ...pos }, power, direction: { ...direction }, createdBy };
    store.save();
    return data()[key];
}

export function deleteLaunchpad(dimId, pos) {
    const key = posKey(dimId, pos);
    if (!data()[key]) return false;
    delete data()[key];
    store.save();
    return true;
}

// A launchpad's stored position is whatever block the admin looked at: a pressure plate occupies
// the same cell as the feet standing on it, but a normal full block is the one BELOW the feet (the
// player's feet sit at its top surface, one Y higher). Checking both cells covers either case
// without trying to model the engine's exact per-block collision height.
function padUnderPlayer(player) {
    const floored = floorVec(player.location);
    const here = data()[posKey(player.dimension.id, floored)];
    if (here) return here;
    return data()[posKey(player.dimension.id, { ...floored, y: floored.y - 1 })];
}

function launch(player, pad) {
    if (pad.direction.y > 0 && pad.direction.x === 0 && pad.direction.z === 0) {
        player.applyImpulse({ x: 0, y: pad.power, z: 0 });
    } else {
        player.applyKnockback({ x: pad.direction.x * pad.power, z: pad.direction.z * pad.power }, pad.power * 0.4);
    }
    player.addEffect("slow_falling", SAFETY_SECONDS * 20, { amplifier: 0, showParticles: false });
}

every(2, "perks.launchpad", () => {
    if (!Object.keys(data()).length) return;
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        if (!player.isOnGround) continue;
        const last = lastLaunch.get(player.id);
        if (last !== undefined && now - last < RELAUNCH_COOLDOWN_TICKS) continue;
        const pad = padUnderPlayer(player);
        if (!pad) continue;
        lastLaunch.set(player.id, now);
        launch(player, pad);
    }
});

world.afterEvents.playerLeave.subscribe((ev) => lastLaunch.delete(ev.playerId));

// ---------------------------------------------------------------------------------------------
// Admin command + menu
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "launchpad",
        description: "Make the block you are looking at a launchpad, or manage existing ones",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: ["create", "delete", "list"] },
            { name: "power", type: "float", optional: true },
            { name: "mode", type: "enum", values: ["up", "forward"], optional: true },
        ],
    },
    (ctx, action, power = 1.6, mode = "up") => runLaunchpadCommand(ctx, action, power, mode),
);

function runLaunchpadCommand(ctx, action, power, mode) {
    const { player, reply, fail } = ctx;
    if (action === "list") {
        const list = listLaunchpads();
        return reply(
            list.length
                ? list.map((p) => `§f${vecStr(p.pos)} §7in ${p.dim} §8- §fpower ${p.power}, ${p.direction.y > 0 && !p.direction.x && !p.direction.z ? "up" : "forward"}`).join("\n")
                : "No launchpads yet.",
        );
    }
    const hit = player.getBlockFromViewDirection({ maxDistance: LOOK_RANGE });
    if (!hit) return fail(`Look at a block within ${LOOK_RANGE} blocks.`);
    const pos = hit.block.location;
    if (action === "delete") {
        return deleteLaunchpad(player.dimension.id, pos) ? reply(`Launchpad at ${vecStr(pos)} deleted.`) : fail("That block is not a launchpad.");
    }
    // create
    if (!Number.isFinite(power) || power <= 0 || power > 10) return fail("Power must be between 0 and 10.");
    const direction = mode === "forward" ? lookDirection(player) : { x: 0, y: 1, z: 0 };
    setLaunchpad(player.dimension.id, pos, power, direction, player.name);
    return reply(`Launchpad created at ${vecStr(pos)} (power ${power}, ${mode}).`);
}

export function openLaunchpadAdmin(player, back) {
    const list = listLaunchpads();
    return menu(player, {
        title: "Launchpads",
        body:
            "§7Look at a block and run §f/launchpad create <power> [up|forward]§7 (up to 10 power).\n" +
            "§7Fall damage is waived for a few seconds after launch (slow_falling) - the API has no direct way to skip only the next fall.\n\n" +
            (list.length ? list.map((p) => `§f${vecStr(p.pos)} §7(${p.dim.replace("minecraft:", "")}) §8- §fpower ${p.power}`).join("\n") : "§7No launchpads yet."),
        buttons: [],
        back,
    });
}

export const launchpadAdminMenu = { text: "Launchpads", icon: "textures/blocks/piston_side", open: openLaunchpadAdmin };
