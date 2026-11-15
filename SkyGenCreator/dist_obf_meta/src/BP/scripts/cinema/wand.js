// cinema/wand.js — the Camera Wand (sg:camera_wand). A cutscene path is recorded by flying it,
// never by typing coordinates:
//
//   use                  add a point at your EYES, looking where you look, to the cutscene you
//                        are editing (the first use ever starts "Cutscene N")
//   sneak + use          the Cutscene editor
//   holding it           the path is drawn in particles: points, where each one looks, and
//                        dotted lines between them
//
// "Use" counts whether you are aiming at the sky or at a block within reach - the point is your
// head and your view, not the block - and nothing is cancelled, so a door you click still opens.
// A use aimed at a block can arrive as both itemUse and playerInteractWithBlock for one tap (in
// either order), hence the short cooldown. Anyone who is not an admin gets no reaction at all.
import { system, world } from "@minecraft/server";
import { every, onInteractBefore, onItemUseBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { flow } from "../core/ui.js";
import { currentScene, distance, lookVector, takeArmed } from "./data.js";
import { openCinemaFor } from "./editor.js";
import { isWatching } from "./play.js";
import { recordHere, setFocusHere } from "./record.js";

export const CAMERA_WAND_ID = "sg:camera_wand";
const USE_COOLDOWN = 8; // ticks; also absorbs the itemUse + interact pair of one tap
const PARTICLE_BUDGET = 120; // per admin per pass (every 10 ticks)
// All four checked against the 1.26.51 vanilla particle list (tools/cine_check_particles.mjs).
const P_POINT = "minecraft:villager_happy";
const P_LOOK = "minecraft:basic_flame_particle";
const P_PATH = "minecraft:endrod";
const P_FOCUS = "minecraft:heart_particle";

const lastUse = new Map(); // player.id -> tick

function handleUse(player, sneaking) {
    if (!player.isValid || isWatching(player)) return;
    if (sneaking) {
        flow(player, (p) => openCinemaFor(p));
        return;
    }
    const armed = takeArmed(player); // "aim with the wand" from the Look mode screen
    if (armed) {
        setFocusHere(player, armed);
        return;
    }
    recordHere(player);
}

// Read-only context (before events): decide, then do the work next tick.
function use(player) {
    const now = system.currentTick;
    if (now - (lastUse.get(player.id) ?? -100) < USE_COOLDOWN) return;
    lastUse.set(player.id, now);
    const sneaking = player.isSneaking;
    system.run(() => handleUse(player, sneaking));
}

function holdingWand(player) {
    try {
        const container = player.getComponent("minecraft:inventory")?.container;
        return container?.getItem(player.selectedSlotIndex)?.typeId === CAMERA_WAND_ID;
    } catch {
        return false;
    }
}

const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });

function unitTowards(from, to) {
    const d = distance(from, to) || 1;
    return { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d };
}

// The particle plan for one scene, most important first, capped at the budget:
// [particleId, location][]
export function pathParticles(scene) {
    const pts = scene.points;
    const focus = scene.options.look === "focus" ? scene.options.focus : undefined;
    const out = pts.map((p) => [P_POINT, p.pos]);
    if (focus) out.push([P_FOCUS, focus]);
    for (const p of pts) {
        const dir = focus ? unitTowards(p.pos, focus) : lookVector(p.rot);
        for (const k of [0.6, 1.2, 1.8]) out.push([P_LOOK, add(p.pos, dir, k)]);
    }
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += distance(pts[i - 1].pos, pts[i].pos);
    const left = PARTICLE_BUDGET - out.length;
    if (left > 0 && length > 0) {
        const spacing = Math.max(1, length / left); // at least a block apart: a dotted line
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1].pos;
            const seg = distance(a, pts[i].pos);
            const dir = unitTowards(a, pts[i].pos);
            for (let d = spacing; d < seg; d += spacing) out.push([P_PATH, add(a, dir, d)]);
        }
    }
    return out.slice(0, PARTICLE_BUDGET);
}

function drawPath(player, scene) {
    try {
        for (const [id, loc] of pathParticles(scene)) player.spawnParticle(id, loc);
    } catch (e) {
        warnThrottled("cinema.wand.particles", e); // decoration only
    }
}

export function initCameraWand() {
    onItemUseBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== CAMERA_WAND_ID) return false;
            const player = ev.source;
            if (!isAdmin(player)) return false; // not blocked, not answered
            use(player);
            return true;
        },
        "cinema.wand.itemUse",
    );

    onInteractBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== CAMERA_WAND_ID || !ev.isFirstEvent) return false;
            if (!isAdmin(ev.player)) return false;
            use(ev.player);
            return false; // observe only: the rest of the chain (and the click itself) carries on as normal
        },
        "cinema.wand.interact",
    );

    // Draw the path while the wand is in hand; put it away and the next pass draws nothing.
    every(10, "cinema.wand.path", () => {
        for (const player of world.getAllPlayers()) {
            if (!holdingWand(player) || !isAdmin(player) || isWatching(player)) continue;
            const scene = currentScene(player);
            if (scene && scene.dim === player.dimension.id && scene.points.length) drawPath(player, scene);
        }
    });

    world.afterEvents.playerLeave.subscribe((ev) => lastUse.delete(ev.playerId));
}
