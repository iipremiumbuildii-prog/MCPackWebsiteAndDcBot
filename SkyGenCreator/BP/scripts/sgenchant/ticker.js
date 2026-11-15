// sgenchant/ticker.js - SG enchants that act while worn / held, looked at by a round robin (PER_PASS
// players every EVERY ticks, never everyone every tick):
//   efficiency       Haste (level / 2, max 255) - instant mining
//   aqua_affinity    in water: Conduit Power + Haste (level - 1, max 9)
//   respiration      in water: Water Breathing; level 10+ also Night Vision
//   depth_strider    in water: Speed (level / 3, max X) (Bedrock has no Dolphin's Grace effect)
//   soul_speed       on soul sand / soul soil: Speed (level / 2, max X)
//   swift_sneak      while sneaking: Speed (level / 2, max X)
//   frost_walker     water around the feet freezes to frosted ice (radius 2 + level, max 8)
//   binding          worn armour with it goes straight back on if taken off (not in creative)
// Effects are added without particles, for a little longer than one round of the robin, and taken
// off again (only if still at the amplifier this file gave) once the enchant is no longer active.
// Changing hotbar slot puts the player at the front of the queue.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { F } from "./data.js";
import { activeLevels, ARMOUR, forgetActive } from "./active.js";
import { readSg } from "./item.js";

const EVERY = 5;
const PER_PASS = 6;
const LONG = new Set(["night_vision"]); // flickers under 10 s left: always given 20 s

const applied = new Map(); // player id -> Map(effect id -> amplifier)
const bound = new Map(); // player id -> Map(armour slot -> signature of the bound item)
const front = new Map(); // player id -> player: visit on the next pass
let cursor = 0;

function inWater(p) {
    return p.isInWater === true || p.isSwimming === true;
}

function onSoul(p) {
    try {
        const b = p.dimension.getBlock({ x: Math.floor(p.location.x), y: Math.floor(p.location.y - 0.2), z: Math.floor(p.location.z) });
        return b?.typeId === "minecraft:soul_sand" || b?.typeId === "minecraft:soul_soil";
    } catch {
        return false;
    }
}

/** { effectId: amplifier } the player's SG levels call for right now (exported for tests). */
export function wantedEffects(player, lv) {
    const out = {};
    const up = (id, amp) => {
        out[id] = Math.max(out[id] ?? -1, amp);
    };
    const water = inWater(player);
    if (lv.efficiency) up("haste", F.haste(lv.efficiency));
    if (lv.aqua_affinity && water) {
        up("conduit_power", 0);
        up("haste", F.aquaHaste(lv.aqua_affinity));
    }
    if (lv.respiration && water) {
        up("water_breathing", 0);
        if (lv.respiration >= 10) up("night_vision", 0);
    }
    if (lv.depth_strider && water) {
        up("speed", F.speed(lv.depth_strider, 3));
    }
    if (lv.soul_speed && onSoul(player)) up("speed", F.speed(lv.soul_speed, 2));
    if (lv.swift_sneak && player.isSneaking) up("speed", F.speed(lv.swift_sneak, 2));
    return out;
}

function cycleTicks() {
    return Math.ceil(Math.max(1, world.getAllPlayers().length) / PER_PASS) * EVERY;
}

function applyEffects(player, want) {
    const had = applied.get(player.id) ?? new Map();
    const dur = Math.max(60, cycleTicks() + 40);
    for (const [id, amp] of Object.entries(want)) {
        try {
            player.addEffect(id, LONG.has(id) ? Math.max(dur, 400) : dur, { amplifier: amp, showParticles: false });
            had.set(id, amp);
        } catch (e) {
            warnThrottled("sgenchant.effect", e);
        }
    }
    for (const [id, amp] of had) {
        if (id in want) continue;
        had.delete(id);
        try {
            const cur = player.getEffect(id);
            if (cur && cur.amplifier === amp) player.removeEffect(id);
        } catch {
            // already gone
        }
    }
    if (had.size) applied.set(player.id, had);
    else applied.delete(player.id);
}

// --- frost walker ---------------------------------------------------------------------------------------

/** Freezes still water around the feet; returns how many blocks froze (exported for tests). */
export function frostWalk(player, level) {
    const dim = player.dimension;
    const y = Math.floor(player.location.y) - 1;
    const cx = Math.floor(player.location.x);
    const cz = Math.floor(player.location.z);
    const h = dim.heightRange;
    if (y < h.min || y + 1 >= h.max) return 0; // in the void or above the build limit: getBlock throws
    const under = dim.getBlock({ x: cx, y, z: cz })?.typeId;
    if (under !== "minecraft:water" && under !== "minecraft:frosted_ice") return 0;
    const r = F.frostRadius(level);
    let n = 0;
    for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
            if (dx * dx + dz * dz > r * r) continue;
            const b = dim.getBlock({ x: cx + dx, y, z: cz + dz });
            if (b?.typeId !== "minecraft:water") continue;
            let depth = 0;
            try {
                depth = Number(b.permutation.getState("liquid_depth") ?? 0);
            } catch {
                depth = 0;
            }
            if (depth !== 0) continue; // flowing water stays water, as in vanilla
            const above = dim.getBlock({ x: cx + dx, y: y + 1, z: cz + dz });
            if (above && !above.isAir) continue;
            b.setType("minecraft:frosted_ice");
            n++;
        }
    }
    return n;
}

// --- binding --------------------------------------------------------------------------------------------

function signature(stack) {
    const d = readSg(stack);
    return d.levels.binding ? `${stack.typeId}|${JSON.stringify(d.levels)}` : undefined;
}

function isCreative(player) {
    try {
        return String(player.getGameMode()).toLowerCase() === "creative";
    } catch {
        return false;
    }
}

/** Puts bound armour that left its slot back on; returns how many pieces (exported for tests). */
export function keepBound(player) {
    const eq = player.getComponent("minecraft:equippable");
    if (!eq) return 0;
    const mem = bound.get(player.id) ?? new Map();
    const creative = isCreative(player);
    let n = 0;
    for (const slot of ARMOUR) {
        const cur = eq.getEquipment(slot);
        const sig = cur ? signature(cur) : undefined;
        if (sig) {
            mem.set(slot, sig);
            continue;
        }
        const want = mem.get(slot);
        mem.delete(slot);
        if (!want || creative) continue;
        const inv = player.getComponent("minecraft:inventory")?.container;
        if (!inv) continue;
        for (let i = 0; i < inv.size; i++) {
            const s = inv.getItem(i);
            if (!s || signature(s) !== want) continue;
            inv.setItem(i, cur); // whatever went on instead swaps into the bound item's old slot
            eq.setEquipment(slot, s);
            mem.set(slot, want);
            n++;
            break;
        }
    }
    if (n) {
        forgetActive(player);
        try {
            player.sendMessage("§c[SG Enchant]§r §7That armour has §cCurse of Binding§7 - it stays on.");
        } catch {
            // left
        }
    }
    if (mem.size) bound.set(player.id, mem);
    else bound.delete(player.id);
    return n;
}

// --- the round robin ---------------------------------------------------------------------------------------

/** Everything this file does for one player (exported for tests). */
export function visit(player) {
    if (!player?.isValid) return;
    const lv = activeLevels(player);
    applyEffects(player, wantedEffects(player, lv));
    if (lv.frost_walker) frostWalk(player, lv.frost_walker);
    if (lv.binding || bound.has(player.id)) keepBound(player);
}

function pass() {
    let done = 0;
    for (const p of front.values()) {
        try {
            visit(p);
        } catch (e) {
            warnThrottled("sgenchant.tick", e);
        }
        done++;
    }
    front.clear();
    const players = world.getAllPlayers();
    for (let i = 0; i < players.length && done < PER_PASS; i++) {
        cursor = (cursor + 1) % players.length;
        try {
            visit(players[cursor]);
        } catch (e) {
            warnThrottled("sgenchant.tick", e);
        }
        done++;
    }
}

let wired = false;

export function wireTicker() {
    if (wired) return;
    wired = true;
    every(EVERY, "sgenchant.tick", pass);
    world.afterEvents.playerHotbarSelectedSlotChange.subscribe((ev) => {
        forgetActive(ev.player);
        front.set(ev.player.id, ev.player);
    });
    world.afterEvents.playerLeave.subscribe((ev) => {
        applied.delete(ev.playerId);
        bound.delete(ev.playerId);
        front.delete(ev.playerId);
    });
}
