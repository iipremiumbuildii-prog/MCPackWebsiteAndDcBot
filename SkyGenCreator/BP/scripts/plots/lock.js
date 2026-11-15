// plots/lock.js — paid plot CLOSING.
//
// Every plot is OPEN: visitors may walk in, look around and use doors, trapdoors, fence gates,
// buttons and levers (plots/protect.js has the exact rules). The plot's owner (the team owner for
// a team plot) may pay to CLOSE it for 5 minutes to 8 hours: visitors can still walk in and look,
// but every click on a block or entity is refused, and nothing may be shot or thrown from inside
// it. Members, trusted players and admins are never affected. The game has no event that could
// stop a pressure plate being stepped on, or an arrow or wind charge sent in from OUTSIDE the plot
// pressing a button or flipping a door or lever, so the forms say so (LIMITS) instead of promising
// "nothing at all".
//
// The price is steeper for long closes: price(minutes) = pricePerHour x (minutes / 60) ^ steepness,
// rounded to the cent - by default $5,000 an hour and 1.2, so 5 minutes is about $250 and 8 hours
// about $60,600. Both are set in Admin > Plots > Plot closing prices. Closing again while closed
// ADDS time (never more than 8 hours left) and costs the price of the new total minus the price of
// the time still left, so buying 8 hours in small pieces never comes out cheaper than buying it in
// one go. "Open now" reopens early, with no refund.
//
// The closed-until time is wall-clock ms stored with the plot's rules (keys.js closedUntilOf),
// keyed by the plot key: it travels with the plot, is shared by a team, survives a restart, and
// the plot is simply open again once that moment has passed - nothing has to run to reopen it.
//
// PvP (the owner: "pvp will always be on but you still have to pay to close your plot"): an OPEN
// plot is always PvP on, a CLOSED one is no-PvP (the region's pvp flag, so world/protect.js's
// weakness, no combat tag, and protect.js cancels a hit to or from it - keys.js rulesOf, plots.js
// syncPvp). The weakness is on everyone there, the owner and team too. setClosedUntil switches the
// flag at once; plots/runtime.js's one-second sweep turns PvP back on when the time runs out. A
// combat-tagged owner cannot close an open plot (closeDenied), so closing is no way out of a fight.
import { world } from "@minecraft/server";
import { fmtMoney, getMoney, MAX_MONEY, roundMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
// Runtime calls only, like plots/runtime.js: pvp/duels.js sits in an import cycle with combat.js.
import { combatSecondsLeft } from "../world/combat.js";
import { closedUntilOf, displayName, isPlotOwner, isTeamKey, membersOf, ownerNameOf, roleOn, setClosedUntil } from "./keys.js";
import { cfg, inBox, setCfg, slotOf } from "./plots.js";
import { manifestOf } from "./saves.js";

export const STEP_MIN = 5;
export const MAX_MIN = 480; // 8 hours: the most a plot can be closed for, counted from now
export const DEFAULT_PRICE_PER_HOUR = 15000; // the owner: "make the cost per hour 15k"
export const DEFAULT_STEEPNESS = 1.2;
const MIN_STEEP = 1;
const MAX_STEEP = 3;
const EXAMPLES = [5, 30, 60, 120, 240, 480];
const MINUTE = 60000;
// What closing does, and what no script can stop (plots/protect.js has the details).
const CLOSED_RULES = "visitors can still walk in and look, but every click is refused (doors, buttons, levers, containers, gens) and nothing can be shot or thrown from inside.";
// Weakness from a closed plot reaches everyone standing on it, the owner and team too, so this is
// said on its own, after "your team and trusted players are not affected" (which is about clicks).
const CLOSED_PVP = "PvP is off for everyone on it while it is closed, you and your team too: melee does no damage there, not even to mobs. An open plot is always PvP on.";
const LIMITS = "§8The game cannot stop pressure plates, or an arrow or wind charge sent in from outside the plot.";

// ---------------------------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------------------------

/** The admin's closing prices, with the defaults for anything missing or broken. */
export function lockPrices() {
    const c = cfg();
    const pph = c.lockPricePerHour;
    const steep = c.lockSteepness;
    return {
        pricePerHour: typeof pph === "number" && Number.isFinite(pph) && pph >= 0 ? pph : DEFAULT_PRICE_PER_HOUR,
        steepness: typeof steep === "number" && steep >= MIN_STEEP && steep <= MAX_STEEP ? steep : DEFAULT_STEEPNESS,
    };
}

export function setLockPrices(pricePerHour, steepness) {
    if (!Number.isFinite(pricePerHour) || pricePerHour < 0 || pricePerHour > MAX_MONEY) {
        return { ok: false, error: "The price of an hour must be a number of dollars, 0 or more." };
    }
    if (!Number.isFinite(steepness) || steepness < MIN_STEEP || steepness > MAX_STEEP) {
        return { ok: false, error: `The steepness must be between ${MIN_STEEP} and ${MAX_STEEP}.` };
    }
    setCfg("lockPricePerHour", roundMoney(pricePerHour));
    setCfg("lockSteepness", Math.round(steepness * 100) / 100);
    return { ok: true };
}

/** What closing an OPEN plot for `minutes` costs, to the cent. */
export function closePrice(minutes) {
    if (!(minutes > 0)) return 0;
    const { pricePerHour, steepness } = lockPrices();
    return Math.min(MAX_MONEY, roundMoney(pricePerHour * Math.pow(minutes / 60, steepness)));
}

/** "1h 20m", "25m", "8h" - minutes rounded up, so a plot closed for 1h shows 1h, not 59m. */
export function fmtLeft(ms) {
    const total = Math.max(0, Math.ceil(ms / MINUTE));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
}

export function priceTable() {
    return EXAMPLES.map((m) => `${fmtLeft(m * MINUTE)} §f${fmtMoney(closePrice(m))}§7`).join(", ");
}

export function formulaText() {
    const { pricePerHour, steepness } = lockPrices();
    return `§7Price = §f${fmtMoney(pricePerHour)}§7 x (hours) ^ §f${steepness}`;
}

// ---------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------

export function closedLeftMs(key, now = Date.now()) {
    return key ? Math.max(0, closedUntilOf(key) - now) : 0;
}

export function isClosed(key, now = Date.now()) {
    return closedLeftMs(key, now) > 0;
}

/** "§aOpen" or "§cClosed for 1h 20m" - for the settings screen and the info card. */
export function lockStatus(key) {
    const left = closedLeftMs(key);
    return left > 0 ? `§cClosed for ${fmtLeft(left)}` : "§aOpen";
}

/**
 * What closing for `minutes` more would do right now: the minutes actually added (whole 5-minute
 * steps, never past 8 hours left) and their price. `from` is the stored closed-until time the
 * quote was made against, so paying can check nothing changed in between.
 */
export function quoteClose(key, minutes, now = Date.now()) {
    const from = closedUntilOf(key);
    const leftMs = closedLeftMs(key, now);
    const leftMin = leftMs / MINUTE;
    const room = Math.floor((MAX_MIN - leftMin) / STEP_MIN + 1e-9) * STEP_MIN;
    const asked = Math.max(STEP_MIN, Math.round((Number(minutes) || 0) / STEP_MIN) * STEP_MIN);
    const add = Math.min(room, asked);
    if (add < STEP_MIN) {
        return { ok: false, room, error: `It is already closed for ${fmtLeft(leftMs)} - ${fmtLeft(MAX_MIN * MINUTE)} is the most at a time.` };
    }
    const price = roundMoney(closePrice(leftMin + add) - closePrice(leftMin));
    return { ok: true, from, leftMs, add, price, room, capped: add < asked };
}

function noPlotOrNotOwner(player, key) {
    if (!slotOf(key) && !manifestOf(key)) return "You have no plot yet. TP to Plot places one.";
    if (!isPlotOwner(player.id, key)) return `Only the team owner (§f${ownerNameOf(key)}§c) can do that.`;
    return undefined;
}

/** Why this player may not close this plot right now, or undefined. */
export function closeDenied(player, key) {
    const why = noPlotOrNotOwner(player, key);
    if (why) return why;
    if (cfg().visitsEnabled === false) return "Plot visiting is turned off on this server, so nobody can visit your plot anyway.";
    // Closing switches PvP off at once, so it must not end a fight the owner is losing (the combat
    // tag exists to stop exactly that kind of escape). Adding time to a plot that is already
    // closed changes no PvP, so it stays allowed.
    const tagged = isClosed(key) ? 0 : combatSecondsLeft(player);
    if (tagged > 0) return `You are in combat — you can close your plot in §f${tagged}s§c.`;
    return undefined;
}

// Everyone online who uses the plot hears about a change, and so does anyone visiting it now.
function tell(player, key, text, visitorText) {
    const members = new Set(membersOf(key).map((m) => m.id));
    const slot = slotOf(key);
    for (const p of world.getAllPlayers()) {
        if (p.id === player.id) continue;
        if (members.has(p.id)) info(p, text);
        else if (visitorText && slot && p.dimension.id === slot.dim && roleOn(slot, p.id) === "visitor" && inBox(slot, flooredPos(p))) info(p, visitorText);
    }
}

function flooredPos(p) {
    return { x: Math.floor(p.location.x), y: Math.floor(p.location.y), z: Math.floor(p.location.z) };
}

/**
 * Pay to close (or keep closed for longer). `quote` is what the confirm showed. It is priced again
 * here, from the time left NOW: time spent on the confirm (even past the moment the old closing
 * ran out) only makes the same minutes cheaper, because the curve is steeper the more is left, so
 * the player pays the lower of the two and never more than the confirm said. If someone changed
 * the plot's closing meanwhile, nothing is charged and the player is asked to try again.
 */
export function closePlot(player, key, minutes, quote) {
    const denied = closeDenied(player, key);
    if (denied) return { ok: false, error: denied };
    if (quote && !quote.ok) return quote;
    const now = Date.now();
    const changed = { ok: false, error: "The plot's closing changed while you were choosing. Try again." };
    if (quote && closedUntilOf(key) !== quote.from) return changed;
    const q = quoteClose(key, quote ? quote.add : minutes, now);
    if (!q.ok) return q;
    if (quote && q.add !== quote.add) return changed;
    const price = quote ? Math.min(quote.price, q.price) : q.price;
    const until = Math.max(now, q.from) + q.add * MINUTE;
    if (until - now > MAX_MIN * MINUTE + 1000) return { ok: false, error: `${fmtLeft(MAX_MIN * MINUTE)} is the most a plot can be closed for.` };
    const paid = withMoneyReason("plot closing", () => takeMoney(player, price));
    if (!paid) {
        return { ok: false, error: `You need ${fmtMoney(price)} to close it for ${fmtLeft(q.add * MINUTE)} - you have ${fmtMoney(getMoney(player))}.` };
    }
    setClosedUntil(key, until);
    const left = fmtLeft(until - now);
    const name = displayName(key);
    tell(
        player,
        key,
        `§f${player.name}§7 closed ${isTeamKey(key) ? "the team plot" : "the plot"} to visitors: closed for §f${left}§7.`,
        `§f${name}§7's plot is now closed for §f${left}§7: visitors can look, but not touch.`,
    );
    return { ok: true, add: q.add, price, left };
}

/** Open it again before the time runs out. Nothing is refunded. */
export function openNow(player, key) {
    const why = noPlotOrNotOwner(player, key);
    if (why) return { ok: false, error: why };
    if (!isClosed(key)) return { ok: false, error: "Your plot is already open to visitors." };
    setClosedUntil(key, 0);
    tell(player, key, `§f${player.name}§7 opened ${isTeamKey(key) ? "the team plot" : "the plot"} to visitors again.`);
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Forms: Plot Settings > Close Plot (owner), Admin > Plots > Plot closing prices
// ---------------------------------------------------------------------------------------------

export async function openClosePlot(player, key, back) {
    const denied = closeDenied(player, key);
    if (denied) {
        err(player, denied);
        return back();
    }
    const probe = quoteClose(key, STEP_MIN);
    if (!probe.ok) {
        err(player, probe.error);
        return back();
    }
    const leftMs = closedLeftMs(key);
    const room = probe.room;
    const intro = leftMs
        ? `§7Closed for §f${fmtLeft(leftMs)}§7 now. More time costs the price of the new total minus the price of the time left (${fmtLeft(MAX_MIN * MINUTE)} at most).`
        : `§7While it is closed, ${CLOSED_RULES} Your team and trusted players can still use everything. ${CLOSED_PVP}\n${LIMITS}`;
    const res = await modal(player, {
        title: leftMs ? "Add Closing Time" : "Close Plot",
        fields: [
            {
                key: "minutes",
                type: "slider",
                label: `${intro}\n${formulaText()}\n§7${priceTable()}\n\n§fMinutes to ${leftMs ? "add" : "close"} (steps of ${STEP_MIN})`,
                min: STEP_MIN,
                max: room,
                step: STEP_MIN,
                value: Math.min(60, room),
            },
        ],
    });
    if (!res) return back();
    const q = quoteClose(key, res.minutes);
    if (!q.ok) {
        err(player, q.error);
        return back();
    }
    const yes = await confirm(
        player,
        leftMs ? "Add closing time?" : "Close your plot?",
        `§7Close it to visitors for §f${fmtLeft(q.add * MINUTE)}§7${leftMs ? " more" : ""}${q.capped ? ` (the most you can add: ${fmtLeft(MAX_MIN * MINUTE)} in all)` : ""}.\n` +
            `§7Price: §f${fmtMoney(q.price)}\n§7You have: §f${fmtMoney(getMoney(player))}\n` +
            "§8Opening it early gives nothing back.",
        `Pay ${fmtMoney(q.price)}`,
        "Cancel",
    );
    if (!yes) return back();
    const out = closePlot(player, key, q.add, q);
    if (!out.ok) err(player, out.error);
    else ok(player, `Paid ${fmtMoney(out.price)}. Your plot is closed to visitors for ${out.left}.`);
    return back();
}

export async function confirmOpenNow(player, key, back) {
    const why = noPlotOrNotOwner(player, key);
    if (why) {
        err(player, why);
        return back();
    }
    const yes = await confirm(
        player,
        "Open it now?",
        `§7Your plot is closed for §f${fmtLeft(closedLeftMs(key))}§7 more. Opening it now lets visitors use doors, buttons and levers again, and PvP is back on.\n§cThe time left is not refunded.`,
        "Open now",
        "Keep closed",
    );
    if (!yes) return back();
    const res = openNow(player, key);
    if (!res.ok) err(player, res.error);
    else ok(player, "Your plot is open to visitors again.");
    return back();
}

export function openLockPrices(player, back) {
    const again = () => openLockPrices(player, back);
    return menu(player, {
        title: "Plot closing prices",
        body:
            `§7Plots are always open to visitors. Owners may pay to close theirs for 5 minutes to 8 hours: ${CLOSED_RULES} ${CLOSED_PVP}\n${LIMITS}\n` +
            `${formulaText()}\n§7${priceTable()}\n` +
            "§8Steepness 1 = every hour costs the same; higher = long closes cost more per hour.",
        buttons: [
            { text: "Change prices\n§7price of 1h, steepness", run: () => openLockPriceForm(player, again) },
            {
                text: `Reset to defaults\n§7${fmtMoney(DEFAULT_PRICE_PER_HOUR)} an hour, ${DEFAULT_STEEPNESS}`,
                run: () => {
                    setLockPrices(DEFAULT_PRICE_PER_HOUR, DEFAULT_STEEPNESS);
                    ok(player, "Plot closing prices are back to the defaults.");
                    return again();
                },
            },
        ],
        back,
    });
}

async function openLockPriceForm(player, back) {
    const cur = lockPrices();
    const res = await modal(player, {
        title: "Plot closing prices",
        fields: [
            { key: "pph", type: "text", label: "Price of closing a plot for 1 hour", value: String(cur.pricePerHour) },
            {
                key: "steep",
                type: "text",
                label: `Steepness, ${MIN_STEEP} to ${MAX_STEEP}\n§7price = hour price x (hours) ^ steepness`,
                value: String(cur.steepness),
            },
        ],
    });
    if (!res) return back();
    const out = setLockPrices(parseAmount(res.pph), Number(String(res.steep).replace(",", ".")));
    if (!out.ok) err(player, out.error);
    else ok(player, `Closing prices saved: ${priceTable().replace(/§./g, "")}.`);
    return back();
}
