// pvp/duels.js — 1v1 duels in an admin-built arena, optionally for a money wager.
//
// Lifecycle: challenge -> request (30s) -> accept -> escrow + teleport -> countdown -> fight ->
// death / quit / time limit -> payout, stats, and both fighters put back where they stood.
// A fighter who died or logged off is put back on their next spawn instead (world/warps.js is told
// to leave duellists alone so its respawn-at-spawn rule cannot steal them first).
//
// All duel state is in memory. A server crash mid-duel therefore costs the escrowed wagers and,
// in kit mode, the stashed inventories - see the report; nothing survives a restart on purpose,
// because a half-written duel in a Store would be worse than a clean slate.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { addMoney, canAfford, fmtMoney, takeMoney } from "../core/money.js";
import { addStat, getStat, setBoardValue } from "../core/stats.js";
import { err, flow, info, menu, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { inCombat } from "../world/combat.js";
import { applyKit, getKit } from "../world/kits.js";
import { claimArena, firstFreeArena, getArena, isArenaBusy, isArenaReady, releaseArena } from "./arenas.js";
import { pvp } from "./config.js";
import { dropStash, restoreStash, returnDrops, stashInventory, sweepDrops } from "./inv.js";
import { acExempt } from "../anticheat/movement_exempt.js";

const requests = new Map(); // target player id -> request
const duels = new Map(); // duel id -> duel
const byPlayer = new Map(); // player id -> duel id
const returning = new Map(); // player id -> { home, kit, owed, heal, refund }
const lastChallenge = new Map(); // challenger id -> tick of their last sent request
let nextId = 1;

// A challenge opens a FORM on the target, which takes over their screen. Without a gap between
// them, challenge -> deny -> challenge is a way to stop someone playing at all.
const CHALLENGE_COOLDOWN = 15 * 20;
// How long a duel may sit with a fighter missing before it is written off. The leave event
// normally ends it within a tick; this is the backstop for a disconnect that never fired one,
// which would otherwise leave both players inDuel() forever - unable to teleport, duel or be
// scored again until the server restarts.
const ABSENT_LIMIT = 10 * 20;

// True from the moment a duel is accepted until that player is back where they started - which for
// a fighter who died or logged off is their next spawn, not the end of the fight.
export function inDuel(player) {
    const id = typeof player === "string" ? player : player?.id;
    if (!id) return false;
    return byPlayer.has(id) || returning.has(id);
}

export function duelRecord(player) {
    return { wins: getStat(player, "duelWins"), losses: getStat(player, "duelLosses") };
}

export function incomingRequest(playerId) {
    return requests.get(playerId);
}

function involvedInRequest(id) {
    if (requests.has(id)) return true;
    for (const req of requests.values()) if (req.fromId === id) return true;
    return false;
}

function duelOf(id) {
    const duelId = byPlayer.get(id);
    return duelId === undefined ? undefined : duels.get(duelId);
}

function online(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

// The scoreboard owns the title channel (see SPEC), so every duel notice goes to the action bar.
function bar(player, text) {
    try {
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("pvp.duel.actionbar", e);
    }
}

// ---------------------------------------------------------------------------------------------
// Challenge / accept / deny
// ---------------------------------------------------------------------------------------------

export function challenge(player, target, wagerText) {
    const s = pvp();
    if (!s.duelsEnabled) return err(player, "Duels are turned off.");
    if (!target?.isValid) return err(player, "That player is not online.");
    if (target.id === player.id) return err(player, "You cannot duel yourself.");
    if (inDuel(player)) return err(player, "You are already in a duel.");
    if (inDuel(target)) return err(player, `${target.name} is already in a duel.`);
    if (inCombat(player)) return err(player, "You cannot start a duel while you are in combat.");
    if (inCombat(target)) return err(player, `${target.name} is in combat right now.`);
    if (involvedInRequest(player.id)) return err(player, "You already have a duel request pending.");
    if (involvedInRequest(target.id)) return err(player, `${target.name} already has a duel request pending.`);
    const since = system.currentTick - (lastChallenge.get(player.id) ?? -CHALLENGE_COOLDOWN);
    if (since < CHALLENGE_COOLDOWN) {
        return err(player, `Wait ${Math.ceil((CHALLENGE_COOLDOWN - since) / 20)}s before challenging anyone again.`);
    }

    const wager = wagerText === undefined || wagerText === "" ? 0 : parseAmount(wagerText);
    if (!Number.isFinite(wager) || wager < 0) return err(player, `"${wagerText}" is not a valid wager.`);
    if (wager > s.duelMaxWager) return err(player, `The most you can wager is ${fmtMoney(s.duelMaxWager)}.`);
    if (wager > 0 && !canAfford(player, wager)) return err(player, "You cannot afford that wager.");
    if (wager > 0 && !canAfford(target, wager)) return err(player, `${target.name} cannot afford that wager.`);

    const arena = firstFreeArena();
    if (!arena) return err(player, "There is no free duel arena right now.");

    const req = {
        fromId: player.id,
        fromName: player.name,
        toId: target.id,
        toName: target.name,
        wager,
        arenaName: arena.name,
        expires: system.currentTick + Math.max(5, s.duelRequestSeconds) * 20,
    };
    requests.set(target.id, req);
    lastChallenge.set(player.id, system.currentTick);
    ok(player, `Duel request sent to ${target.name}${wager ? ` for ${fmtMoney(wager)}` : ""}. It expires in ${s.duelRequestSeconds}s.`);
    target.sendMessage(
        `§8[§c⚔§8] §e${player.name}§7 challenged you to a duel${wager ? ` for §a${fmtMoney(wager)}` : ""}§7. §f/duelaccept§7 or §f/dueldeny§7.`,
    );
    flow(target, (t) => openRequestForm(t, req));
    return undefined;
}

// Closing this form is not a "deny" - the request is still there until it expires or they use a
// command, which is what a player who fat-fingered the close button expects.
export function openRequestForm(target, req) {
    return menu(target, {
        title: "Duel Request",
        body:
            `§e${req.fromName}§7 wants to duel you.\n\n` +
            `§7Wager: §f${req.wager ? fmtMoney(req.wager) : "none"}\n` +
            `§7Arena: §f${req.arenaName}\n§7Expires in §f${pvp().duelRequestSeconds}s§7.`,
        buttons: [
            { text: "§aAccept", icon: "textures/ui/confirm", run: (p) => acceptDuel(p) },
            { text: "§cDeny", icon: "textures/ui/cancel", run: (p) => denyDuel(p) },
        ],
    });
}

export function acceptDuel(player) {
    const req = requests.get(player.id);
    if (!req) return err(player, "You have no duel request to accept.");
    requests.delete(player.id);
    if (!pvp().duelsEnabled) return err(player, "Duels are turned off.");
    const challenger = online(req.fromId);
    if (!challenger) return err(player, `${req.fromName} is no longer online.`);
    if (inDuel(challenger)) return err(player, `${req.fromName} is already in a duel.`);
    if (inDuel(player)) return err(player, "You are already in a duel.");

    const booked = getArena(req.arenaName);
    const arena = booked && isArenaReady(booked) && !isArenaBusy(booked.name) ? booked : firstFreeArena();
    if (!arena) return err(player, "There is no free duel arena right now.");
    return beginDuel(challenger, player, req.wager, arena);
}

export function denyDuel(player) {
    const req = requests.get(player.id);
    if (!req) return err(player, "You have no duel request to deny.");
    requests.delete(player.id);
    ok(player, `You denied ${req.fromName}'s duel request.`);
    const from = online(req.fromId);
    if (from) info(from, `${player.name} denied your duel request.`);
    return undefined;
}

// ---------------------------------------------------------------------------------------------
// Running a duel
// ---------------------------------------------------------------------------------------------

function side(player) {
    return {
        id: player.id,
        name: player.name,
        home: { dim: player.dimension.id, pos: { ...player.location }, rot: { ...player.getRotation() } },
    };
}

function beginDuel(a, b, wager, arena) {
    // Escrow first: nothing else has happened yet, so a failure here is free to abort.
    if (wager > 0) {
        if (!takeMoney(a, wager)) {
            err(a, "You can no longer afford that wager.");
            return err(b, `${a.name} can no longer afford that wager.`);
        }
        if (!takeMoney(b, wager)) {
            addMoney(a, wager, false);
            err(b, "You can no longer afford that wager.");
            return err(a, `${b.name} can no longer afford that wager.`);
        }
    }
    const s = pvp();
    const kit = arena.kit ? getKit(arena.kit) : undefined;
    if (arena.kit && !kit) warnThrottled("pvp.duel.kit", new Error(`arena "${arena.name}" names a kit "${arena.kit}" that no longer exists`));

    const duel = {
        id: nextId++,
        arenaName: arena.name,
        kitName: kit ? arena.kit : undefined,
        wager,
        a: side(a),
        b: side(b),
        phase: "countdown",
        countdownEndsAt: system.currentTick + Math.max(1, s.duelCountdownSeconds) * 20,
        deadline: 0,
        shown: undefined,
    };
    duels.set(duel.id, duel);
    byPlayer.set(a.id, duel.id);
    byPlayer.set(b.id, duel.id);
    claimArena(arena.name, duel.id);

    if (kit) {
        stashInventory(a);
        applyKit(a, kit);
        stashInventory(b);
        applyKit(b, kit);
    }
    const dimension = world.getDimension(arena.dim);
    acExempt(a, "move", 40); // put on the arena spawns: not a movement cheat
    acExempt(b, "move", 40);
    a.teleport(arena.a, { dimension, facingLocation: arena.b });
    b.teleport(arena.b, { dimension, facingLocation: arena.a });
    world.sendMessage(`§8[§c⚔§8] §e${a.name}§7 vs §e${b.name}${wager ? `§7 for §a${fmtMoney(wager * 2)}` : ""}§7!`);
    return undefined;
}

function tickDuels() {
    const s = pvp();
    for (const duel of [...duels.values()]) {
        const a = online(duel.a.id);
        const b = online(duel.b.id);
        // The leave handler is what normally ends a duel someone walked out of; a one-tick lookup
        // miss (a player mid-dimension-change, say) must never end one. Only a fighter who has been
        // gone for ABSENT_LIMIT is treated as having quit.
        if (!a || !b) {
            duel.absentSince ??= system.currentTick;
            if (system.currentTick - duel.absentSince < ABSENT_LIMIT) continue;
            if (!a && !b) endDuel(duel, undefined, "quit");
            else endDuel(duel, a ? duel.a.id : duel.b.id, "quit");
            continue;
        }
        duel.absentSince = undefined;
        if (duel.phase === "countdown") {
            const left = Math.ceil((duel.countdownEndsAt - system.currentTick) / 20);
            if (left > 0) {
                if (left !== duel.shown) {
                    duel.shown = left;
                    bar(a, `§e§l${left}`);
                    bar(b, `§e§l${left}`);
                }
                continue;
            }
            duel.phase = "fight";
            duel.shown = undefined;
            duel.deadline = system.currentTick + Math.max(10, s.duelTimeLimitSeconds) * 20;
            bar(a, "§c§lFIGHT!");
            bar(b, "§c§lFIGHT!");
            continue;
        }
        if (system.currentTick >= duel.deadline) {
            endDuel(duel, undefined, "time");
            continue;
        }
        const left = Math.ceil((duel.deadline - system.currentTick) / 20);
        if (left <= 10 && left !== duel.shown) {
            duel.shown = left;
            bar(a, `§7Time left: §c${left}s`);
            bar(b, `§7Time left: §c${left}s`);
        }
    }
}

function expireRequests() {
    for (const [id, req] of [...requests]) {
        if (system.currentTick < req.expires) continue;
        requests.delete(id);
        const from = online(req.fromId);
        const to = online(req.toId);
        if (from) info(from, `Your duel request to ${req.toName} expired. Nothing was charged.`);
        if (to) info(to, `${req.fromName}'s duel request expired.`);
    }
}

// Nothing here reads settings or the world until a duel or request exists, so the interval is
// harmless during early execution (see SPEC hard rule 1).
every(10, "pvp.duels", () => {
    if (duels.size) tickDuels();
    if (requests.size) expireRequests();
});

// ---------------------------------------------------------------------------------------------
// Ending a duel and putting people back
// ---------------------------------------------------------------------------------------------

function endDuel(duel, winnerId, reason) {
    if (!duels.has(duel.id)) return;
    duels.delete(duel.id);
    byPlayer.delete(duel.a.id);
    byPlayer.delete(duel.b.id);
    releaseArena(duel.arenaName);

    if (winnerId === undefined) {
        const why = reason === "quit" ? "both fighters left" : "ran out of time";
        world.sendMessage(`§8[§c⚔§8] §7The duel between §e${duel.a.name}§7 and §e${duel.b.name}§7 ${why}. Draw - wagers refunded.`);
        finishSide(duel, duel.a, { owed: duel.wager, refund: true });
        finishSide(duel, duel.b, { owed: duel.wager, refund: true });
        return;
    }
    const winner = duel.a.id === winnerId ? duel.a : duel.b;
    const loser = duel.a.id === winnerId ? duel.b : duel.a;
    const pot = duel.wager * 2;
    const why = reason === "quit" ? ` §8(${loser.name} left the game)` : reason === "reset" ? ` §8(${loser.name} was reset by an admin)` : "";
    world.sendMessage(`§8[§c⚔§8] §e${winner.name}§7 beat §e${loser.name}§7 in a duel${pot ? ` and won §a${fmtMoney(pot)}` : ""}§7.${why}`);
    finishSide(duel, winner, { owed: pot, heal: true, win: true });
    finishSide(duel, loser, { dead: reason === "death", loss: true });
}

function finishSide(duel, sideInfo, opts) {
    const player = online(sideInfo.id);
    if (player) {
        if (opts.win) setBoardValue(player, "duelWins", addStat(player, "duelWins", 1));
        else if (opts.loss) addStat(player, "duelLosses", 1);
    }
    const pending = {
        home: sideInfo.home,
        kit: !!duel.kitName,
        owed: opts.owed ?? 0,
        heal: !!opts.heal,
        refund: !!opts.refund,
    };
    // A dead fighter is on the respawn screen and an absent one is gone: both are settled on their
    // next spawn instead, so their gear and winnings follow them back.
    if (!player || opts.dead) returning.set(sideInfo.id, pending);
    else applyReturn(player, pending);
}

function applyReturn(player, pending) {
    returning.delete(player.id);
    if (pending.kit) restoreStash(player);
    returnDrops(player);
    if (pending.owed > 0) addMoney(player, pending.owed, !pending.refund);
    if (pending.heal) player.getComponent("minecraft:health")?.resetToMaxValue();
    try {
        acExempt(player, "move", 40); // put back where they stood before the duel: not a movement cheat
        player.teleport(pending.home.pos, { dimension: world.getDimension(pending.home.dim), rotation: pending.home.rot });
    } catch (e) {
        warnThrottled("pvp.duel.return", e); // they keep their items either way; log rather than hide it
    }
}

function settleDrops(playerId) {
    if (returning.has(playerId)) return; // applyReturn hands them over when the player is back
    const player = online(playerId);
    if (player) returnDrops(player);
}

world.afterEvents.entityDie.subscribe(
    safe("pvp.duel.die", (ev) => {
        const victim = ev.deadEntity;
        if (victim?.typeId !== "minecraft:player") return;
        const duel = duelOf(victim.id);
        if (!duel) return;
        const winner = duel.a.id === victim.id ? duel.b : duel.a;
        // With keepInventory off the loser's gear is on the arena floor right now. Own-gear duels
        // keep it for them; kit duels throw it away (it is pack-issued kit gear - their real items
        // are already stashed) but still clear the entities so the arena does not silt up.
        sweepDrops(victim.dimension, victim.location, victim.id, !!duel.kitName, () => settleDrops(victim.id));
        endDuel(duel, winner.id, "death");
    }),
);

// playerLeave's before event is read-only, so every world change waits a tick.
world.beforeEvents.playerLeave.subscribe(
    safe("pvp.duel.leave", (ev) => {
        const id = ev.player.id;
        lastChallenge.delete(id);
        if (!byPlayer.has(id) && !involvedInRequest(id)) return;
        system.run(() => onLeave(id));
    }),
);

function onLeave(id, reason = "quit") {
    for (const [targetId, req] of [...requests]) {
        if (req.fromId === id || req.toId === id) requests.delete(targetId);
    }
    const duel = duelOf(id);
    if (!duel) return;
    const winner = duel.a.id === id ? duel.b : duel.a;
    endDuel(duel, winner.id, reason);
}

/**
 * /reset (pvp/reset.js), online or not. Requests to and from the player go. A duel they are in ends
 * the way leaving the game ends it: the other fighter wins the pot (both wagers) and is put back with
 * their own stash. The reset player gets nothing back - their stash and floor drops are dropped
 * BEFORE the duel ends (so their return finds nothing to hand over), and whatever still waits for
 * their next spawn (stash, winnings or a refund) is dropped too.
 */
export function removeFromDuels(playerId) {
    lastChallenge.delete(playerId);
    dropStash(playerId);
    onLeave(playerId, "reset");
    returning.delete(playerId);
    dropStash(playerId);
}

// Both spawn kinds matter: initialSpawn === false is the fighter who died, true is one who left
// mid-duel and has just come back. The work is deferred one tick so world/warps.js's own
// playerSpawn handler cannot teleport them to world spawn afterwards.
world.afterEvents.playerSpawn.subscribe(
    safe("pvp.duel.respawn", (ev) => {
        const player = ev.player;
        if (!returning.has(player.id)) return;
        system.run(() => {
            const pending = returning.get(player.id);
            if (!pending || !player.isValid) return;
            applyReturn(player, pending);
        });
    }),
);
