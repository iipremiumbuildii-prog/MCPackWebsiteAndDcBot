// bosses/gates_session.js - one ARENA FIGHT started from a boss gate (gates_challenge.js starts it, after the
// price was taken). One fight per arena (per boss) at a time:
//   1. the challenger is teleported to the boss's arena spawn (gates_arena.js) - a pack teleport, so the
//      anti-cheat is told first (anticheat/core.js exempt "move") - and players who Join Fight follow;
//   2. a COUNTDOWN_S title countdown, then the boss's first fight form appears at the arena's boss spawn,
//      facing the arena spawn, with the gate's burst particles. If it can't (the spot is blocked or not
//      loaded, the game refuses the entity, or the world removes it at once) the price is refunded, the
//      cooldown cleared and everyone is sent back;
//   3. the fight: tracker.js / payout.js pay it like any boss. It ends when the boss is defeated (its
//      fight is paid, or none of its forms is left in the arena for GONE_S) or when no challenger has been
//      in the arena (alive, within its radius) for ABANDON_S - then the boss is removed, no refund;
//   4. after the end, players still in the arena get a Leave Arena button and are sent back after
//      RETURN_S anyway: to the arena's return point, else in front of the gate they used.
// Dying in the arena respawns normally (that player has simply left the arena).
// Kept in memory: a script reload ends every session (the boss stays where it is).
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { addMoney, withMoneyReason } from "../core/money.js";
import { flow, formBusy, menu } from "../core/ui.js";
import { exempt } from "../anticheat/core.js";
import { bossById, formOf } from "./data.js";
import { fightOfEntity } from "./tracker.js";
import { bossSpot, fightFormOf, gateOfBoss, yawOf } from "./gates_data.js";
import { readyArena } from "./gates_arena.js";
import { blockAt, isOpen } from "./spot.js";

export const COUNTDOWN_S = 3;
export const ABANDON_S = 30;
export const GONE_S = 5;
export const RETURN_S = 10;
export const VANISH_CHECK_TICKS = 2;
const TP_EXEMPT_TICKS = 60;
const FOLLOW_RADIUS = 8;

const sessions = new Map(); // bossId -> session

function valid(e) {
    try {
        return !!e?.isValid;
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

function playerById(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

/** A fight or in-between form of `bossId` within `radius` of `pos`, else undefined. */
export function bossFormNear(dim, pos, radius, bossId) {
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

/** The running session of a boss's arena, or undefined. */
export function sessionOf(bossId) {
    return sessions.get(bossId);
}

/** Is a boss's arena busy: a session running, or one of its forms awake in the arena? */
export function arenaBusy(bossId) {
    if (sessions.has(bossId)) return true;
    const a = readyArena(bossId);
    return !!a && !!bossFormNear(dimOf(a.dim), a.boss, a.radius, bossId);
}

/** Is `player` in the arena of session `s` (alive, its dimension, within its radius)? */
export function inArena(s, player) {
    if (!player?.isValid) return false;
    try {
        if (player.dimension.id !== s.arena.dim) return false;
        const hp = player.getComponent("minecraft:health");
        if (hp && hp.currentValue <= 0) return false;
        const l = player.location;
        return Math.hypot(l.x - s.arena.boss.x, l.z - s.arena.boss.z) <= s.arena.radius && Math.abs(l.y - s.arena.boss.y) <= s.arena.radius;
    } catch {
        return false;
    }
}

function tp(player, at, dimId) {
    exempt(player, "move", TP_EXEMPT_TICKS);
    player.teleport({ x: at.x, y: at.y, z: at.z }, { dimension: dimOf(dimId), rotation: { x: 0, y: at.ry ?? 0 } });
}

/** Where players go when the fight is over: the arena's return point, else in front of the gate. */
export function returnPoint(s) {
    if (s.arena.ret) return { at: s.arena.ret, dim: s.arena.ret.dim };
    const spec = gateOfBoss(s.gate.boss);
    const front = bossSpot(spec, s.gate, s.gate.rot);
    return { at: { ...front, ry: s.gate.rot + 180 }, dim: s.gate.dim };
}

/** Send one player back out of the arena (Leave Arena, or the end of the fight). */
export function leaveArena(player, s = [...sessions.values()].find((x) => x.players.has(player.id))) {
    if (!s || !inArena(s, player)) return false;
    const r = returnPoint(s);
    try {
        tp(player, r.at, r.dim);
    } catch (e) {
        warnThrottled("bosses.arena.return", e);
        return false;
    }
    s.players.delete(player.id);
    return true;
}

function tell(s, text) {
    for (const id of s.players) playerById(id)?.sendMessage(text);
}

function refund(s, why) {
    if (s.paid > 0) {
        const payer = playerById(s.payerId);
        if (payer) withMoneyReason("boss gate refund", () => addMoney(payer, s.paid, false));
        s.paid = 0;
    }
    s.onRefund?.();
    tell(s, `§c${why} The price was given back.`);
}

function sendEveryoneBack(s) {
    for (const id of [...s.players]) {
        const p = playerById(id);
        if (p) leaveArena(p, s);
    }
}

function fail(s, why) {
    refund(s, why);
    sendEveryoneBack(s);
    sessions.delete(s.boss);
}

/**
 * Start an arena fight: teleport `player` to the arena and count down to the boss. `opts`: { gate (its
 * record), paid (money taken), onRefund }. Returns the session, or a string refusal: "busy" | "noarena" |
 * "failed" (the teleport threw: nothing happened).
 */
export function startSession(player, opts) {
    const bossId = opts.gate.boss;
    const arena = readyArena(bossId);
    if (!arena) return "noarena";
    if (arenaBusy(bossId)) return "busy";
    const s = {
        boss: bossId,
        gate: { ...opts.gate },
        arena,
        payerId: player.id,
        paid: opts.paid ?? 0,
        onRefund: opts.onRefund,
        players: new Set([player.id]),
        phase: "countdown",
        startedAt: system.currentTick,
        awayTicks: 0,
        goneTicks: 0,
    };
    try {
        tp(player, arena.spawn, arena.dim);
    } catch (e) {
        warnThrottled("bosses.arena.tp", e);
        return "failed";
    }
    sessions.set(bossId, s);
    countdown(s, COUNTDOWN_S);
    return s;
}

/** A player joins a running session (Join Fight on the gate). True when they were teleported in. */
export function joinSession(player, bossId) {
    const s = sessions.get(bossId);
    if (!s || s.phase === "over" || s.players.has(player.id)) return false;
    try {
        tp(player, s.arena.spawn, s.arena.dim);
    } catch (e) {
        warnThrottled("bosses.arena.join", e);
        return false;
    }
    s.players.add(player.id);
    return true;
}

function title(s, text, sub) {
    for (const id of s.players) {
        try {
            playerById(id)?.onScreenDisplay.setTitle(text, { subtitle: sub, fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 5 });
        } catch {
            // a title is decoration
        }
    }
}

function countdown(s, n) {
    if (sessions.get(s.boss) !== s) return;
    const name = bossById(s.boss)?.name ?? "the boss";
    if (n > 0) {
        title(s, `§e${n}`, `§7${name}`);
        system.runTimeout(safe("bosses.arena.count", () => countdown(s, n - 1)), 20);
        return;
    }
    title(s, "§cFIGHT!", `§7${name}`);
    spawnBoss(s);
}

function effects(dim, spec, at) {
    for (const id of spec.bursts) {
        try {
            dim.spawnParticle(id, { x: at.x, y: at.y + 1.5, z: at.z });
        } catch {
            // cosmetic only
        }
    }
    try {
        dim.playSound(spec.sound, at, { volume: 1 });
    } catch {
        // cosmetic only
    }
}

function spawnBoss(s) {
    const spec = gateOfBoss(s.boss);
    const formId = fightFormOf(spec);
    const dim = dimOf(s.arena.dim);
    const at = s.arena.boss;
    const name = bossById(s.boss)?.name ?? "boss";
    for (let h = 0; h < 2; h++) {
        const b = dim && blockAt(dim, { x: Math.floor(at.x), y: Math.floor(at.y) + h, z: Math.floor(at.z) });
        if (!b) return fail(s, `The arena's boss spawn is not loaded, so the ${name} could not come out.`);
        if (!isOpen(b)) return fail(s, `The arena's boss spawn is blocked, so the ${name} could not come out. Tell an admin.`);
    }
    const yaw = yawOf({ x: s.arena.spawn.x - at.x, z: s.arena.spawn.z - at.z });
    let entity;
    try {
        entity = dim.spawnEntity(/** @type {any} */ (formId), { x: at.x, y: at.y, z: at.z }, { initialRotation: yaw });
    } catch (e) {
        console.warn(`[SkyGen] bosses.arena: ${formId}: ${e}`);
        return fail(s, `The game refused to spawn the ${name}.`);
    }
    try {
        entity.setRotation({ x: 0, y: yaw });
    } catch {
        // initialRotation already turned it
    }
    Object.assign(s, { phase: "fight", entity, entityId: entity.id, pos: { ...at }, fightAt: system.currentTick });
    effects(dim, spec, at);
    system.runTimeout(
        safe("bosses.arena.vanish", () => {
            if (sessions.get(s.boss) !== s || valid(entity) || bossFormNear(dim, at, 4, s.boss)) return;
            const why = "The world removed the boss the moment it came out (Peaceful, or something that clears hostile mobs).";
            fail(s, why);
        }),
        VANISH_CHECK_TICKS,
    );
}

/** The session's boss while it is awake (followed through its transformations), else undefined. */
function awakeBoss(s) {
    const dim = dimOf(s.arena.dim);
    if (valid(s.entity)) {
        try {
            s.pos = { ...s.entity.location };
        } catch {
            // keep the last one
        }
        return s.entity;
    }
    const fight = fightOfEntity(s.entityId);
    for (const at of [fight && fight.closedAt === undefined ? fight.pos : undefined, s.pos].filter(Boolean)) {
        const next = bossFormNear(dim, at, FOLLOW_RADIUS, s.boss);
        if (next) {
            Object.assign(s, { entity: next, entityId: next.id, pos: { ...next.location } });
            return next;
        }
    }
    return bossFormNear(dim, s.arena.boss, s.arena.radius, s.boss);
}

function removeBossForms(s) {
    try {
        for (const e of dimOf(s.arena.dim).getEntities({ location: s.arena.boss, maxDistance: s.arena.radius + FOLLOW_RADIUS })) {
            const f = formOf(e.typeId);
            if (f && f.boss.id === s.boss) e.remove();
        }
    } catch (e) {
        warnThrottled("bosses.arena.clear", e);
    }
}

function offerLeave(s, player) {
    if (formBusy(player)) return;
    flow(player, () =>
        menu(player, {
            title: "Fight Over",
            body: `§7You are sent back in §f${RETURN_S}s§7 anyway.`,
            buttons: [{ text: "Leave Arena\n§7go back now", icon: "textures/ui/arrow_left", run: () => leaveArena(player, s) }],
            closeText: "Stay a moment",
        }),
    );
}

function finish(s, line) {
    s.phase = "over";
    s.overAt = system.currentTick;
    tell(s, line);
    for (const id of s.players) {
        const p = playerById(id);
        if (p && inArena(s, p)) offerLeave(s, p);
    }
}

/** One pass over every session (every 20 ticks; tests call it). */
export function tickSessions() {
    const now = system.currentTick;
    for (const s of [...sessions.values()]) {
        if (s.phase === "countdown") continue;
        if (s.phase === "over") {
            const left = [...s.players].map(playerById).filter((p) => p && inArena(s, p));
            if (!left.length || now - s.overAt >= RETURN_S * 20) {
                sendEveryoneBack(s);
                sessions.delete(s.boss);
            }
            continue;
        }
        const name = bossById(s.boss)?.name ?? "boss";
        const fight = fightOfEntity(s.entityId);
        const boss = awakeBoss(s);
        s.goneTicks = boss ? 0 : s.goneTicks + 20;
        if ((fight && fight.closedAt !== undefined && !boss) || s.goneTicks >= GONE_S * 20) {
            finish(s, `§aThe ${name} is defeated! §7Leave the arena now, or you are sent back in ${RETURN_S}s.`);
            continue;
        }
        const here = [...s.players].map(playerById).filter((p) => p && inArena(s, p));
        s.awayTicks = here.length ? 0 : s.awayTicks + 20;
        if (s.awayTicks >= ABANDON_S * 20) {
            removeBossForms(s);
            finish(s, `§cNobody was left fighting the ${name}, so it went back through its gate.`);
        }
    }
}

/** End every session at once (tests; nothing refunded). */
export function clearSessions() {
    sessions.clear();
}

let started = false;
export function initSessions() {
    if (started) return;
    started = true;
    every(20, "bosses.arena.tick", tickSessions);
}

