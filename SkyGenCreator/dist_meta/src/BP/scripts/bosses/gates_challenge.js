// bosses/gates_challenge.js - a player CHALLENGES a boss gate: they pay, are teleported to the boss's set
// arena, and the boss comes out there after a short countdown (the owner: "I dont want it to need a summon
// to spawn the boss, make it cost money and it should teleport them to a set boss arena").
//   - The price (gates_store.js costOf): MONEY, the gate's own price (an admin sets it in Gate Settings;
//     defaults per boss in gates_data.js). Taken exactly once (core/money.js takeMoney) when the challenge
//     starts, and given back if the fight can't start (gates_session.js: teleport refused, boss spot
//     blocked or unloaded, the game refusing the boss, or the world removing it at once). No summon item.
//   - The fight: gates_session.js (teleport, countdown, the boss at the arena's boss spawn, the end, the
//     way back). tracker.js / payout.js pay it like any other boss.
//   - Refused, with a line that says why and nothing taken: on Peaceful; no arena set for that boss (an
//     admin is told where to set it); the arena busy (one fight per arena: a session running there, or one
//     of the boss's forms awake in it); during the gate's cooldown (default 60 s, per gate); short of money.
//   - Join Fight: while a gate's fight is counting down or running and the gate's "Bring nearby players" is
//     on, other players who tap that gate can follow the challenger in for free (opt-in, gates_menu.js).
// Cooldowns are kept in memory: a script reload forgets them.
import { Difficulty, system, world } from "@minecraft/server";
import { addMoney, canAfford, fmtMoney, getMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { bossById } from "./data.js";
import { fightFormOf, gateOfBoss } from "./gates_data.js";
import { arenaMissing, readyArena } from "./gates_arena.js";
import { onGateRemoved } from "./gates_remove.js";
import { arenaBusy, joinSession, sessionOf, startSession } from "./gates_session.js";
import { costOf } from "./gates_store.js";

/** Players this close to the gate hear who challenged it (and how to join). */
const TELL_RADIUS = 24;

const lastChallenge = new Map(); // gate id -> tick of its last challenge

function isPeaceful() {
    try {
        return world.getDifficulty() === Difficulty.Peaceful;
    } catch {
        return false;
    }
}

/** Seconds of the gate's cooldown still to run (0 when it may be challenged). */
export function cooldownLeft(gate) {
    const at = lastChallenge.get(gate.id);
    if (at === undefined) return 0;
    const left = costOf(gate).cooldown * 20 - (system.currentTick - at);
    return left > 0 ? Math.ceil(left / 20) : 0;
}

/** The price of a challenge as one line: "$2,500" or "free". */
export function costText(gate) {
    const p = costOf(gate).price;
    return p > 0 ? fmtMoney(p) : "free";
}

/** Can `player` join the running fight of this gate (Join Fight)? */
export function canJoin(player, gate) {
    const s = sessionOf(gate.boss);
    return !!s && s.gate.id === gate.id && s.phase !== "over" && costOf(gate).bring && !s.players.has(player.id);
}

/**
 * Can `player` challenge the gate now? { code, line }: code "ready" | "peaceful" | "noarena" | "busy" |
 * "cooldown" | "cost"; line = the Challenge button's second line (at most 24 characters).
 */
export function challengeStatus(player, gate) {
    if (isPeaceful()) return { code: "peaceful", line: "§cPeaceful world" };
    if (!readyArena(gate.boss)) return { code: "noarena", line: "§cno arena set yet" };
    if (arenaBusy(gate.boss)) return { code: "busy", line: "§cfight in progress" };
    const left = cooldownLeft(gate);
    if (left > 0) return { code: "cooldown", line: `§ecooldown ${left}s` };
    const price = costOf(gate).price;
    if (price > 0 && !canAfford(player, price)) return { code: "cost", line: `§cyou have ${fmtMoney(getMoney(player))}` };
    return { code: "ready", line: "§aready - teleports you" };
}

function refusal(player, gate, code) {
    const boss = bossById(gate.boss);
    const name = boss?.name ?? "boss";
    if (code === "peaceful") {
        return "§cBosses can't be challenged on Peaceful - the game removes hostile mobs there. Switch the world to Easy or harder (Settings > Game > Difficulty).";
    }
    if (code === "noarena") {
        const hint = isAdmin(player)
            ? ` Set ${arenaMissing(gate.boss).join(" and ")} in Admin > Classes & PvP > Bosses > Boss Gates > ${name} > Arena.`
            : " Ask an admin to set it up.";
        return `§cThe ${name} has no arena yet, so it can't be challenged.${hint}`;
    }
    if (code === "busy") return `§cSomeone is already fighting the ${name} in its arena. Try again when that fight is over.`;
    if (code === "cooldown") return `§cThe gate is still closing. Challenge it again in ${cooldownLeft(gate)}s.`;
    if (code === "cost") return `§cA challenge costs ${costText(gate)} and you have ${fmtMoney(getMoney(player))}.`;
    if (code === "failed") return `§cThe teleport to the ${name}'s arena failed. Nothing was taken; tell an admin if it keeps failing.`;
    return "§cThis gate can't be challenged right now.";
}

/**
 * Challenge a gate. Returns "ok" | "peaceful" | "noarena" | "busy" | "cooldown" | "cost" | "failed" |
 * "none" (not a gate). Every refusal tells the player why; nothing is taken unless it returns "ok".
 */
export function challengeGate(player, gate) {
    const spec = gateOfBoss(gate?.boss);
    const boss = bossById(gate?.boss);
    if (!spec || !boss || !fightFormOf(spec) || !player?.isValid) return "none";
    const st = challengeStatus(player, gate);
    if (st.code !== "ready") {
        player.sendMessage(refusal(player, gate, st.code));
        return st.code;
    }
    const price = costOf(gate).price;
    if (price > 0 && !withMoneyReason("boss gate", () => takeMoney(player, price))) {
        player.sendMessage(refusal(player, gate, "cost"));
        return "cost";
    }
    lastChallenge.set(gate.id, system.currentTick);
    const forget = () => lastChallenge.delete(gate.id);
    const s = startSession(player, { gate, paid: price, onRefund: forget });
    if (typeof s === "string") {
        forget();
        if (price > 0) withMoneyReason("boss gate refund", () => addMoney(player, price, false));
        player.sendMessage(refusal(player, gate, s));
        return s;
    }
    player.sendMessage(
        `§d${spec.name} opens${price > 0 ? ` (§f${fmtMoney(price)}§d paid)` : ""} - you are pulled into the ${boss.name}'s arena! §fEveryone who damages it gets drops for their own class.`,
    );
    const join = costOf(gate).bring ? " §fTap the gate and pick Join Fight to go too." : "";
    try {
        const dim = world.getDimension(gate.dim);
        for (const p of dim.getPlayers({ location: { x: gate.x, y: gate.y, z: gate.z }, maxDistance: TELL_RADIUS })) {
            if (p.id !== player.id) p.sendMessage(`§d${player.name} challenged the ${boss.name} at its gate!${join}`);
        }
    } catch {
        // telling others is decoration
    }
    return "ok";
}

/** Join the running fight of a gate (free; Join Fight on the gate menu). True when teleported in. */
export function joinGateFight(player, gate) {
    if (!canJoin(player, gate)) {
        player.sendMessage("§cThat fight can't be joined now.");
        return false;
    }
    const ok = joinSession(player, gate.boss);
    if (ok) player.sendMessage(`§dYou join the fight against the ${bossById(gate.boss)?.name ?? "boss"}!`);
    return ok;
}

/** Forget a gate's cooldown (tests; a gate removed by the admin). */
export function forgetGate(id) {
    lastChallenge.delete(id);
}

onGateRemoved(forgetGate);
