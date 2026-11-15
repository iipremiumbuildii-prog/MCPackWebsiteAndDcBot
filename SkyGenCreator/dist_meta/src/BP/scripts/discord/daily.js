// discord/daily.js - a free crate key every day for players whose Minecraft account is linked to
// Discord (links.js). Once per day, where a day is the SERVER's local date: given a few seconds after
// the join (after the join's own messages), or the first time they are online and linked that day -
// so at midnight everyone online gets the new day's key within a few seconds.
//
// The day they last got it is kept ON the player (getPlayerData), not on the link, so unlinking and
// linking another Discord account the same day cannot claim twice. Unlinked players get nothing.
// The keys are the crate's real key items (crates/keys.js); what does not fit drops at their feet,
// kept (give.js giveKeysKept). Settings: Discord Link > Settings (on/off, which crate, 1-10 keys).
// With no crate in the world the feature idles and the admin screens say so.
import { system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { sound } from "../core/ui.js";
import { commas } from "../core/util.js";
import { getCrate, keyName, listCrates, plainName } from "../crates/store.js";
import { now } from "./bridge.js";
import { dset } from "./config.js";
import { JOIN_DELAY_TICKS } from "./deliver.js";
import { giveKeysKept } from "./give.js";
import { linkOf } from "./links.js";

export const DAILY_DATA = "discordDaily"; // per player: "YYYY-MM-DD" of the last daily key
export const DAILY_KEYS_MAX = 10;

const joinedAt = new Map(); // player id -> tick of their join (the sweep leaves them to the join timer)

const pad = (n) => String(n).padStart(2, "0");

/** The server's local date, "YYYY-MM-DD". */
export function today(ms = now()) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The crate the daily key opens: the one picked in Settings, else one named "...daily...", else the first. */
export function dailyCrate() {
    const picked = dset().dailyCrate;
    const crate = picked ? getCrate(picked) : undefined;
    if (crate) return crate;
    const all = listCrates();
    return all.find((c) => plainName(c).toLowerCase().includes("daily")) ?? all[0];
}

/** How many keys a day (1-10). */
export function dailyKeyCount() {
    const n = Math.floor(Number(dset().dailyKeys));
    return Number.isFinite(n) ? Math.min(DAILY_KEYS_MAX, Math.max(1, n)) : 1;
}

/** True when linking would earn a key today: switched on and a crate exists. */
export function dailyActive() {
    return dset().dailyKey === true && !!dailyCrate();
}

/** One line for the admin screens. */
export function dailyStatusLine() {
    if (dset().dailyKey !== true) return "§7Daily key for linked players: §coff";
    const crate = dailyCrate();
    if (!crate) return "§7Daily key for linked players: §eidle§7 - there are no crates yet (Admin > Rewards & Events > Crates)";
    return `§7Daily key for linked players: §aon§7 - §f${commas(dailyKeyCount())}x ${keyName(crate)}§7 a day`;
}

export function lastDaily(player) {
    const v = getPlayerData(player, DAILY_DATA, "");
    return typeof v === "string" ? v : "";
}

/**
 * Today's keys for this online player, if they are due. -> { ok: true, what, dropped } or
 * { ok: false, why: "off" | "unlinked" | "no crate" | "claimed" }.
 */
export function claimDaily(player) {
    if (!player?.isValid) return { ok: false, why: "gone" };
    if (dset().dailyKey !== true) return { ok: false, why: "off" };
    if (!linkOf(player.id)) return { ok: false, why: "unlinked" };
    const crate = dailyCrate();
    if (!crate) return { ok: false, why: "no crate" };
    const day = today();
    if (lastDaily(player) === day) return { ok: false, why: "claimed" };
    setPlayerData(player, DAILY_DATA, day); // marked first: whatever happens next, never twice a day
    const n = dailyKeyCount();
    const dropped = giveKeysKept(player, crate, n);
    const what = `${commas(n)}x ${keyName(crate)}`;
    try {
        player.sendMessage(`§b[Discord]§r §7Daily Discord reward: §f${what}§7 - thanks for linking!`);
        if (dropped > 0) {
            player.sendMessage(`§e${commas(dropped)} key${dropped === 1 ? "" : "s"} didn't fit and dropped at your feet (inventory full) - pick them up!`);
        }
        sound(player, "random.levelup");
    } catch (e) {
        warnThrottled("discord.daily.tell", e);
    }
    return { ok: true, what, dropped };
}

/** On join: after the join's own messages (kit, resets, deliveries). */
export function dailySoon(player) {
    joinedAt.set(player.id, system.currentTick);
    system.runTimeout(() => {
        joinedAt.delete(player.id);
        try {
            claimDaily(player);
        } catch (e) {
            warnThrottled("discord.daily", e);
        }
    }, JOIN_DELAY_TICKS + 5);
}

/** Every few seconds: a new day (midnight), a fresh link, a setting switched on. */
export function sweepDaily() {
    if (dset().dailyKey !== true) return;
    const t = system.currentTick;
    for (const p of world.getAllPlayers()) {
        if (t - (joinedAt.get(p.id) ?? -Infinity) <= JOIN_DELAY_TICKS + 5) continue;
        claimDaily(p);
    }
}

/** Reset part: the player may get today's keys again. */
export function forgetDaily(player) {
    setPlayerData(player, DAILY_DATA, undefined);
}
