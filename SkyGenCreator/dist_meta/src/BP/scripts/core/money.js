import { world } from "@minecraft/server";
import { every, warnThrottled } from "./events.js";
import { settings } from "./settings.js";
import { getStat, setBoardValue, setStat } from "./stats.js";
import { floorMoney, MONEY_LIMIT, moneyNum, roundMoney, toCents } from "./util.js";

// Money has CENTS: a balance is a plain number of dollars that is always a whole number of cents
// (see core/util.js - roundMoney, parseAmount, moneyNum). Every amount entering a balance is snapped
// to the nearest cent, so 64 x $0.05 is exactly $3.20 and never 3.2000000000000002.
// Balances live in a player dynamic property as a plain number, so they are not capped at the
// scoreboard's 2,147,483,647. The scoreboard objective (settings.moneyObjective) mirrors the
// balance so command blocks, holograms and other add-ons can read it - as WHOLE dollars (a score is
// an integer): $12.99 shows as 12 there, the cents stay in the balance.
const BAL = "sg:bal";
const INT_MAX = 2147483647;
// Cents stay exact while balance x 100 is below 2^53 ($90 trillion). Everything that enters the
// economy is clamped to that.
export const MAX_MONEY = MONEY_LIMIT;
export { floorMoney, roundMoney, toCents };
const mirrored = new Map(); // player.id -> last score this pack wrote

// Money arrives from slider values, typed text, other modules' rewards and outside scoreboard
// edits, so every entry point funnels through here: NaN, Infinity, "1e400", negatives and
// fractions of a cent can otherwise all be written straight into a balance and never recovered.
export function isValidAmount(amount) {
    return typeof amount === "number" && Number.isFinite(amount);
}

function sanitize(amount) {
    if (!isValidAmount(amount)) return undefined;
    return Math.min(MAX_MONEY, Math.max(0, roundMoney(amount)));
}

export function getMoney(player) {
    const v = player.getDynamicProperty(BAL);
    // A balance written by an older build (or a corrupted property) must not poison arithmetic.
    // Whole-dollar balances from before cents read back unchanged.
    return typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_MONEY, Math.max(0, roundMoney(v))) : 0;
}

// --- balance-change hook (added for server/audit.js; additive - nothing above relies on it) ------
// listener({ player, before, after, reason }) runs after every setMoney() that actually changed a
// balance (addMoney/takeMoney both end in setMoney). `reason` is what the caller passed to
// setMoney(), else the label of the innermost withMoneyReason() around the call, else undefined -
// callers never HAVE to give one. A throwing listener is logged and skipped: watching the economy
// must never be able to make a payment fail.
const moneyListeners = [];
let reasonContext;

export function onMoneyChange(listener) {
    if (typeof listener === "function") moneyListeners.push(listener);
}

// Label every balance change made inside fn(), e.g. withMoneyReason("sell", () => addMoney(p, n)).
export function withMoneyReason(reason, fn) {
    const outer = reasonContext;
    reasonContext = reason;
    try {
        return fn();
    } finally {
        reasonContext = outer;
    }
}

function notifyMoney(player, before, after, reason) {
    for (const fn of moneyListeners) {
        try {
            fn({ player, before, after, reason });
        } catch (e) {
            warnThrottled("money.onMoneyChange", e);
        }
    }
}

// Returns the balance actually stored. A nonsense amount changes nothing and is logged.
// `reason` is optional and only reaches onMoneyChange listeners.
export function setMoney(player, amount, reason) {
    const value = sanitize(amount);
    if (value === undefined) {
        console.warn(`[SkyGen] refused to set ${player?.name}'s balance to ${amount}`);
        return getMoney(player);
    }
    // Only read the old balance when somebody is listening (one extra property read).
    const before = moneyListeners.length ? getMoney(player) : undefined;
    player.setDynamicProperty(BAL, value);
    setBoardValue(player, "money", value);
    if (before !== undefined && before !== value) notifyMoney(player, before, value, reason ?? reasonContext);
    return value;
}

export function addMoney(player, amount, countAsEarned = true) {
    if (!isValidAmount(amount)) {
        console.warn(`[SkyGen] refused to add ${amount} to ${player?.name}'s balance`);
        return getMoney(player);
    }
    const delta = roundMoney(amount);
    // The stat is summed in cents too, or thousands of $0.05 sales would drift into float noise.
    if (delta > 0 && countAsEarned) setStat(player, "earned", roundMoney((Number(getStat(player, "earned")) || 0) + delta));
    return setMoney(player, getMoney(player) + delta);
}

// Returns false (and changes nothing) when the player cannot afford it. A price is charged to the
// nearest cent ($12.405 costs $12.41).
export function takeMoney(player, amount) {
    if (!isValidAmount(amount) || amount < 0) return false;
    const cost = roundMoney(amount);
    const bal = getMoney(player);
    if (bal < cost) return false;
    setMoney(player, bal - cost);
    return true;
}

export function canAfford(player, amount) {
    return isValidAmount(amount) && getMoney(player) >= roundMoney(amount);
}

// How many of something priced `price` a balance covers, counted in whole cents: $24.80 buys two
// $12.40 eggs (in floats 24.8 / 12.4 can land just under 2 and floor to 1).
export function affordCount(balance, price) {
    const p = toCents(price);
    const b = toCents(balance);
    return p > 0 && b > 0 ? Math.floor(b / p) : 0;
}

// "$1,250" for whole dollars, "$1,250.50" / "$0.05" with cents (always two digits), "$3.42M" from a
// million up. Whole amounts deliberately show no ".00": every price and balance from before cents
// reads exactly as it did, and a cent part only appears when there is one.
export function fmtMoney(amount) {
    return settings().currency + moneyNum(amount);
}

function objective() {
    const id = settings().moneyObjective;
    if (!id || settings().moneyMirror === "off") return undefined;
    // Re-created on the spot if something removed it, so the mirror heals itself.
    return world.scoreboard.getObjective(id) ?? world.scoreboard.addObjective(id, "Money");
}

function readScore(obj, player) {
    try {
        return obj.getScore(player);
    } catch {
        return undefined; // no scoreboard identity yet
    }
}

// Reading outside score edits back as deposits/withdrawals is useful (command blocks and older
// add-ons can pay players with /scoreboard) but it is also the single most dangerous thing in the
// economy: the day another add-on, a map reset or a stray `/scoreboard players set @a sg_money 0`
// touches the objective, every balance on the server follows it down. There is no way to tell that
// apart from a legitimate withdrawal, so two-way is opt-in and "write" is the default.
function applyOutsideChange(player, score, last) {
    const delta = score - last;
    if (delta === 0) return;
    setMoney(player, getMoney(player) + delta, "scoreboard edit"); // reason: for the audit log only
}

function syncPlayer(obj, player, twoWay) {
    const last = mirrored.get(player.id);
    const score = readScore(obj, player);
    if (twoWay && last !== undefined && score !== undefined) applyOutsideChange(player, score, last);
    // A score must be an integer: whole dollars, rounded DOWN ($12.99 -> 12), so a command block
    // testing sg_money=13.. never sees money that is not there.
    const target = Math.min(INT_MAX, Math.max(0, Math.floor(getMoney(player))));
    if (score !== target) obj.setScore(player, target);
    mirrored.set(player.id, target);
}

export function initMoney() {
    world.afterEvents.playerSpawn.subscribe((ev) => {
        if (!ev.initialSpawn) return;
        // no stored balance at all means this player has never joined before
        if (ev.player.getDynamicProperty(BAL) === undefined) setMoney(ev.player, settings().startingBalance, "starting balance");
    });

    world.afterEvents.playerLeave.subscribe((ev) => mirrored.delete(ev.playerId));

    every(20, "money.mirror", () => {
        const obj = objective();
        if (!obj) return;
        const twoWay = settings().moneyMirror === "two-way";
        for (const player of world.getAllPlayers()) syncPlayer(obj, player, twoWay);
    });
}
