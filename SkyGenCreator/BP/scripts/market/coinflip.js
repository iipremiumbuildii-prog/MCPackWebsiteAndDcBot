// market/coinflip.js - player vs player 50/50 for money. The stake is escrowed the moment a flip is
// created (and when someone joins), the winner is decided and WRITTEN DOWN at the moment of joining,
// and only then does the action-bar animation play. Paying out is a separate step (settleFlip) that
// the animation's last frame triggers - and that the sweeper also runs for any flip a restart
// interrupted - so a result can neither be re-rolled by leaving nor paid twice.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { fmtMoney, getMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { clamp, duration, floorMoney, parseAmount, roundMoney } from "../core/util.js";
import { flushBox, notify, onlinePlayer, oweMoney, settle } from "./box.js";
import { mcfg, now, random } from "./config.js";

const store = new Store("market_cf", () => ({ seq: 0, open: {}, flipping: {}, stats: { played: 0, volume: 0, tax: 0 } }));
const FRAMES = 10;
const FRAME_TICKS = 3;
// Wall-clock grace after which the sweeper settles a flip itself (its animation was lost to a restart).
const SETTLE_AFTER_MS = 4000;
const announced = new Map(); // player id -> when their last flip was announced

const fail = (error) => ({ ok: false, error });

function flushAll() {
    store.flush();
    flushBox();
}

export function openFlips() {
    return Object.values(store.data.open).sort((a, b) => a.created - b.created);
}

export function getFlip(id) {
    return store.data.open[id];
}

export function flippingNow() {
    return Object.values(store.data.flipping);
}

export function coinflipStats() {
    return { open: openFlips().length, ...(store.data.stats ?? {}) };
}

function taxOf(pot) {
    return floorMoney((pot * clamp(Number(mcfg().cfTaxPct) || 0, 0, 100)) / 100); // down to the cent
}

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

export function createFlip(player, amount) {
    const c = mcfg();
    if (!c.cfEnabled) return fail("Coinflips are turned off on this server.");
    const stake = roundMoney(Number(amount)); // cents allowed
    if (!Number.isFinite(stake) || stake < c.cfMin || stake > c.cfMax) {
        return fail(`A coinflip must be between ${fmtMoney(c.cfMin)} and ${fmtMoney(c.cfMax)}.`);
    }
    const mine = openFlips().filter((f) => f.pid === player.id).length;
    if (mine >= c.cfMaxOpen) return fail(`You already have ${mine} open coinflip(s). Cancel one first.`);
    if (!withMoneyReason("coinflip", () => takeMoney(player, stake))) return fail(`You need ${fmtMoney(stake)} to start that coinflip.`);
    store.data.seq = (store.data.seq ?? 0) + 1;
    const id = `f${store.data.seq.toString(36)}`;
    const flip = { id, pid: player.id, name: player.name, amount: stake, created: now() };
    store.data.open[id] = flip;
    store.flush(); // the stake has left the balance: the flip must be on disk now
    return { ok: true, flip };
}

// `expected` = the stake the joiner was shown.
export function joinFlip(player, id, expected) {
    if (!mcfg().cfEnabled) return fail("Coinflips are turned off on this server.");
    const f = store.data.open[id];
    if (!f) return fail("Too late - that coinflip was already taken or cancelled.");
    if (f.pid === player.id) return fail("You cannot join your own coinflip.");
    if (expected !== undefined && f.amount !== expected) return fail("That coinflip changed. Have another look.");
    if (!withMoneyReason("coinflip", () => takeMoney(player, f.amount))) return fail(`You need ${fmtMoney(f.amount)} to join.`);
    delete store.data.open[id];
    const creatorWins = random() < 0.5;
    const flip = {
        ...f,
        joiner: player.id,
        joinerName: player.name,
        winner: creatorWins ? f.pid : player.id,
        winnerName: creatorWins ? f.name : player.name,
        loserName: creatorWins ? player.name : f.name,
        payAt: now() + SETTLE_AFTER_MS,
    };
    store.data.flipping[id] = flip;
    store.flush(); // decided and on disk before anyone sees a single frame
    animate(flip);
    return { ok: true, flip };
}

export function cancelFlip(player, id, byAdmin = false) {
    const f = store.data.open[id];
    if (!f) return fail("That coinflip is no longer open.");
    if (!byAdmin && f.pid !== player.id) return fail("That is not your coinflip.");
    delete store.data.open[id];
    oweMoney(f.pid, f.name, f.amount, false);
    if (byAdmin) notify(f.pid, f.name, `An admin cancelled your ${fmtMoney(f.amount)} coinflip - it was refunded.`);
    flushAll();
    settle(f.pid);
    return { ok: true, flip: f };
}

export function settleFlip(id) {
    const f = store.data.flipping[id];
    if (!f) return false; // already paid
    delete store.data.flipping[id];
    const pot = roundMoney(f.amount * 2);
    const tax = taxOf(pot);
    const won = roundMoney(pot - tax); // the pot is exactly won + tax, to the cent
    oweMoney(f.winner, f.winnerName, won, false);
    const loserId = f.winner === f.pid ? f.joiner : f.pid;
    notify(f.winner, f.winnerName, `§aYou won the ${fmtMoney(f.amount)} coinflip against ${f.loserName}! §7+${fmtMoney(won)}${tax ? ` (${fmtMoney(tax)} tax)` : ""}`);
    notify(loserId, f.loserName, `§cYou lost the ${fmtMoney(f.amount)} coinflip against ${f.winnerName}.`);
    const s = (store.data.stats ??= { played: 0, volume: 0, tax: 0 });
    s.played++;
    s.volume += pot;
    s.tax += tax;
    flushAll();
    settle(f.winner);
    if (pot >= Number(mcfg().cfBroadcastAt)) {
        try {
            world.sendMessage(`§8[§6Coinflip§8] §f${f.winnerName}§7 beat §f${f.loserName}§7 and won §a${fmtMoney(won)}§7!`);
        } catch (e) {
            warnThrottled("market.cf.broadcast", e);
        }
    }
    return true;
}

// Refund flips nobody joined in time; pay flips whose animation never finished (restart).
export function sweepFlips() {
    const t = now();
    const maxAge = Math.max(1, Number(mcfg().cfExpireMinutes) || 30) * 60000;
    const refunded = new Set();
    for (const f of openFlips()) {
        if (t - f.created < maxAge) continue;
        delete store.data.open[f.id];
        oweMoney(f.pid, f.name, f.amount, false);
        notify(f.pid, f.name, `Nobody joined your ${fmtMoney(f.amount)} coinflip in time - it was refunded.`);
        refunded.add(f.pid);
    }
    if (refunded.size) {
        flushAll();
        for (const pid of refunded) settle(pid);
    }
    for (const f of flippingNow()) if (t >= f.payAt) settleFlip(f.id);
    return refunded.size;
}

// ---------------------------------------------------------------------------------------------
// Animation - the action bar (the scoreboard owns the title channel)
// ---------------------------------------------------------------------------------------------

function show(pid, text) {
    const p = onlinePlayer(pid);
    if (!p) return;
    try {
        p.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("market.cf.actionbar", e);
    }
}

function animate(f) {
    let frame = 0;
    const step = () => {
        try {
            if (!store.data.flipping[f.id]) return; // settled by someone else already
            frame++;
            if (frame < FRAMES) {
                const side = frame % 2 ? f.name : f.joinerName;
                const text = `§6§lCOINFLIP §r§7${fmtMoney(f.amount * 2)} pot  §f${frame % 2 ? "§e» " : ""}${side}${frame % 2 ? " «" : ""}`;
                show(f.pid, text);
                show(f.joiner, text);
                system.runTimeout(step, FRAME_TICKS);
                return;
            }
            const text = `§6§lCOINFLIP §r§a${f.winnerName} wins ${fmtMoney(f.amount * 2 - taxOf(f.amount * 2))}!`;
            show(f.pid, text);
            show(f.joiner, text);
            settleFlip(f.id);
        } catch (e) {
            warnThrottled("market.cf.animate", e); // the sweeper pays it instead
        }
    };
    system.runTimeout(step, FRAME_TICKS);
}

// ---------------------------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------------------------

export function openCoinflipMenu(player, back) {
    const again = () => openCoinflipMenu(player, back);
    const c = mcfg();
    const flips = openFlips();
    const others = flips.filter((f) => f.pid !== player.id);
    const mine = flips.filter((f) => f.pid === player.id);
    const left = (f) => duration(Math.max(0, (f.created + Number(c.cfExpireMinutes) * 60000 - now()) / 1000));
    return menu(player, {
        title: "§lCoinflip",
        body:
            `§7Two players put in the same stake, one takes the pot${c.cfTaxPct ? ` (minus ${c.cfTaxPct}% tax)` : ""}.\n` +
            `§7Stakes: §f${fmtMoney(c.cfMin)} - ${fmtMoney(c.cfMax)}§7. Balance: §a${fmtMoney(getMoney(player))}` +
            (c.cfEnabled ? "" : "\n§cCoinflips are turned off."),
        buttons: [
            { text: "§aStart a coinflip", run: () => createFlow(player, again) },
            ...others.map((f) => ({ text: `§f${f.name}\n§a${fmtMoney(f.amount)} §8${left(f)} left`, run: () => joinFlow(player, f.id, f.amount, back) })),
            ...mine.map((f) => ({ text: `§7Your flip: §a${fmtMoney(f.amount)}\n§8tap to cancel`, run: () => cancelFlow(player, f.id, again) })),
        ],
        back,
    });
}

async function createFlow(player, again) {
    const c = mcfg();
    const res = await modal(player, {
        title: "Start a coinflip",
        fields: [{ key: "amount", type: "text", label: `Stake (${fmtMoney(c.cfMin)} - ${fmtMoney(c.cfMax)}; 1.5k and 2m work)`, placeholder: String(c.cfMin) }],
    });
    if (!res) return again();
    return startCoinflip(player, res.amount);
}

// Shared by the menu and /coinflip <amount>.
export function startCoinflip(player, text) {
    const amount = parseAmount(text);
    if (!Number.isFinite(amount)) return err(player, `"${text}" is not an amount.`);
    const r = createFlip(player, amount);
    if (!r.ok) return err(player, r.error);
    ok(player, `Coinflip for ${fmtMoney(r.flip.amount)} is open. Your stake is held until someone joins or it expires.`);
    // Only big flips are announced, at most once a minute per player: create/cancel in a loop must
    // not be a way to spam everyone.
    if (r.flip.amount * 2 < Number(mcfg().cfBroadcastAt)) return;
    if (now() - (announced.get(player.id) ?? -Infinity) < 60000) return;
    announced.set(player.id, now());
    for (const p of world.getAllPlayers()) {
        if (p.id !== player.id) info(p, `§f${player.name}§7 started a §a${fmtMoney(r.flip.amount)}§7 coinflip - §f/coinflip§7 to join.`);
    }
}

async function joinFlow(player, id, amount, back) {
    const pot = amount * 2;
    const yes = await confirm(
        player,
        "Join coinflip",
        `Put in §a${fmtMoney(amount)}§r for a 50/50 chance at §a${fmtMoney(pot - taxOf(pot))}§r?\n\n§7Your balance: §f${fmtMoney(getMoney(player))}`,
        "Flip!",
    );
    if (!yes) return back?.();
    const r = joinFlip(player, id, amount);
    if (!r.ok) err(player, r.error);
    else notify(r.flip.pid, r.flip.name, `§f${player.name}§7 joined your ${fmtMoney(amount)} coinflip - flipping...`);
    return undefined;
}

async function cancelFlow(player, id, again) {
    const f = getFlip(id);
    if (!f) return again();
    const yes = await confirm(player, "Cancel coinflip", `Cancel your ${fmtMoney(f.amount)} coinflip and get the stake back?`, "Cancel it", "Keep it");
    if (yes) {
        const r = cancelFlip(player, id);
        if (!r.ok) err(player, r.error);
        else ok(player, `Coinflip cancelled - ${fmtMoney(f.amount)} refunded.`);
    }
    return again();
}
