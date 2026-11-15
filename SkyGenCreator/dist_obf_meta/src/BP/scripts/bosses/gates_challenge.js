// bosses/gates_challenge.js - a player CHALLENGES a boss gate: the boss comes out of the gate's portal.
//   - The cost (gates_store.js costOf): by default ONE of the boss's summon items from anywhere in the
//     player's inventory (the same item summon.js uses; the Ender Warlord's is the Portal, tnt:portal), or
//     the money the admin set for this gate instead. It is taken only once the boss has spawned, exactly
//     once, and given back if the world removes the boss the moment it appears (as summon.js does).
//   - The boss: its FIGHT form (data.js fight[0]) - never the sealed statue or the portal stone, so the
//     challenge starts the fight at once - on the ground spawnFwd blocks in front of the gate, facing out
//     of it, with the gate's burst particles at its portal and a sound. It is an ordinary boss from there:
//     tracker.js / payout.js pay it like any other (class drops, the 3% floor, nothing for a void death or
//     a fight players did not earn).
//   - Refused, with a line that says why and nothing taken: on Peaceful; while this gate's boss is still
//     awake (followed through its transformations, or any of that boss's forms within AWAKE_RADIUS of
//     the gate); during the gate's cooldown (default 60 s, the admin sets it per gate); without the cost;
//     when the space in front of the gate is blocked or has no ground.
//   - Gates are admin-placed: a challenge ignores build rights, plots and class zones.
// Cooldowns and "this gate's boss" are kept in memory: a script reload forgets them (the scan around the
// gate still sees a boss that is awake there).
import { Difficulty, ItemStack, system, world } from "@minecraft/server";
import { safe } from "../core/events.js";
import { addMoney, canAfford, fmtMoney, getMoney, takeMoney } from "../core/money.js";
import { formOf, bossById } from "./data.js";
import { fightOfEntity } from "./tracker.js";
import { bossSpot, burstSpot, fightFormOf, gateOfBoss, portalCentre } from "./gates_data.js";
import { costOf, groundUnder, posOf } from "./gates_store.js";
import { blockAt, isOpen } from "./spot.js";

/** Any of the gate's boss's forms this close to the gate means its boss is awake. */
export const AWAKE_RADIUS = 32;
/** A boss that transformed is looked for this close to where it last stood. */
const FOLLOW_RADIUS = 8;
/** A boss gone this soon after it appeared was removed by the world: the cost comes back. */
export const VANISH_CHECK_TICKS = 2;
/** Players this close to the gate hear who challenged it. */
const TELL_RADIUS = 48;

const live = new Map(); // gate id -> { entity, id, pos, dim, boss }
const lastChallenge = new Map(); // gate id -> tick of its last challenge

function valid(entity) {
    try {
        return !!entity?.isValid;
    } catch {
        return false;
    }
}

function dimOf(id) {
    try {
        return world.getDimension(id);
    } catch {
        return undefined;
    }
}

function isPeaceful() {
    try {
        return world.getDifficulty() === Difficulty.Peaceful;
    } catch {
        return false;
    }
}

/** A fight or in-between form of `bossId` within `radius` of `pos`, else undefined. */
function bossFormNear(dim, pos, radius, bossId) {
    if (!dim || !pos) return undefined;
    try {
        return dim.getEntities({ location: pos, maxDistance: radius }).find((e) => {
            const f = formOf(e.typeId);
            return f && f.boss.id === bossId && (f.kind === "fight" || f.kind === "between");
        });
    } catch {
        return undefined;
    }
}

/**
 * This gate's boss while it is awake, else undefined: the boss it let out (followed through the Demon
 * King's second form and the Warlord's weapons: the next form stands where the last one fell), or any
 * fight form of that boss near the gate.
 */
export function gateBoss(gate) {
    const dim = dimOf(gate.dim);
    const rec = live.get(gate.id);
    if (rec) {
        if (valid(rec.entity)) {
            try {
                rec.pos = { ...rec.entity.location };
            } catch {
                // keep the last one
            }
            return rec.entity;
        }
        const fight = fightOfEntity(rec.id);
        const spots = [fight && fight.closedAt === undefined ? fight.pos : undefined, rec.pos].filter(Boolean);
        for (const at of spots) {
            const next = bossFormNear(dimOf(rec.dim), at, FOLLOW_RADIUS, rec.boss);
            if (next) {
                Object.assign(rec, { entity: next, id: next.id, pos: { ...next.location } });
                return next;
            }
        }
        live.delete(gate.id);
    }
    return bossFormNear(dim, posOf(gate), AWAKE_RADIUS, gate.boss);
}

/** Refresh where every let-out boss stands (bosses/gates.js, every WATCH_TICKS), so a transformation is found. */
export function refreshLive() {
    for (const rec of live.values()) {
        if (!valid(rec.entity)) continue;
        try {
            rec.pos = { ...rec.entity.location };
        } catch {
            // it went mid-read
        }
    }
}

/** Seconds of the gate's cooldown still to run (0 when it may be challenged). */
export function cooldownLeft(gate) {
    const at = lastChallenge.get(gate.id);
    if (at === undefined) return 0;
    const left = costOf(gate).cooldown * 20 - (system.currentTick - at);
    return left > 0 ? Math.ceil(left / 20) : 0;
}

function inventory(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container;
    } catch {
        return undefined;
    }
}

/** How many of `typeId` the player carries. */
export function itemCount(player, typeId) {
    const inv = inventory(player);
    if (!inv) return 0;
    let n = 0;
    for (let i = 0; i < inv.size; i++) {
        const s = inv.getItem(i);
        if (s?.typeId === typeId) n += s.amount;
    }
    return n;
}

// Take one `typeId` from the player: the hand first, else the first slot holding one.
function takeOne(player, typeId) {
    const inv = inventory(player);
    if (!inv) return false;
    const slots = [player.selectedSlotIndex, ...Array.from({ length: inv.size }, (_, i) => i)];
    for (const i of slots) {
        const s = inv.getItem(i);
        if (s?.typeId !== typeId) continue;
        if (s.amount > 1) {
            s.amount -= 1;
            inv.setItem(i, s);
        } else {
            inv.setItem(i, undefined);
        }
        return true;
    }
    return false;
}

function giveBack(player, typeId) {
    const left = inventory(player)?.addItem(new ItemStack(typeId, 1));
    if (left) player.dimension.spawnItem(left, player.location);
}

/** The cost of a challenge as one line: "1x Summon Demon King" or "$5,000". */
export function costText(gate) {
    const c = costOf(gate);
    return c.mode === "money" ? fmtMoney(c.money) : `1x ${gateOfBoss(gate.boss)?.itemName ?? "summon item"}`;
}

/**
 * Can `player` challenge the gate now? { code, line }: code "ready" | "peaceful" | "awake" | "cooldown" |
 * "cost"; line = the Challenge button's second line (at most 24 characters).
 */
export function challengeStatus(player, gate) {
    if (isPeaceful()) return { code: "peaceful", line: "§cPeaceful world" };
    if (gateBoss(gate)) return { code: "awake", line: "§cboss already awake" };
    const left = cooldownLeft(gate);
    if (left > 0) return { code: "cooldown", line: `§ecooldown ${left}s` };
    const c = costOf(gate);
    const spec = gateOfBoss(gate.boss);
    if (c.mode === "money" ? !canAfford(player, c.money) : itemCount(player, spec?.item) < 1) {
        return { code: "cost", line: c.mode === "money" ? `§cneeds ${fmtMoney(c.money)}` : "§cneeds its summon item" };
    }
    return { code: "ready", line: "§aready" };
}

function refusal(player, gate, code) {
    const boss = bossById(gate.boss);
    const spec = gateOfBoss(gate.boss);
    const c = costOf(gate);
    if (code === "peaceful") {
        return "§cBosses can't be challenged on Peaceful - the game removes hostile mobs there. Switch the world to Easy or harder (Settings > Game > Difficulty).";
    }
    if (code === "awake") {
        let where = "";
        try {
            const l = gateBoss(gate)?.location;
            if (l) where = ` It is at ${Math.floor(l.x)}, ${Math.floor(l.y)}, ${Math.floor(l.z)}.`;
        } catch {
            // no position to show
        }
        return `§cThe ${boss?.name ?? "boss"} of this gate is still awake.${where} Defeat it first.`;
    }
    if (code === "cooldown") return `§cThe gate is still closing. Challenge it again in ${cooldownLeft(gate)}s.`;
    if (code === "cost" && c.mode === "money") {
        return `§cA challenge costs ${fmtMoney(c.money)} and you have ${fmtMoney(getMoney(player))}.`;
    }
    if (code === "cost") return `§cA challenge costs 1 ${spec?.itemName ?? "summon item"}. You have none - craft or find one first.`;
    if (code === "blocked") return "§cThe space in front of this gate is blocked - the boss has nowhere to come out. Ask an admin to clear it.";
    if (code === "ground") return "§cThere is no ground in front of this gate - the boss would fall. Ask an admin to build a floor there.";
    if (code === "far") return "§cYou are too far from this gate.";
    return "§cThis gate can't be challenged right now.";
}

/** "blocked" | "ground" | "unloaded" when the boss can't come out at `spot`, else undefined. */
export function roomProblem(dim, spot, hover) {
    const x = Math.floor(spot.x);
    const y = Math.floor(spot.y);
    const z = Math.floor(spot.z);
    for (let h = 0; h < 2; h++) {
        const b = blockAt(dim, { x, y: y + h, z });
        if (!b) return "unloaded";
        if (!isOpen(b)) return "blocked";
    }
    return groundUnder(dim, spot, hover) ? undefined : "ground";
}

function effects(dim, spec, gate) {
    const origin = posOf(gate);
    const at = burstSpot(spec, origin, gate.rot);
    for (const id of spec.bursts) {
        try {
            dim.spawnParticle(id, at);
        } catch {
            // cosmetic only
        }
    }
    try {
        dim.playSound(spec.sound, portalCentre(spec, origin, gate.rot), { volume: 1 });
    } catch {
        // cosmetic only
    }
}

function refund(player, gate, paid) {
    if (!player.isValid) return;
    if (paid.money > 0) addMoney(player, paid.money, false);
    if (paid.item) giveBack(player, paid.item);
}

// The world removed the boss the moment it appeared (Peaceful, a mob-clearing add-on): nothing happened.
function watchVanish(player, gate, boss, spot, paid) {
    system.runTimeout(
        safe("bosses.gates.vanish", () => {
            if (valid(boss)) return;
            const dim = dimOf(gate.dim);
            if (!dim || !blockAt(dim, { x: Math.floor(spot.x), y: Math.floor(spot.y), z: Math.floor(spot.z) })) return;
            if (bossFormNear(dim, spot, 4, gate.boss)) return;
            if (live.get(gate.id)?.entity === boss) live.delete(gate.id);
            lastChallenge.delete(gate.id);
            refund(player, gate, paid);
            if (player.isValid) {
                const why = isPeaceful() ? "The world is on Peaceful: switch it to Easy or harder." : "Something in this world clears hostile mobs (another add-on or a command).";
                player.sendMessage(`§cThe ${bossById(gate.boss)?.name ?? "boss"} vanished the moment it came out. ${why} Your cost was given back.`);
            }
        }),
        VANISH_CHECK_TICKS,
    );
}

/**
 * Challenge a gate. Returns "ok" | "peaceful" | "awake" | "cooldown" | "cost" | "blocked" | "ground" |
 * "unloaded" | "far" | "failed" | "none" (not a gate). Every refusal tells the player why.
 */
export function challengeGate(player, gate) {
    const spec = gateOfBoss(gate?.boss);
    const boss = bossById(gate?.boss);
    const formId = spec && fightFormOf(spec);
    if (!spec || !boss || !formId || !player?.isValid) return "none";
    const st = challengeStatus(player, gate);
    if (st.code !== "ready") {
        player.sendMessage(refusal(player, gate, st.code));
        return st.code;
    }
    const dim = dimOf(gate.dim);
    if (!dim || player.dimension.id !== gate.dim) {
        player.sendMessage(refusal(player, gate, "far"));
        return "far";
    }
    const spot = bossSpot(spec, posOf(gate), gate.rot);
    const room = roomProblem(dim, spot, !!spec.hover);
    if (room) {
        player.sendMessage(refusal(player, gate, room));
        return room;
    }
    let entity;
    try {
        entity = dim.spawnEntity(/** @type {any} */ (formId), spot, { initialRotation: gate.rot });
    } catch (e) {
        const why = String(e?.message ?? e).split("\n")[0].slice(0, 120);
        player.sendMessage(`§cThe game refused to let the ${boss.name} out (${why}). Nothing was taken; tell an admin if it keeps failing.`);
        console.warn(`[SkyGen] bosses.gates: ${formId}: ${e}`);
        return "failed";
    }
    const c = costOf(gate);
    const paid = { money: 0, item: undefined };
    if (c.mode === "money") {
        if (c.money > 0 && !takeMoney(player, c.money)) {
            entity.remove();
            player.sendMessage(refusal(player, gate, "cost"));
            return "cost";
        }
        paid.money = c.money;
    } else {
        if (!takeOne(player, spec.item)) {
            entity.remove();
            player.sendMessage(refusal(player, gate, "cost"));
            return "cost";
        }
        paid.item = spec.item;
    }
    try {
        entity.setRotation({ x: 0, y: gate.rot });
    } catch {
        // initialRotation already turned it
    }
    lastChallenge.set(gate.id, system.currentTick);
    live.set(gate.id, { entity, id: entity.id, pos: { ...spot }, dim: gate.dim, boss: gate.boss });
    effects(dim, spec, gate);
    watchVanish(player, gate, entity, spot, paid);
    player.sendMessage(
        `§d${spec.name} opens - the ${boss.name} steps out of the portal! §fEveryone who damages it gets drops for their own class.`,
    );
    try {
        for (const p of dim.getPlayers({ location: spot, maxDistance: TELL_RADIUS })) {
            if (p.id !== player.id) p.sendMessage(`§d${player.name} challenged the ${boss.name} at its gate!`);
        }
    } catch {
        // telling others is decoration
    }
    return "ok";
}

/** Forget cooldowns and let-out bosses (tests; a gate removed by the admin). */
export function forgetGate(id) {
    live.delete(id);
    lastChallenge.delete(id);
}
