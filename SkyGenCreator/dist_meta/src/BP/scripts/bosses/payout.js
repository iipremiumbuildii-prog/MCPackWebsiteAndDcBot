// bosses/payout.js - what a won boss fight pays (BOSSES_CONTRACT.md). The boss's own loot is gone; each
// player who damaged it gets drops for THEIR OWN class, shared by damage:
//   - share = their damage / all players' damage in the fight (tracker.js, every form counted);
//   - below MIN_SHARE (3%): nothing, and a line saying so;
//   - a class member: n = max(1, round(pool * share)) of their class's Upgrade Dust (classes/forge.js
//     dustStack) plus their class's beginner items (bosses/loot_data.js rollBeginnerItems);
//   - classless: a small money reward, round(money pool * share) (at least MIN_MONEY), and a hint to
//     choose a class in My Class;
//   - into the inventory first, anything that does not fit is dropped at their feet;
//   - one chat summary each; a contributor who is offline when the boss falls gets nothing;
//   - a fight that died in the void, or where players dealt under half of the damage (lava, golems),
//     pays nobody (data.js unpaidReason) - a line says why;
//   - the "bosskills" stat (core/stats.js, {bosskills} on the scoreboard) goes up by 1 for every
//     player who is paid, i.e. online with at least MIN_SHARE of the damage - not for a sliver; the
//     same players get one kill of THAT boss in slayers.js (the boss gates' "Top slayers" lists).
// Pools and on/off per boss: config.js (the admin screen). Identical for paid and free classes.
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney } from "../core/money.js";
import { addStat } from "../core/stats.js";
import { PREFIX, sound } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { classById } from "../classes/data.js";
import { dustStack } from "../classes/forge.js";
import { getClassId } from "../classes/state.js";
import { bossConfig } from "./config.js";
import { bossById, dustFor, MIN_PLAYER_DAMAGE, MIN_SHARE, moneyFor, pct, sharesOf, unpaidReason } from "./data.js";
import { rollBeginnerItems } from "./loot_data.js";
import { creditSlayer } from "./slayers.js";

/** The chat line of a fight that pays nothing (data.js unpaidReason). */
const UNPAID_LINE = {
    void: "fell into the void before it was beaten.",
    unearned: `was mostly beaten by something else (lava, golems...) - players must deal ${Math.round(MIN_PLAYER_DAMAGE * 100)}% of its damage.`,
};

/** `n` of class `classId`'s dust as stacks of at most 64 (the dust's max_stack_size). */
export function dustStacks(classId, n) {
    const out = [];
    for (let left = Math.max(0, Math.floor(n)); left > 0; left -= 64) out.push(dustStack(classId, Math.min(left, 64)));
    return out;
}

function beginnerItems(classId, share) {
    try {
        const out = rollBeginnerItems(classId, share);
        return (Array.isArray(out) ? out : out ? [out] : []).filter((s) => s && typeof s.typeId === "string" && s.amount > 0);
    } catch (e) {
        warnThrottled("bosses.loot", e);
        return [];
    }
}

/** Put stacks into the player's inventory; what does not fit drops at their feet. Returns the items dropped. */
export function giveOrDrop(player, stacks) {
    let inv;
    try {
        inv = player.getComponent("minecraft:inventory")?.container;
    } catch {
        inv = undefined;
    }
    let dropped = 0;
    for (const stack of stacks) {
        let left = stack;
        if (inv) {
            try {
                left = inv.addItem(stack);
            } catch {
                left = stack;
            }
        }
        if (!left) continue;
        try {
            player.dimension.spawnItem(left, player.location);
            dropped += left.amount;
        } catch (e) {
            warnThrottled("bosses.drop", e);
        }
    }
    return dropped;
}

function stackName(stack) {
    const tag = typeof stack.nameTag === "string" && stack.nameTag ? stack.nameTag : prettyId(stack.typeId);
    return `§f${stack.amount > 1 ? `${stack.amount}x ` : ""}${tag}§r`;
}

function onlinePlayers() {
    try {
        return new Map(world.getAllPlayers().map((p) => [p.id, p]));
    } catch {
        return new Map();
    }
}

/**
 * Pay a finished fight (tracker.js calls this once per fight). Returns one record per contributor:
 * { id, rank, share, skipped?: "offline" | "low" | "void" | "unearned", classId?, dust, items, money,
 * dropped } (tests).
 */
export function payFight(fight) {
    const boss = bossById(fight?.boss);
    const cfg = boss && bossConfig(boss.id);
    if (!boss || !cfg?.on) return [];
    const shares = sharesOf(fight.dmg);
    const online = onlinePlayers();
    const count = shares.length;
    const unpaid = unpaidReason(fight);
    const out = [];
    for (const s of shares) {
        const rec = { id: s.id, rank: s.rank, share: s.share, dust: 0, items: [], money: 0, dropped: 0 };
        out.push(rec);
        const player = online.get(s.id);
        if (!player?.isValid) {
            rec.skipped = "offline";
            continue;
        }
        if (unpaid) {
            rec.skipped = unpaid;
            player.sendMessage(`${PREFIX}${boss.color}§l${boss.name}§r§7 ${UNPAID_LINE[unpaid]} No drops this time.`);
            continue;
        }
        try {
            payOne(player, boss, cfg, s, count, rec);
        } catch (e) {
            warnThrottled("bosses.payout.player", e);
        }
    }
    return out;
}

/**
 * A share under MIN_SHARE, rounded DOWN and kept below the floor, so the line never reads
 * "3% ... Under 3%" (pct() rounds, so 2.5%-2.99% would show as 3%). "<1%" for a sliver.
 */
export function lowPct(share) {
    const floorPct = Math.round(MIN_SHARE * 100);
    const n = Math.min(Math.floor((Number(share) || 0) * 100 + 1e-9), floorPct - 1);
    return n < 1 ? "<1%" : `${n}%`;
}

function payOne(player, boss, cfg, s, count, rec) {
    const low = !(s.share >= MIN_SHARE);
    const head = `${PREFIX}${boss.color}§l${boss.name}§r§6 slain!§r §7Your damage: §f${low ? lowPct(s.share) : pct(s.share)}§7 (#${s.rank} of ${count}).`;
    if (low) {
        rec.skipped = "low";
        player.sendMessage(`${head} §7Under ${Math.round(MIN_SHARE * 100)}%, so no drops this time.`);
        return;
    }
    addStat(player, "bosskills", 1);
    try {
        creditSlayer(player, boss.id); // this boss's own count (the gates' Top slayers)
    } catch (e) {
        warnThrottled("bosses.slayers", e);
    }
    const classId = getClassId(player);
    const c = classId ? classById(classId) : undefined;
    if (!c) {
        const money = moneyFor(cfg.money, s.share);
        if (money > 0) addMoney(player, money);
        rec.money = money;
        player.sendMessage(
            `${head}${money > 0 ? ` §7Reward: §a${fmtMoney(money)}§7.` : ""} §eChoose a class in §fMy Class§e and bosses drop class dust and gear for you.`,
        );
        sound(player, "random.levelup");
        return;
    }
    rec.classId = c.id;
    const n = dustFor(cfg.pool, s.share);
    const dust = dustStacks(c.id, n);
    const items = beginnerItems(c.id, s.share);
    rec.dust = n;
    rec.items = items.map((i) => i.typeId);
    rec.dropped = giveOrDrop(player, [...dust, ...items]);
    const got = [`§f${n} ${c.color}${c.name} Dust§r`, ...items.map(stackName)];
    player.sendMessage(
        `${head} §7Drops: ${got.join("§7, ")}§7.${rec.dropped ? " §e(Inventory full - the rest is at your feet.)" : ""}`,
    );
    sound(player, "random.levelup");
}
