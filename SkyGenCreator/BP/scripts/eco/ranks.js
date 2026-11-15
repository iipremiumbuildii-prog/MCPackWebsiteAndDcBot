import { world } from "@minecraft/server";
import { Store, getPlayerData, setPlayerData } from "../core/db.js";
import { command } from "../core/cmd.js";
import { warnThrottled } from "../core/events.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { fmtMoney, getMoney, takeMoney } from "../core/money.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
// Cycle with social/teams.js is fine: neither side touches the other's binding at module top
// level, only inside functions that run once the world exists (see teams.js for the other half).
import { getTeam } from "../social/teams.js";

// The rank ladder. `cost` is what /rankup charges to move up FROM the previous rank; the first
// rank is free and everyone starts there. `sellMultiplier` stacks multiplicatively with boosters
// (see sell.js: sellMultiplier()).
export const DEFAULT_RANKS = [
    { id: "rookie", name: "Rookie", prefix: "§7[Rookie]§r ", cost: 0, sellMultiplier: 1.0 },
    { id: "miner", name: "Miner", prefix: "§a[Miner]§r ", cost: 5000, sellMultiplier: 1.1 },
    { id: "driller", name: "Driller", prefix: "§b[Driller]§r ", cost: 50000, sellMultiplier: 1.25 },
    { id: "tycoon", name: "Tycoon", prefix: "§e[Tycoon]§r ", cost: 500000, sellMultiplier: 1.5 },
    { id: "mogul", name: "Mogul", prefix: "§6[Mogul]§r ", cost: 5000000, sellMultiplier: 1.85 },
    { id: "legend", name: "Legend", prefix: "§c§l[Legend]§r ", cost: 50000000, sellMultiplier: 2.25 },
];

const store = new Store("eco_ranks", () => ({ list: DEFAULT_RANKS.map((r) => ({ ...r })) }));

function ranks() {
    return store.data.list;
}

function saveRanks(list) {
    store.data.list = list;
    store.save();
}

// getRank() is called several times per player on every HUD pass (the board, the sell multiplier,
// the nametag), and each miss costs a dynamic-property read plus a JSON.parse. The stored rank id
// only changes through setRankId(), so it is safe to remember.
const rankIdCache = new Map(); // player.id -> stored rank id

function storedRankId(player) {
    let id = rankIdCache.get(player.id);
    if (id === undefined) {
        id = getPlayerData(player, "rank", ranks()[0].id);
        rankIdCache.set(player.id, id);
    }
    return id;
}

function setRankId(player, id) {
    setPlayerData(player, "rank", id);
    rankIdCache.set(player.id, id);
}

export function forgetRankCache(playerId) {
    rankIdCache.delete(playerId);
}

function rankIndex(player) {
    const i = ranks().findIndex((r) => r.id === storedRankId(player));
    return i < 0 ? 0 : i;
}

// Never undefined - falls back to the first rank in the ladder, which always exists because the
// Store's own fallback creates the default list.
export function getRank(player) {
    const r = ranks()[rankIndex(player)];
    return { id: r.id, name: r.name, prefix: r.prefix, sellMultiplier: r.sellMultiplier };
}

// --- name-tag parts (added for server/: prestige tags and nicknames) ------------------------------
// fn(player) -> { before?: string, name?: string, below?: string } | undefined. `before` goes in
// front of the rank prefix (the prestige tag), `name` replaces the player's own name (a nickname,
// already sanitised by its owner), `below` is a line under the name in the tag only, never in chat
// (social/chat.js: the device icon). Registered from server/ so this file never imports it.
// `first: true` puts the part ahead of every other one whatever order the modules load in
// (social/chatranks.js: the chat rank leads the line, in front of the prestige tag).
const nameTagParts = [];

export function addNameTagPart(fn, { first = false } = {}) {
    if (typeof fn !== "function") return;
    if (first) nameTagParts.unshift(fn);
    else nameTagParts.push(fn);
}

function nameTagExtras(player) {
    let before = "";
    let name = player.name;
    const below = [];
    for (const fn of nameTagParts) {
        try {
            const part = fn(player);
            if (part?.before) before += part.before;
            if (part?.name) name = part.name;
            if (part?.below) below.push(part.below);
        } catch (e) {
            warnThrottled("eco.nameTagPart", e);
        }
    }
    return { before, name, below };
}

export function applyPrefix(player) {
    // [prestige] [rank prefix] name [team tag], then any `below` lines - the team half is a no-op
    // (empty suffix) for a player who isn't on a team, so this is the one place that needs to know
    // about social/teams.js.
    const team = getTeam(player);
    const suffix = team ? ` §8[§b${team.tag}§8]§r` : "";
    const extra = nameTagExtras(player);
    const wanted = [extra.before + getRank(player).prefix + extra.name + suffix, ...extra.below].join("\n");
    if (player.nameTag !== wanted) player.nameTag = wanted;
}

// The same pieces for chat (social/chat.js): chat rank + prestige tag (both in `before`), rank
// prefix, name or nickname, team NAME.
export function chatNameParts(player) {
    const extra = nameTagExtras(player);
    return { before: extra.before, prefix: getRank(player).prefix, name: extra.name, team: getTeam(player)?.name };
}

// --- ladder access (added for server/prestige.js and server/nick.js) -----------------------------
// A copy of the ladder, lowest rank first - callers cannot edit the stored list through it.
export function listRanks() {
    return ranks().map((r) => ({ id: r.id, name: r.name, prefix: r.prefix }));
}

// Put a player on a rank (prestige resets to the first one). False when that id is not a rank.
export function setPlayerRank(player, id) {
    if (!ranks().some((r) => r.id === id)) return false;
    setRankId(player, id);
    applyPrefix(player);
    return true;
}

export function initRanks() {
    world.afterEvents.playerSpawn.subscribe((ev) => applyPrefix(ev.player));
    // Ids are reused across sessions, so a stale cached rank must not follow a new player in.
    world.afterEvents.playerLeave.subscribe((ev) => forgetRankCache(ev.playerId));
}

// ---------------------------------------------------------------------------------------------
// Player-facing
// ---------------------------------------------------------------------------------------------

function rankListBody(player) {
    const cur = rankIndex(player);
    return ranks()
        .map((r, i) => `${i === cur ? "§a> " : "§7  "}${r.prefix}§r §8- cost ${i === 0 ? "-" : fmtMoney(r.cost)}, §f${r.sellMultiplier}x§7 sell`)
        .join("\n");
}

export function openRanks(player, back) {
    return menu(player, {
        title: "Ranks",
        body: rankListBody(player),
        buttons: [{ text: "Rank Up...", run: () => openRankup(player, back) }],
        back,
    });
}

export async function openRankup(player, back) {
    const next = ranks()[rankIndex(player) + 1];
    if (!next) {
        err(player, "You are already the highest rank.");
        return back?.();
    }
    if (!(getMoney(player) >= next.cost)) {
        err(player, `You need ${fmtMoney(next.cost)} to rank up to ${next.name}.`);
        return back?.();
    }
    const yes = await confirm(player, "Rank Up", `Become ${next.prefix}§r for ${fmtMoney(next.cost)}?`);
    if (!yes) return back?.();
    // The ladder can be edited by an admin while this form sits open, and the player can spend
    // money elsewhere. Re-resolve the target rather than charging the price that was on screen -
    // otherwise the money goes and `next.id` may name a rank that no longer exists, which reads
    // back as rank 0.
    const fresh = ranks()[rankIndex(player) + 1];
    if (!fresh || fresh.id !== next.id || fresh.cost !== next.cost) {
        err(player, "The rank ladder changed - open Rank Up again.");
        return back?.();
    }
    if (!takeMoney(player, fresh.cost)) {
        err(player, "You can no longer afford that.");
        return back?.();
    }
    setRankId(player, fresh.id);
    applyPrefix(player);
    ok(player, `You are now ${fresh.prefix}§r!`);
    return back?.();
}

command({ name: "ranks", description: "Show the rank ladder" }, (ctx) => flow(ctx.player, (p) => openRanks(p)));
command({ name: "rankup", description: "Spend money to rank up" }, (ctx) => flow(ctx.player, (p) => openRankup(p)));

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

async function editRank(player, index, back) {
    const list = ranks();
    const r = list[index];
    const res = await modal(player, {
        title: `Edit ${r.name}`,
        fields: [
            { key: "name", type: "text", label: "Name", value: r.name },
            { key: "prefix", type: "text", label: "Nametag prefix (§ colour codes allowed)", value: r.prefix },
            { key: "cost", type: "text", label: "Cost to reach this rank", value: String(r.cost) },
            { key: "sellMultiplier", type: "text", label: "Sell multiplier", value: String(r.sellMultiplier) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const cost = parseAmount(res.cost);
    const mult = parseFloat(res.sellMultiplier);
    if (!Number.isFinite(cost) || cost < 0) return err(player, "Cost must be a number.");
    if (!Number.isFinite(mult) || mult <= 0 || mult > 1000) return err(player, "Sell multiplier must be between 0 and 1000.");
    list[index] = { ...r, name: res.name, prefix: res.prefix, cost, sellMultiplier: mult };
    saveRanks(list);
    ok(player, "Rank saved.");
    return back();
}

async function addRank(player, back) {
    const res = await modal(player, {
        title: "Add Rank",
        fields: [
            { key: "name", type: "text", label: "Name", placeholder: "Overlord" },
            { key: "prefix", type: "text", label: "Nametag prefix", placeholder: "§d[Overlord]§r " },
            { key: "cost", type: "text", label: "Cost", placeholder: "100m" },
            { key: "sellMultiplier", type: "text", label: "Sell multiplier", placeholder: "3" },
        ],
    });
    if (!res || !res.name) return back();
    if (!requireAdmin(player)) return undefined;
    const cost = parseAmount(res.cost);
    const mult = parseFloat(res.sellMultiplier);
    if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(mult) || mult <= 0 || mult > 1000) {
        return err(player, "Cost and sell multiplier must be numbers (multiplier up to 1000).");
    }
    const list = ranks();
    list.push({ id: `rank_${Date.now()}`, name: res.name, prefix: res.prefix || `§7[${res.name}]§r `, cost, sellMultiplier: mult });
    saveRanks(list);
    ok(player, "Rank added.");
    return back();
}

function deleteRank(player, index, back) {
    if (!requireAdmin(player)) return undefined;
    const list = ranks();
    if (list.length <= 1) return err(player, "At least one rank must exist.");
    list.splice(index, 1);
    saveRanks(list);
    ok(player, "Rank removed.");
    return back();
}

function pickPlayerRank(player, back) {
    const online = world.getAllPlayers();
    if (!online.length) return err(player, "No players online.");
    return menu(player, {
        title: "Set Player Rank",
        buttons: online.map((p) => ({ text: p.name, run: () => pickRankFor(player, p, back) })),
        back,
    });
}

function pickRankFor(player, target, back) {
    return menu(player, {
        title: `${target.name} -> Rank`,
        buttons: ranks().map((r) => ({
            text: r.name,
            run: () => {
                if (!requireAdmin(player)) return undefined;
                if (!target.isValid) return err(player, "That player left.");
                setRankId(target, r.id);
                applyPrefix(target);
                ok(player, `${target.name} is now ${r.name}.`);
            },
        })),
        back,
    });
}

export function openRankAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    return menu(player, {
        title: "Ranks",
        body: rankListBody(player),
        buttons: [
            ...ranks().map((r, i) => ({ text: `Edit ${r.name}`, run: () => editRank(player, i, () => openRankAdmin(player, back)) })),
            { text: "§a+ Add Rank", run: () => addRank(player, () => openRankAdmin(player, back)) },
            ...ranks().map((r, i) => ({ text: `§cDelete ${r.name}`, run: () => deleteRank(player, i, () => openRankAdmin(player, back)) })),
            { text: "Set a Player's Rank", run: () => pickPlayerRank(player, () => openRankAdmin(player, back)) },
        ],
        back,
    });
}
