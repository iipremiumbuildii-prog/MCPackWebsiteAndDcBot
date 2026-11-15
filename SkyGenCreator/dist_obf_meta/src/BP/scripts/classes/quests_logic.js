// classes/quests_logic.js - the class questline and daily bounties: where a player stands, counting
// progress, paying rewards, granting the unlock ladder and the celebrations.
//
// QUESTS' bag lives in CORE's record as getClassState(player).progress (one bag per class, so each
// class keeps its own progress). CORE hands out the live object: it is read fresh on every event,
// changed in place, and written through saveProgress() - at once when something is paid, otherwise
// in batches (the sweep, a leave, shutdown), the same way quests/state.js batches its writes.
//   {
//     i: "<quest id>",  a: act index, q: quest index   // the current quest (a = acts.length: all done)
//     p: progress on it (seconds for playtime, dollars for earn, else a count)
//     k: "<day key>",   b: [{ i: bounty id, p: progress, c?: 1 done }]   // today's bounties
//     n: bounties completed, all time
//   }
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { addMoney, withMoneyReason } from "../core/money.js";
import { sound } from "../core/ui.js";
import { duration, roundMoney, withNamespace } from "../core/util.js";
import { pauseBoard, resumeBoard } from "../hud/hud.js";
import { nextReset, now, periodKey } from "../quests/clock.js";
import { questSettings } from "../quests/defs.js";
import { classById } from "./data.js";
import { addClassXp, getClassId, getClassState, saveProgress, unlock } from "./state.js";
import {
    OBJECTIVE_TYPES,
    actLabel,
    flavourLine,
    goalText,
    needOf,
    perkOf,
    perkText,
    rewardText,
    unlocksFor,
} from "./quests_text.js";

export const BOUNTY_SLOTS = 3;
const CELEBRATE_TICKS = 90;

// ---------------------------------------------------------------------------------------------
// The bag and where the player stands
// ---------------------------------------------------------------------------------------------

const dirty = new Map(); // player.id -> class id the unsaved changes belong to

const nat = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const actsOf = (def) => (Array.isArray(def?.acts) ? def.acts : []);
const questsOf = (act) => (Array.isArray(act?.quests) ? act.quests.filter((q) => q && typeof q === "object") : []);

/** { player, id, def, bag } for a player in a class, else undefined. */
export function context(player) {
    const id = getClassId(player);
    const def = id ? classById(id) : undefined;
    const st = def ? getClassState(player) : undefined;
    if (!st || !st.progress || typeof st.progress !== "object") return undefined;
    return { player, id, def, bag: st.progress };
}

function markDirty(c) {
    dirty.set(c.player.id, c.id);
}

/** Write now: done before anything is paid, so a crash can never pay the same thing twice. */
function save(c) {
    dirty.delete(c.player.id);
    try {
        saveProgress(c.player, c.bag);
    } catch (e) {
        warnThrottled("classes.quests.save", e);
    }
}

/** Write a player's batched progress. Changes made under a class the player has since left are
 * dropped here: saving them now would land in the NEW class's slot (they are still in CORE's record). */
export function flushPlayer(player) {
    const cls = dirty.get(player.id);
    if (cls === undefined) return;
    dirty.delete(player.id);
    if (getClassId(player) !== cls) return;
    const c = context(player);
    if (c) save(c);
}

export function flushDirty(players) {
    if (!dirty.size) return;
    for (const p of players) if (dirty.has(p.id)) flushPlayer(p);
}

export function forgetPlayer(playerId) {
    dirty.delete(playerId);
}

function findQuest(acts, id) {
    for (let a = 0; a < acts.length; a++) {
        const q = questsOf(acts[a]).findIndex((x) => x.id === id);
        if (q >= 0) return { a, q };
    }
    return undefined;
}

/**
 * The current quest: { a, q, act, quest }, or { done: true } once every act is finished. The quest
 * is found by id first, so a data.js edit that moves quests around never skips or repeats one; a
 * quest that was removed restarts the count on whatever now stands in its place.
 */
export function position(def, bag) {
    const acts = actsOf(def);
    let a = nat(bag.a);
    let q = nat(bag.q);
    const at = bag.i ? findQuest(acts, bag.i) : undefined;
    if (at) ({ a, q } = at);
    while (a < acts.length && q >= questsOf(acts[a]).length) {
        a++;
        q = 0;
    }
    if (a >= acts.length) return { done: true, a: acts.length, q: 0 };
    const act = acts[a];
    const quest = questsOf(act)[q];
    const id = quest.id ?? `${a}_${q}`;
    if (bag.i !== id || bag.a !== a || bag.q !== q) {
        if (bag.i && bag.i !== id) bag.p = 0;
        bag.i = id;
        bag.a = a;
        bag.q = q;
    }
    return { a, q, act, quest, last: q === questsOf(act).length - 1 };
}

/** Every quest before the current one, in order: [{ a, q, act, quest }]. */
export function completedQuests(def, pos) {
    const out = [];
    const acts = actsOf(def);
    for (let a = 0; a < Math.min(pos.a + 1, acts.length); a++) {
        const list = questsOf(acts[a]);
        const upTo = a < pos.a ? list.length : pos.q;
        for (let q = 0; q < upTo; q++) out.push({ a, q, act: acts[a], quest: list[q] });
    }
    return out;
}

// ---------------------------------------------------------------------------------------------
// Matching and counting
// ---------------------------------------------------------------------------------------------

/**
 * Does this event count for `obj`? `subject` depends on the type: kill { id, hostile }, mine a block
 * id or "gen", visit_shrine the shrine's class id. The other types have no target.
 */
export function matches(obj, type, subject, classId) {
    if (!obj || obj.type !== type || !OBJECTIVE_TYPES.includes(type)) return false;
    const t = obj.target;
    switch (type) {
        case "kill":
            if (t === "hostile") return !!subject?.hostile;
            if (t === "player") return subject?.id === "minecraft:player";
            if (subject?.id === "minecraft:player") return false;
            return !t || withNamespace(t) === subject?.id;
        case "mine":
            if (t === "gen") return subject === "gen";
            return subject !== "gen" && (!t || withNamespace(t) === subject);
        case "visit_shrine":
            return (t ?? classId) === subject;
        default:
            return true;
    }
}

function plus(type, p, amount) {
    const v = (Number(p) || 0) + amount;
    return type === "earn" ? roundMoney(v) : v;
}

/** One event for this player's class: moves the current quest and today's bounties. */
export function count(player, type, subject, amount = 1) {
    if (!(amount > 0)) return;
    const c = context(player);
    if (!c) return;
    const { def, bag } = c;
    let changed = false;
    let questDone;
    const pos = position(def, bag);
    if (!pos.done && matches(pos.quest.objective, type, subject, c.id)) {
        bag.p = plus(type, bag.p, amount);
        changed = true;
        if (bag.p >= needOf(pos.quest.objective)) questDone = pos;
    }
    const finished = [];
    if (type !== "bounty") {
        if (rollIfDue(c)) changed = true;
        for (const b of bag.b) {
            if (b.c) continue;
            const bd = bountyDef(def, b.i);
            if (!bd || !matches(bd.objective, type, subject, c.id)) continue;
            b.p = plus(type, b.p, amount);
            changed = true;
            if (b.p >= needOf(bd.objective)) finished.push([b, bd]);
        }
    }
    if (changed) markDirty(c);
    if (questDone) completeQuest(c, questDone);
    for (const [b, bd] of finished) completeBounty(c, b, bd);
}

// ---------------------------------------------------------------------------------------------
// Rewards, messages, celebrations
// ---------------------------------------------------------------------------------------------

function prefix(def) {
    return `${def.color ?? "§6"}[${def.name}]§r `;
}

function payReward(player, reward, reason) {
    const money = roundMoney(Number(reward?.money) || 0);
    // Not "earned" (the same rule as core/rewards.js): a reward never counts toward an earn objective.
    if (money > 0) withMoneyReason(reason, () => addMoney(player, money, false));
    const xp = Math.floor(Number(reward?.xp) || 0);
    if (xp > 0) addClassXp(player, xp);
}

function givePerk(player, perk) {
    if (!perk) return;
    try {
        player.addEffect(perk.effect, perk.seconds * 20, { amplifier: perk.amplifier, showParticles: true });
    } catch (e) {
        warnThrottled("classes.quests.perk", e);
    }
}

// A big title, with the scoreboard panel (also a title, hud/hud.js) paused while it shows.
function celebrate(player, title, subtitle) {
    try {
        pauseBoard(player, CELEBRATE_TICKS);
        player.onScreenDisplay.setTitle(title, { fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20, subtitle });
        system.runTimeout(() => resumeBoard(player), CELEBRATE_TICKS);
    } catch (e) {
        warnThrottled("classes.quests.title", e);
    }
    sound(player, "random.levelup", 0.8);
}

function tellNext(player, def, next, newAct) {
    if (next.done) return;
    if (newAct) {
        player.sendMessage(`${prefix(def)}§6§l${next.act.name ?? actLabel(next.a)}`);
        if (next.act.story) player.sendMessage(`§7§o${next.act.story}`);
    }
    player.sendMessage(`§7Next: §f${next.quest.name ?? "?"} §8- §e${goalText(next.quest.objective)}`);
}

function completeQuest(c, pos) {
    const { player, def, bag } = c;
    const { a, q, act, quest } = pos;
    if (bag.i !== (quest.id ?? `${a}_${q}`) || (Number(bag.p) || 0) < needOf(quest.objective)) return;
    const unlocks = unlocksFor(quest, a, pos.last);
    bag.a = pos.last ? a + 1 : a;
    bag.q = pos.last ? 0 : q + 1;
    bag.p = 0;
    delete bag.i;
    const next = position(def, bag);
    save(c); // recorded before anything is handed out
    payReward(player, quest.reward, "classquest");
    player.sendMessage(`${prefix(def)}§aQuest complete: §f${quest.name ?? "?"}§a!`);
    player.sendMessage(`§7§o${flavourLine(def, a, q)}`);
    player.sendMessage(`§7Reward: ${rewardText(quest.reward, unlocks)}`);
    sound(player, "random.orb");
    for (const u of unlocks) {
        try {
            unlock(player, u);
        } catch (e) {
            warnThrottled("classes.quests.unlock", e);
        }
    }
    if (next.done) {
        celebrate(player, `${def.color ?? "§6"}§l${def.name}`, `§f${def.title ?? ""} §7- questline complete`);
        player.sendMessage(`${prefix(def)}§6§lYou finished the whole ${def.name} questline!§r §7Your bounties keep coming every day.`);
        try {
            world.sendMessage(`${prefix(def)}§e${player.name} §7has finished the §f${def.name}§7 questline!`);
        } catch (e) {
            warnThrottled("classes.quests.broadcast", e);
        }
    } else if (pos.last) {
        celebrate(player, `§6§l${actLabel(a)} Complete`, `§f${act.name ?? ""}`);
    }
    tellNext(player, def, next, pos.last);
}

// ---------------------------------------------------------------------------------------------
// Bounties
// ---------------------------------------------------------------------------------------------

const validBounty = (d) => d && typeof d.id === "string" && OBJECTIVE_TYPES.includes(d.objective?.type) && d.objective.type !== "bounty";

export function bountyDef(def, id) {
    return (Array.isArray(def?.bounties) ? def.bounties : []).find((d) => d?.id === id && validBounty(d));
}

/** The server day bounties belong to - the same day line as quests/ daily quests (its reset hour). */
export function dayKey(t = now()) {
    return periodKey("daily", t, questSettings());
}

export function nextRoll(t = now()) {
    return nextReset("daily", t, questSettings());
}

function shuffled(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/**
 * Roll today's bounties when the day has turned (or they were never rolled). Yesterday's picks go to
 * the back of the draw, so a list of 4-6 does not hand out the same three two days running.
 * True when a new set was rolled.
 */
export function rollIfDue(c) {
    const key = dayKey();
    if (c.bag.k === key && Array.isArray(c.bag.b)) return false;
    const pool = (Array.isArray(c.def.bounties) ? c.def.bounties : []).filter(validBounty);
    const before = new Set((Array.isArray(c.bag.b) ? c.bag.b : []).map((e) => e?.i));
    const draw = [...shuffled(pool.filter((d) => !before.has(d.id))), ...shuffled(pool.filter((d) => before.has(d.id)))];
    c.bag.k = key;
    c.bag.b = draw.slice(0, BOUNTY_SLOTS).map((d) => ({ i: d.id, p: 0 }));
    return true;
}

/** Sweep/join: roll a new day's bounties and say so. */
export function refreshBounties(player) {
    const c = context(player);
    if (!c) return;
    const had = !!c.bag.k;
    if (!rollIfDue(c)) return;
    markDirty(c);
    if (had && c.bag.b.length) player.sendMessage(`${prefix(c.def)}§7New bounties are posted for today - see §f/class§7.`);
}

function completeBounty(c, b, bd) {
    const { player, def, bag } = c;
    if (b.c) return;
    b.c = 1;
    bag.n = (Number(bag.n) || 0) + 1;
    save(c);
    payReward(player, bd.reward, "classbounty");
    const perk = perkOf(bd.reward);
    givePerk(player, perk);
    player.sendMessage(`${prefix(def)}§aBounty done: §f${bd.name ?? "?"}§a! §7${rewardText(bd.reward)}`);
    sound(player, "random.orb", 1.2);
    try {
        player.onScreenDisplay.setActionBar(`§aBounty done: §f${bd.name ?? "?"}${perk ? ` §7(${perkText(perk)})` : ""}`);
    } catch (e) {
        warnThrottled("classes.quests.actionbar", e);
    }
    if (bag.b.every((e) => e.c)) {
        player.sendMessage(`${prefix(def)}§7Every bounty is done for today. New ones in §f${duration((nextRoll() - now()) / 1000)}§7.`);
    }
    count(player, "bounty", undefined, 1);
}

// ---------------------------------------------------------------------------------------------
// Screens read these
// ---------------------------------------------------------------------------------------------

export function questView(player) {
    const c = context(player);
    if (!c) return undefined;
    const pos = position(c.def, c.bag);
    return { ...c, pos, done: completedQuests(c.def, pos), acts: actsOf(c.def) };
}

export function bountyView(player) {
    const c = context(player);
    if (!c) return undefined;
    if (rollIfDue(c)) markDirty(c);
    const rows = c.bag.b.map((b) => ({ b, def: bountyDef(c.def, b.i) })).filter((r) => r.def);
    const t = now();
    return { ...c, rows, left: Math.max(0, Math.ceil((nextRoll(t) - t) / 1000)) };
}

/** Joining a class (or coming back to one): where the story stands. */
export function tellCurrent(player) {
    const c = context(player);
    if (!c) return;
    const pos = position(c.def, c.bag);
    if (pos.done) return;
    const fresh = pos.a === 0 && pos.q === 0 && !(Number(c.bag.p) > 0);
    player.sendMessage(`${prefix(c.def)}§7${fresh ? "Your story begins" : "You pick up where you left off"}: §f${pos.act.name ?? actLabel(pos.a)}`);
    if (fresh && pos.act.story) player.sendMessage(`§7§o${pos.act.story}`);
    player.sendMessage(`§7Quest: §f${pos.quest.name ?? "?"} §8- §e${goalText(pos.quest.objective)}`);
}
