import { Store } from "../core/db.js";
import { command } from "../core/cmd.js";
import { ok } from "../core/ui.js";
import { duration } from "../core/util.js";

// Temporary personal sell multiplier, stacking with the player's rank multiplier. The expiry is a
// wall-clock timestamp, NOT system.currentTick: that counter restarts at 0 every time the world
// loads, so a tick-based expiry in the future would come back to life after every restart and a
// one-hour booster would effectively last forever. Rows written by that older build carry
// `expiresTick` and are treated as already expired.
const store = new Store("eco_boosters", () => ({}));
const MAX_MULTIPLIER = 100;

function entry(player) {
    const e = store.data[player.id];
    if (!e || typeof e.expiresAt !== "number" || !Number.isFinite(e.expiresAt)) return undefined;
    return e.expiresAt > Date.now() ? e : undefined;
}

export function getBoosterMultiplier(player) {
    const e = entry(player);
    if (!e) return 1;
    // A corrupt or hand-edited row must not be able to turn a sale into NaN or infinite money.
    const m = Number(e.multiplier);
    if (!Number.isFinite(m) || m <= 0) return 1;
    return Math.min(MAX_MULTIPLIER, m);
}

// Seconds left, or 0 when no booster is active.
export function getBoosterSeconds(player) {
    const e = entry(player);
    if (!e) return 0;
    return Math.max(0, Math.ceil((e.expiresAt - Date.now()) / 1000));
}

export function setBooster(player, multiplier, minutes) {
    store.data[player.id] = {
        multiplier: Math.min(MAX_MULTIPLIER, Math.max(0.01, multiplier)),
        expiresAt: Date.now() + minutes * 60000,
    };
    pruneExpired();
    store.save();
}

// Rows are keyed by player id and nothing ever removed them, so the document grew by one entry
// per player per booster for the life of the world. Expired rows carry no information.
export function pruneExpired() {
    const now = Date.now();
    let removed = 0;
    for (const [id, e] of Object.entries(store.data)) {
        if (typeof e?.expiresAt === "number" && e.expiresAt > now) continue;
        delete store.data[id];
        removed++;
    }
    return removed;
}

command(
    {
        name: "booster",
        description: "Give a player a temporary sell multiplier",
        permission: "admin",
        console: true,
        params: [
            { name: "player", type: "player" },
            { name: "multiplier", type: "float" },
            { name: "minutes", type: "int" },
        ],
    },
    (ctx, players, multiplier, minutes) => {
        const target = players[0];
        if (!target) return ctx.fail("Player not found (they must be online).");
        if (!Number.isFinite(multiplier) || !Number.isFinite(minutes)) return ctx.fail("Multiplier and minutes must be numbers.");
        if (!(multiplier > 0) || !(minutes > 0)) return ctx.fail("Multiplier and minutes must be positive.");
        if (multiplier > MAX_MULTIPLIER) return ctx.fail(`The largest booster is ${MAX_MULTIPLIER}x.`);
        setBooster(target, multiplier, minutes);
        ok(target, `You got a §e${multiplier}x§r sell booster for ${duration(minutes * 60)}!`);
        ctx.reply(`Gave ${target.name} a ${multiplier}x booster for ${minutes}m.`);
    },
);

/** /reset (eco/reset.js): the player's booster ends, running or not. */
export function clearBooster(playerId) {
    if (!Object.prototype.hasOwnProperty.call(store.data, playerId)) return false;
    delete store.data[playerId];
    store.save();
    return true;
}
