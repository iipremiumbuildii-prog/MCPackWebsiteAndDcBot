// perkshop/effects.js - the potion-effect perks (Haste, Speed, Night Vision, Jump Boost, Fire
// Resistance, Water Breathing), the Sell Boost multiplier, and the sweep that runs timed passes out.
//
// Effects are never given "forever": a short effect (no particles) is re-applied every five seconds
// to players who own the perk AND have it switched on. So a perk that is switched off, runs out or is
// taken away by an admin lapses on its own within seconds even if a strip below misses, and a server
// restart can never leave anyone with a free permanent effect.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { info } from "../core/ui.js";
import { addSellMultiplierSource } from "../eco/sell.js";
import { PERKS, perkDef, SELL_BOOST } from "./catalog.js";
import { activeLevel, expirePasses } from "./perks.js";

export const SWEEP_TICKS = 100; // 5 s
export const EFFECT_TICKS = 300; // 15 s - three sweeps of slack before an effect could lapse
// Night vision makes the screen flicker for its last 10 seconds, so it gets more headroom.
export const NIGHT_VISION_TICKS = 600;

const EFFECT_PERKS = PERKS.filter((p) => p.effect);
const applied = new Map(); // player.id -> Map(effectId -> amplifier this pack put on them)

function durationOf(effect) {
    return effect === "night_vision" ? NIGHT_VISION_TICKS : EFFECT_TICKS;
}

// A potion or beacon that is stronger, or as strong and longer, is left alone - re-applying ours
// would cut it short.
function apply(player, effect, amplifier) {
    const dur = durationOf(effect);
    const cur = player.getEffect(effect);
    if (cur && (cur.amplifier > amplifier || (cur.amplifier === amplifier && cur.duration > dur))) return;
    player.addEffect(effect, dur, { amplifier, showParticles: false });
}

// Only take away what this pack put there: the same strength, and no longer than we ever give. A
// potion the player drank themselves (longer) survives the perk being switched off.
function strip(player, effect, amplifier) {
    const cur = player.getEffect(effect);
    if (!cur || cur.amplifier !== amplifier || cur.duration > durationOf(effect)) return;
    player.removeEffect(effect);
}

// Bring one player's perk effects in line with what they own and have switched on. Called by the
// sweep, and straight after a purchase or a switch so the change is felt at once.
export function syncEffects(player) {
    if (!player?.isValid) return;
    const mine = applied.get(player.id) ?? new Map();
    const want = new Map();
    for (const def of EFFECT_PERKS) {
        const level = activeLevel(player, def.id);
        if (level > 0) want.set(def.effect, level - 1);
    }
    for (const [effect, amp] of [...mine]) {
        if (want.get(effect) === amp) continue;
        try {
            strip(player, effect, amp);
        } catch (e) {
            warnThrottled("perkshop.effects.strip", e);
        }
        mine.delete(effect);
    }
    for (const [effect, amp] of want) {
        try {
            apply(player, effect, amp);
            mine.set(effect, amp);
        } catch (e) {
            warnThrottled("perkshop.effects.apply", e);
        }
    }
    if (mine.size) applied.set(player.id, mine);
    else applied.delete(player.id);
}

// Passes run on real time, so they also run out while the player is offline: the first sweep after
// they come back tidies the record and says so.
function expireFor(player) {
    for (const id of expirePasses(player)) {
        info(player, `Your §f${perkDef(id)?.name ?? id}§7 pass has run out. §8(/perks to get another)`);
    }
}

export function perkSweep() {
    for (const player of world.getAllPlayers()) {
        try {
            expireFor(player);
            syncEffects(player);
        } catch (e) {
            warnThrottled("perkshop.sweep", e);
        }
    }
}

export function startEffects() {
    every(SWEEP_TICKS, "perkshop.sweep", perkSweep);
}

// Death clears every effect; put the perk ones back as soon as the player is on their feet rather
// than up to five seconds later.
world.afterEvents.playerSpawn.subscribe(
    safe("perkshop.effects.spawn", (ev) => {
        const player = ev.player;
        system.run(() => {
            if (!player.isValid) return;
            expireFor(player);
            syncEffects(player);
        });
    }),
);

world.afterEvents.playerLeave.subscribe((ev) => applied.delete(ev.playerId));

// Sell Boost: one more factor in eco/sell.js sellMultiplier(), multiplied with rank, booster,
// prestige and events like every other source.
addSellMultiplierSource((player) => SELL_BOOST[activeLevel(player, "sellboost")] ?? 1);
