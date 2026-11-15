// plots/upgrade_plot.js — the money and bookkeeping side of "Upgrade Plot" (the plot menu). The
// blocks are upgrade_build.js's: buildUpgradeRing() grows the ground by one ring and returns the
// wider build area. Only on { ok: true } is the region grown and the new width and level written
// to the plot's manifest, so they travel with the save.
//
// ONE upgrade (requestUpgrade) is built at once and charged after its ring is built.
//
// A BATCH (requestUpgrades: "Max affordable", or a chosen number): the balance is checked for the
// TOTAL - the sum of every level's own price - and charged ONCE, then the rings are built one a
// tick as a plots job (jobs.js), so the space is busy (no second upgrade, save or move starts)
// until the batch ends. Each ring is bookkept the moment it is built (level, region, manifest). A
// ring that cannot be built (unloaded chunks, an error) ends the batch there and exactly the levels
// not built are refunded; a ring that failed half-way gets the deny ring of the level the plot IS
// at laid again, so level, region and deny ring always agree. The batch never reads the Player
// after the charge (its name is kept): the owner may leave, or relog as a new Player object.
//
// checkUpgrades() is every refusal but the chunks one, so the menu can refuse BEFORE it takes a
// far owner to their plot.
//
// The LEDGER (a world Store) holds the price of every level of a running batch that is not built
// yet, from the charge to the end: a restart mid-batch refunds those (initUpgrades), and a refund
// for a player who is offline waits for their next join (payOwedRefunds). An entry leaves the
// ledger (flushed) before its money is handed over: never paid twice. A Money reset (/reset)
// drops what is owed to that player and what a batch they pay for would refund.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { addMoney, fmtMoney, getMoney, onMoneyChange, roundMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { info as tell } from "../core/ui.js";
import { CELL, isCellSlot, validArea } from "./cells.js";
import { busyFor, dimensionOf, isBusy, queueJob, slotLoaded } from "./jobs.js";
import { displayName, isPlotOwner, ownerNameOf, plotKeyOf } from "./keys.js";
import { ensureManifest, flushSaves } from "./saves.js";
import { buildUpgradeRing, layDenyRing, nextUpgrade, upgradeCost } from "./upgrade_build.js";
import { setBuildArea, slotOf, touch } from "./plots.js";

const BUSY = "Your plot is busy — try again in a moment.";
const FAR = "You are too far from your plot for the game to build its new edge.";
const CHANGED = "Your plot changed since you chose. Open Upgrade Plot again.";
const RESTART = "restart"; // why a refund is owed: a restart stopped the batch (else: not built)

// open: plot key -> { p: payer id, n: payer name, costs: [price of each level not built yet] }
// owed: player id -> { n: name, amt, why? } (refunds for players who were offline)
const ledger = new Store("plotupgrades", () => ({ open: {}, owed: {} }));

function book() {
    const d = ledger.data;
    d.open ??= {};
    d.owed ??= {};
    return d;
}

function fail(error) {
    return { ok: false, error };
}

// Refused only because the plot's chunks are not loaded: the menu takes the owner there (plots/nearplot.js).
const farFail = () => ({ ...fail(FAR), far: true });

const plural = (n) => `${n} upgrade${n === 1 ? "" : "s"}`;
const backNote = (amt, why) =>
    `${fmtMoney(amt)} is back in your balance: ${why === RESTART ? "plot upgrades a restart stopped" : "plot upgrades that could not be built"}.`;

/**
 * Every upgrade still possible from this build area ({ min, max }; x and z are used) at this
 * level, in order: [{ level (reached), cost, w, d }] - the same sums buildUpgradeRing makes.
 */
export function upgradePath(box, level = 0) {
    const out = [];
    let r = { min: { x: box.min.x, z: box.min.z }, max: { x: box.max.x, z: box.max.z } };
    for (let i = 0; i < CELL; i++) {
        const u = nextUpgrade(r);
        if (!u?.ring) break;
        r = { min: { x: r.min.x - u.ring, z: r.min.z - u.ring }, max: { x: r.max.x + u.ring, z: r.max.z + u.ring } };
        out.push({ level: level + i + 1, cost: upgradeCost(level + i), w: u.nextW, d: u.nextD });
    }
    return out;
}

function sumOf(costs) {
    let t = 0;
    for (const c of costs) t = roundMoney(t + c);
    return t;
}

/** The total price of the first `n` upgrades of a path (each level at its own price). */
export function batchCost(steps, n) {
    return sumOf(steps.slice(0, Math.max(0, n)).map((s) => s.cost));
}

/** How many upgrades of a path in a row this balance covers. */
export function affordableUpgrades(steps, balance) {
    let total = 0;
    let n = 0;
    for (const s of steps) {
        total = roundMoney(total + s.cost);
        if (total > balance) break;
        n++;
    }
    return n;
}

/**
 * Where this player's plot stands on upgrades: { key, slot, level, width, depth, next, left, cost,
 * steps, balance, afford } | { error } (not the owner, not placed, legacy). `steps` is every
 * upgrade still possible (upgradePath), `left` how many, `afford` how many the balance covers.
 */
export function upgradeInfo(player) {
    const key = plotKeyOf(player.id);
    if (!isPlotOwner(player.id, key)) return { error: `Only the team owner (§f${ownerNameOf(key)}§c) can upgrade the plot.` };
    const slot = slotOf(key);
    if (!slot) return { error: "Place your plot in a space first (TP to Plot or Claim a Plot)." };
    if (!isCellSlot(slot)) return { error: "This space is too close to another one to grow. Ask an admin to lay the spaces out again." };
    const level = slot.level ?? 0;
    const width = slot.max.x - slot.min.x + 1;
    const depth = slot.max.z - slot.min.z + 1;
    const steps = upgradePath(slot, level);
    const balance = getMoney(player);
    return {
        key, slot, level, width, depth, steps, balance,
        next: steps[0]?.w ?? width,
        left: steps.length, // how many more still fit before 64 wide (by the longer side)
        cost: upgradeCost(level),
        afford: affordableUpgrades(steps, balance),
    };
}

function busy(key, slot) {
    return busyFor(key) || isBusy(slot.id) || !!slot.reserved || !!slot.pending || !!book().open[key];
}

/**
 * Would `count` upgrades be refused right now? Every check a request makes except the plot's chunks
 * being loaded (a far owner is taken there first - so the menu asks this BEFORE moving them).
 * `expect.level`: refuse if the plot is no longer at the level the player was shown.
 * -> { ok: true, info, n, costs, total } | { ok: false, error }
 */
export function checkUpgrades(player, count = 1, expect = {}) {
    const info = upgradeInfo(player);
    if (info.error) return fail(info.error);
    const { key, slot, level, steps, balance } = info;
    const n = Number(count);
    if (!steps.length) return fail(`Your plot is already as big as it can get (${CELL}x${CELL}).`);
    if (!Number.isInteger(n) || n < 1) return fail("Choose how many upgrades to buy: 1 or more.");
    if (n > steps.length) return fail(`Only ${plural(steps.length)} more fit: ${CELL}x${CELL} is the most.`);
    if (expect.level !== undefined && expect.level !== level) return fail(CHANGED);
    if (busy(key, slot)) return fail(BUSY);
    const costs = steps.slice(0, n).map((s) => s.cost);
    const total = sumOf(costs);
    if (balance < total) return fail(`${n === 1 ? "The next upgrade costs" : `${plural(n)} cost`} ${fmtMoney(total)} — you have ${fmtMoney(balance)}.`);
    return { ok: true, info, n, costs, total };
}

// The deny ring of the level the plot is at, under its edge: after a ring that failed half-way.
function relayDeny(dim, slot) {
    layDenyRing(dim, { min: slot.min, max: slot.max }, slot.groundY, slot.level ?? 0);
}

/** Build the next ring of this placed plot: -> { ok: true, area } | { ok: false, error }. Nothing bookkept. */
function buildRing(slot) {
    const dim = dimensionOf(slot);
    if (!dim) return fail("That plot's dimension is not available.");
    let res;
    try {
        res = buildUpgradeRing(dim, { min: { ...slot.min }, max: { ...slot.max } }, slot.groundY, slot.level ?? 0);
    } catch (e) {
        res = { ok: false, error: `The new ground could not be finished (${e}).`, partial: true };
    }
    if (!res?.ok) {
        if (res?.partial) relayDeny(dim, slot);
        return fail(res?.error ?? "The plot could not be upgraded.");
    }
    const area = validArea({
        x0: res.box.min.x - slot.cell.x,
        z0: res.box.min.z - slot.cell.z,
        w: res.box.max.x - res.box.min.x + 1,
        d: res.box.max.z - res.box.min.z + 1,
    });
    // The ring is built; a box outside the cell would be a builder bug - keep the old region then.
    if (!area || area.w < slot.max.x - slot.min.x + 1) {
        relayDeny(dim, slot);
        return fail("The new build area did not fit the plot's cell.");
    }
    return { ok: true, area };
}

/** The ring is built and paid for: grow the region and write the new width and level to the save. */
function applyRing(slot, key, name, area, level) {
    setBuildArea(slot, area, level + 1);
    slot.dirty = true; // the new ground is worth saving
    touch();
    const m = ensureManifest(key, displayName(key, name));
    m.area = { ...area };
    m.level = level + 1;
    flushSaves();
}

/**
 * Grow the owner's plot by one ring. `expect.level` as checkUpgrades.
 * -> { ok, level, width, depth, cost } | { ok: false, error }
 */
export function requestUpgrade(player, expect = {}) {
    const can = checkUpgrades(player, 1, expect);
    if (!can.ok) return can;
    const { key, slot, level } = can.info;
    const cost = can.total;
    if (!slotLoaded(slot)) return farFail();
    // One ring wider and the whole plot's ground 1 deeper (level -> level + 1).
    const res = buildRing(slot);
    if (!res.ok) return fail(res.error);
    if (!withMoneyReason("plot upgrade", () => takeMoney(player, cost))) return fail(`The next upgrade costs ${fmtMoney(cost)}.`);
    applyRing(slot, key, player.name, res.area, level);
    return { ok: true, level: level + 1, width: res.area.w, depth: res.area.d, cost };
}

/**
 * Buy `count` upgrades at once: the total is checked and charged once, then one ring a tick is
 * built as a plots job. `done(out)` gets { ok, built, asked, refunded, level, w, d, error? } -
 * ok only when every ring was built; `refunded` is what came back for the ones that were not.
 * `expect.level` as checkUpgrades. -> { ok, count, total, from: { w, d }, to: { w, d } } |
 * { ok: false, error } with nothing charged.
 */
export function requestUpgrades(player, count, done, expect = {}) {
    const can = checkUpgrades(player, count, expect);
    if (!can.ok) return can;
    const { info, n, costs, total } = can;
    const { key, slot, level, steps } = info;
    if (!slotLoaded(slot)) return farFail();
    if (!dimensionOf(slot)) return fail("That plot's dimension is not available.");
    if (!withMoneyReason("plot upgrade", () => takeMoney(player, total))) return fail(`${plural(n)} cost ${fmtMoney(total)}.`);
    // Read now, while they are here: Player.name throws once they have left, and the batch's first
    // step may run after that.
    const name = player.name;
    book().open[key] = { p: player.id, n: name, costs };
    ledger.flush();
    const queued = queueJob("plots.job.upgrade", slot, key, batchSteps(player, name, key, slot, n, level), done);
    if (!queued.ok) {
        settle(key, player); // cannot happen after the busy check - but never keep money for nothing
        return fail(queued.error);
    }
    return { ok: true, count: n, total, from: { w: info.width, d: info.depth }, to: { w: steps[n - 1].w, d: steps[n - 1].d } };
}

// The batch job: one ring a step (a tick). Every ring is bookkept and struck off the ledger as it
// is built; whatever is left on the ledger at the end is refunded. `player` is only handed on to
// settle(), which checks isValid first; `name` was read at the charge.
function* batchSteps(player, name, key, slot, count, from) {
    let built = 0;
    let error;
    let refunded = 0;
    try {
        while (built < count) {
            if (built > 0) yield;
            const level = slot.level ?? 0;
            if (slot.ownerId !== key || level !== from + built) {
                error = "Your plot moved or changed while it was being upgraded.";
                break;
            }
            const res = buildRing(slot);
            if (!res.ok) {
                error = res.error;
                break;
            }
            applyRing(slot, key, name, res.area, level);
            built++;
            book().open[key]?.costs.shift(); // built and paid for
            ledger.flush();
        }
    } catch (e) {
        error = `${e}`;
    } finally {
        refunded = settle(key, player);
    }
    const w = slot.max.x - slot.min.x + 1;
    const d = slot.max.z - slot.min.z + 1;
    return { ok: built === count, built, asked: count, refunded, level: slot.level ?? 0, w, d, error };
}

/** End a batch: its unbuilt levels leave the ledger and are refunded. -> the amount refunded. */
function settle(key, player, why) {
    const d = book();
    const open = d.open[key];
    if (!open) return 0;
    delete d.open[key];
    const amount = sumOf(open.costs ?? []);
    refund(open.p, open.n, amount, player, why);
    return amount;
}

// Paid to whoever is online with that id (a relog is a new Player object), else owed until their
// next join. A batch's own refund is told by its done callback; a restart's is told here.
function refund(pid, name, amount, player, why) {
    if (!(amount > 0)) return ledger.flush();
    const online = player?.isValid && player.id === pid ? player : world.getAllPlayers().find((p) => p.id === pid);
    if (!online) {
        const o = (book().owed[pid] ??= { n: name, amt: 0, why });
        if (o.why !== why) delete o.why; // mixed: "could not be built" is true of both
        o.amt = roundMoney(o.amt + amount);
        return ledger.flush();
    }
    ledger.flush(); // out of the ledger before the money is handed over
    withMoneyReason("plot upgrade refund", () => addMoney(online, amount, false));
    if (why === RESTART) tell(online, backNote(amount, why));
}

/** A player joins: refunds for upgrades that could not be built (or a restart stopped) while they were away. */
export function payOwedRefunds(player) {
    const d = book();
    const o = d.owed[player.id];
    if (!o) return;
    delete d.owed[player.id];
    ledger.flush();
    if (!(o.amt > 0)) return;
    withMoneyReason("plot upgrade refund", () => addMoney(player, o.amt, false));
    tell(player, backNote(o.amt, o.why));
}

/** Plots init: a batch a restart cut short refunds the levels it had not built yet. */
export function initUpgrades() {
    for (const key of Object.keys(book().open)) settle(key, undefined, RESTART);
}

/**
 * A Money reset: what is owed to this player from before it is dropped (like the eggs owed to a
 * reset player, plots/reset.js), and a batch they pay for keeps building but refunds nothing.
 * -> true when anything was dropped.
 */
export function forgetUpgradeRefunds(playerId) {
    const d = book();
    let changed = playerId in d.owed;
    delete d.owed[playerId];
    for (const open of Object.values(d.open)) {
        if (open?.p !== playerId || !open.costs?.length) continue;
        open.costs = [];
        changed = true;
    }
    if (changed) ledger.flush();
    return changed;
}

// core/reset.js's Money part sets the balance with the reason "reset" - at once for an online
// player, at their next spawn (before payOwedRefunds runs) for an offline one. onMoneyChange only
// fires when the balance actually changes.
onMoneyChange(({ player, reason }) => {
    if (reason === "reset" && player) forgetUpgradeRefunds(player.id);
});

/** The ledger entry of a running batch (tests, admin tools): { p, n, costs } or undefined. */
export function openBatchOf(key) {
    return book().open[key];
}

/** Money owed to an offline player for unbuilt upgrades (0 when none). */
export function owedRefundOf(playerId) {
    return book().owed[playerId]?.amt ?? 0;
}
