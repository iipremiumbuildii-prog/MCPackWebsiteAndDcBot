// pvp/bounties.js — money on a player's head, paid to whoever kills them.
// Storage key: "bounties" -> { [target player id]: { name, total, by: { [placer id]: {name, amount} } } }
// Keyed by player id (with the name cached for display) so a bounty survives the target logging off.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { safe } from "../core/events.js";
import { addMoney, fmtMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { clamp, floorMoney, moneyNum, parseAmount, roundMoney } from "../core/util.js";
import { pvp } from "./config.js";
import { inDuel } from "./duels.js";
// social/teams.js is another builder's module; coded against the signature in SPEC.md. Runtime
// calls only - nothing here touches it while modules are loading.
import { sameTeam } from "../social/teams.js";
import { isVanished } from "../staff/config.js";

const store = new Store("bounties", () => ({}));

export function getBounty(playerId) {
    const row = store.data[playerId];
    return row && row.total > 0 ? row.total : 0;
}

export function listBounties() {
    return Object.entries(store.data)
        .map(([id, row]) => ({ id, ...row }))
        .filter((r) => r.total > 0)
        .sort((a, b) => b.total - a.total);
}

export function topContributor(row) {
    let best;
    for (const c of Object.values(row.by ?? {})) if (!best || c.amount > best.amount) best = c;
    return best;
}

// Stacks onto whatever is already on that head and returns the new total.
function stackBounty(placer, target, amount) {
    const row = (store.data[target.id] ??= { name: target.name, total: 0, by: {} });
    row.name = target.name;
    row.total = roundMoney(row.total + amount); // cents: summed without float drift
    const by = (row.by[placer.id] ??= { name: placer.name, amount: 0 });
    by.name = placer.name;
    by.amount = roundMoney(by.amount + amount);
    store.save();
    return row.total;
}

export function clearBounty(playerId) {
    if (!store.data[playerId]) return false;
    delete store.data[playerId];
    store.save();
    return true;
}

// --- /reset (pvp/reset.js): bounties taken back and refunded -------------------------------------
// Bounties never expire and a placer cannot cancel one, so this is the only refund path: every share
// goes back to whoever paid it - at once when they are online, else at their next join (money lives
// on the player, so an offline one cannot be paid). { [placerId]: { n: name, m: money } }
const refunds = new Store("bounty_refunds", () => ({}));

function payRefund(player, amount) {
    if (!(amount > 0)) return;
    withMoneyReason("bounty refund", () => addMoney(player, amount, false));
    info(player, `§6${fmtMoney(amount)}§7 of bounty money was refunded to you.`);
}

/** Refunds waiting for players who were offline (tests, admin view). */
export function bountyRefunds() {
    return refunds.data;
}

export function payBountyRefunds(player) {
    const r = refunds.data[player.id];
    if (!r) return 0;
    delete refunds.data[player.id];
    refunds.flush(); // gone from the Store before the wallet goes up
    const m = roundMoney(r.m) || 0;
    payRefund(player, m);
    return m;
}

/** Take back every bounty ON this player and every share they put on another head; refund the payers. */
export function refundBountiesOf(playerId) {
    const back = []; // [placerId, name, amount]
    const own = store.data[playerId];
    if (own) {
        delete store.data[playerId];
        for (const [pid, c] of Object.entries(own.by ?? {})) back.push([pid, c.name, c.amount]);
    }
    // Their OWN shares on other heads are taken down WITHOUT a refund: that money goes with the rest of
    // their progress. Refunded, it would land on top of the fresh starting balance at their next join
    // (the pending reset runs first). Refunds still owed to them go the same way.
    for (const [tid, row] of Object.entries(store.data)) {
        const mine = row?.by?.[playerId];
        if (!mine) continue;
        delete row.by[playerId];
        row.total = roundMoney(row.total - mine.amount);
        if (!(row.total > 0) || !Object.keys(row.by).length) delete store.data[tid];
    }
    if (refunds.data[playerId]) {
        delete refunds.data[playerId];
        refunds.flush();
    }
    store.flush(); // the heads are cleared on disk before anyone is paid (and even when nobody is)
    if (!back.length) return 0;
    const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
    const payNow = [];
    for (const [pid, name, amount] of back) {
        const m = roundMoney(amount) || 0;
        if (!(m > 0)) continue;
        if (online.has(pid)) payNow.push([online.get(pid), m]);
        else {
            const r = (refunds.data[pid] ??= { n: name, m: 0 });
            r.m = roundMoney(r.m + m);
        }
    }
    refunds.flush();
    for (const [p, m] of payNow) payRefund(p, m);
    return back.length;
}

world.afterEvents.playerSpawn.subscribe(
    safe("pvp.bounty.refunds", (ev) => {
        if (ev.initialSpawn) payBountyRefunds(ev.player);
    }),
);

export function placeBounty(placer, target, amountText) {
    const s = pvp();
    if (!s.bountiesEnabled) return err(placer, "Bounties are turned off.");
    if (!target?.isValid) return err(placer, "That player is not online.");
    if (target.id === placer.id) return err(placer, "You cannot put a bounty on your own head.");
    const amount = parseAmount(amountText);
    if (!Number.isFinite(amount) || amount <= 0) return err(placer, `"${amountText}" is not a valid amount.`);
    if (amount < s.bountyMinimum) return err(placer, `The smallest bounty is ${fmtMoney(s.bountyMinimum)}.`);
    if (!takeMoney(placer, amount)) return err(placer, "You do not have that much money.");
    const total = stackBounty(placer, target, amount);
    world.sendMessage(`§6${placer.name} put ${fmtMoney(amount)} on ${target.name}'s head§7. Total: §6${fmtMoney(total)}§7.`);
    return undefined;
}

/**
 * Settle the price on one head. THE single payout path: every rule (is there a bounty, is the
 * claimant someone else, duel, team, tax, clearing the head, telling the server) lives here and
 * nowhere else, so a kill and a combat log (world/combatlog.js) can never drift apart.
 *
 * The victim is passed by id rather than as a Player because a combat logger is already offline by
 * the time the kill is scored. `inDuel` takes an id, and `sameTeam` only ever reads `.id`
 * (social/teams.js), so an absent victim can stand in as a plain `{ id }`.
 *
 * @returns {number} what the killer was actually paid - 0 when no bounty changed hands.
 */
export function payBounty(killer, victimId, victimName) {
    if (!killer?.isValid || !victimId) return 0;
    if (!pvp().bountiesEnabled) return 0;
    const total = getBounty(victimId);
    if (total <= 0) return 0;
    if (killer.id === victimId) return 0; // nobody collects on their own head
    if (inDuel(victimId) || inDuel(killer)) return 0; // a duel death is not a bounty claim
    if (sameTeam(killer, { id: victimId })) return 0; // no farming a team-mate's head

    const name = victimName || store.data[victimId]?.name || "someone";
    clearBounty(victimId);
    const tax = clamp(pvp().bountyTaxPercent, 0, 100);
    const payout = Math.max(0, floorMoney(total * (1 - tax / 100)) || 0); // down to the cent
    if (payout > 0) addMoney(killer, payout);
    const taxed = tax > 0 ? ` §7(§6${fmtMoney(payout)}§7 after ${tax}% tax)` : "";
    world.sendMessage(`§6${killer.name} claimed the ${fmtMoney(total)} bounty on ${name}'s head§7!${taxed}`);
    return payout;
}

// This subscription pays bounties and NOTHING else - world/combat.js owns kills, streaks and the
// kill reward, and pvp/duels.js owns duel outcomes. Every condition is payBounty's business.
world.afterEvents.entityDie.subscribe(
    safe("pvp.bounty.die", (ev) => {
        const victim = ev.deadEntity;
        if (victim?.typeId !== "minecraft:player") return;
        // damagingEntity is the shooter for projectile kills, so bows and tridents count.
        const killer = ev.damageSource.damagingEntity;
        if (killer?.typeId !== "minecraft:player") return;
        payBounty(killer, victim.id, victim.name);
    }),
);

// ---------------------------------------------------------------------------------------------
// Player GUI
// ---------------------------------------------------------------------------------------------

export function openBountiesMenu(player, back) {
    const s = pvp();
    const rows = listBounties();
    const mine = getBounty(player.id);
    const body = !s.bountiesEnabled
        ? "§cBounties are turned off on this server."
        : `§7On your head: §6${mine ? fmtMoney(mine) : "nothing"}\n` +
          `§7Smallest bounty: §f${fmtMoney(s.bountyMinimum)}${s.bountyTaxPercent ? `\n§7Payout tax: §f${s.bountyTaxPercent}%` : ""}\n` +
          (rows.length ? `§7Heads with a price: §f${rows.length}` : "§7Nobody has a price on their head.");
    return menu(player, {
        title: "Bounties",
        body,
        buttons: [
            s.bountiesEnabled && {
                text: "§aPlace a bounty",
                icon: "textures/ui/color_plus",
                run: () => openBountyTargets(player, back),
            },
            ...rows.map((r) => {
                const top = topContributor(r);
                return {
                    text: `${r.name}\n§r§8${fmtMoney(r.total)}${top ? ` · top: ${top.name}` : ""}`,
                    run: () => openBountiesMenu(player, back),
                };
            }),
        ],
        back,
    });
}

function openBountyTargets(player, back) {
    const others = world.getAllPlayers().filter((p) => p.id !== player.id && !isVanished(p));
    return menu(player, {
        title: "Place a Bounty",
        body: others.length ? "§7Pick whose head to price." : "§7Nobody else is online.",
        buttons: others.map((p) => ({
            text: `${p.name}${getBounty(p.id) ? `\n§r§8already ${fmtMoney(getBounty(p.id))}` : ""}`,
            run: () => openBountyAmount(player, p, back),
        })),
        back: () => openBountiesMenu(player, back),
    });
}

async function openBountyAmount(player, target, back) {
    const res = await modal(player, {
        title: `Bounty on ${target.name}`,
        fields: [
            {
                key: "amount",
                type: "text",
                label: `Amount §7(at least ${fmtMoney(pvp().bountyMinimum)})`,
                placeholder: String(pvp().bountyMinimum),
            },
        ],
    });
    if (!res) return openBountiesMenu(player, back);
    placeBounty(player, target, res.amount);
    return openBountiesMenu(player, back);
}

// ---------------------------------------------------------------------------------------------
// Admin: take a price back off a head
// ---------------------------------------------------------------------------------------------

export function openBountyAdmin(player, back) {
    const rows = listBounties();
    return menu(player, {
        title: "Clear a Bounty",
        body: rows.length ? "§7Tap a head to wipe its bounty. The money is not refunded." : "§7No bounties are active.",
        buttons: rows.map((r) => ({
            text: `${r.name}\n§r§8${fmtMoney(r.total)}`,
            run: () => {
                clearBounty(r.id);
                ok(player, `Cleared the bounty on ${r.name}.`);
                return openBountyAdmin(player, back);
            },
        })),
        back,
    });
}

export const bountiesPlayerMenu = { text: "Bounties", icon: "textures/items/iron_sword", group: "pvp", open: openBountiesMenu };

export function bountyHud(player) {
    return { bounty: moneyNum(getBounty(player.id)) };
}
