// koth/admin.js - the "King of the Hill & AFK" admin section: the hub, hills (create / edit / rewards
// / delete / who holds them), the KOTH settings and Pulse Dust. AFK zones live in afk_admin.js.
// Every change re-checks requireAdmin() at the moment it is applied, so a form drawn before the
// player was demoted cannot change anything.
import { system } from "@minecraft/server";
import { fmtMoney, MAX_MONEY } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { describeRewards, giveReward } from "../core/rewards.js";
import { editRewards } from "../core/rewards_ui.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { requestTeleport } from "../world/warps.js";
import { openAfkAdmin } from "./afk_admin.js";
import { cleanName, destOf, HILL_RULES, pickArea, protectArea, sizeText, unprotect, useUpWand, whereText } from "./area.js";
import { eventSecondsLeft, forgetHill, isContested, payLeftOf, resetHolder, scheduleActive, setScheduleMode, startKothEvent, stopKothEvent } from "./hills.js";
import { removeHillLabels, syncLabels } from "./labels.js";
import { pulsePrice, setPulsePrice } from "./pulse.js";
import {
    addHill,
    captureSecondsOf,
    clock,
    findHillByName,
    getEvent,
    getHill,
    HILL_DEFAULTS,
    HILL_LIMITS,
    kothCfg,
    KOTH_DEFAULTS,
    listAfkZones,
    listHills,
    overlapName,
    payoutSecondsOf,
    PULSE_DUST,
    removeHill,
    save,
    secs,
    setKothCfg,
} from "./store.js";

export const CROWN = "textures/ui/permissions_op_crown";
export const DUST_ICON = "textures/items/pulse_dust";
const GEAR = "textures/ui/gear";
const MUST_STAY_LABEL =
    "Holder must stay on the hill\n§7On: stepping off (or dying) loses the hill. Off: it stays theirs until someone else " +
    "captures it. Either way they are only paid while standing on it.";

// --- hub ------------------------------------------------------------------------------------------

function scheduleText() {
    if (kothCfg().mode !== "event") return "§aalways on";
    return scheduleActive() ? `§aevent running§7, §f${clock(eventSecondsLeft())}§7 left` : "§eonly during events§7 (none running)";
}

function priceText() {
    const p = pulsePrice();
    return p > 0 ? `§f${fmtMoney(p)}§7 each` : "§cnot sellable§7 (price 0)";
}

export function openKothHub(player, back) {
    const again = () => openKothHub(player, back);
    const hills = listHills();
    const eventMode = kothCfg().mode === "event";
    return menu(player, {
        title: "King of the Hill",
        body:
            `§7King of the Hill: ${scheduleText()}\n` +
            `§7Hills: §f${hills.length}§7 (AFK zones: Rewards & Events)\n` +
            `§7Pulse Dust sells for ${priceText()}.`,
        buttons: [
            { text: `Hills\n§8${hills.length} hill(s) and holders`, icon: CROWN, run: () => openHills(player, again) },
            { text: "KOTH Settings\n§8schedule, idle, payouts", icon: GEAR, run: () => openKothSettings(player, again) },
            eventMode && !getEvent() && { text: "§aStart a KOTH event", run: () => startEventForm(player, again) },
            eventMode && getEvent() && { text: "§cStop the KOTH event", run: () => stopEvent(player, again) },
            { text: "Pulse Dust\n§8its price and source", icon: DUST_ICON, run: () => openPulseDust(player, again) },
        ],
        back,
    });
}

async function startEventForm(player, back) {
    const res = await modal(player, {
        title: "Start a KOTH event",
        fields: [{ key: "minutes", type: "slider", label: "How long, in minutes", min: 5, max: 240, step: 5, value: secs(kothCfg().eventMinutes, 30, 5, 240) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const r = startKothEvent(res.minutes, player.name);
    if (!r.ok) err(player, r.error);
    else ok(player, `King of the Hill is live for ${r.minutes} minutes.`);
    return back();
}

function stopEvent(player, back) {
    if (!requireAdmin(player)) return undefined;
    const r = stopKothEvent();
    if (!r.ok) err(player, r.error);
    else ok(player, "King of the Hill event stopped.");
    return back();
}

// --- hills ----------------------------------------------------------------------------------------

function holderLine(h) {
    if (!h.holder) return "uncaptured";
    return `King: ${h.holder.name}${isContested(h) ? " · contested" : ""}`;
}

export function openHills(player, back) {
    const again = () => openHills(player, back);
    const hills = listHills();
    return menu(player, {
        title: "Hills",
        body: hills.length
            ? "§7Tap a hill to change it. The holder of each is shown under its name."
            : "§7No hills yet. Mark one with the Zone Wand, or stand in the middle of it and pick Around me.",
        buttons: [
            { text: "§aNew hill", icon: "textures/ui/color_plus", run: () => newHill(player, again) },
            ...hills.map((h) => ({ text: `${h.name}\n§r§8${holderLine(h)}`, icon: CROWN, run: () => openHill(player, h.id, again) })),
        ],
        back,
    });
}

function newHill(player, back) {
    return pickArea(player, { what: "hill", radius: [2, 30, 4], back, done: (area) => hillForm(player, area, back) });
}

function timingFields(h) {
    return [
        { key: "capture", type: "slider", label: "Seconds a player (or team) must hold it alone to capture it", min: HILL_LIMITS.capture[0], max: HILL_LIMITS.capture[1], value: captureSecondsOf(h) },
        { key: "payout", type: "slider", label: "Seconds between rewards for the holder", min: HILL_LIMITS.payout[0], max: HILL_LIMITS.payout[1], step: 5, value: payoutSecondsOf(h) },
        { key: "mustStay", type: "toggle", label: MUST_STAY_LABEL, value: h.mustStay !== false },
    ];
}

function timingOf(res) {
    return {
        captureSeconds: secs(res.capture, HILL_DEFAULTS.captureSeconds, HILL_LIMITS.capture[0], HILL_LIMITS.capture[1]),
        payoutSeconds: secs(res.payout, HILL_DEFAULTS.payoutSeconds, HILL_LIMITS.payout[0], HILL_LIMITS.payout[1]),
        mustStay: !!res.mustStay,
    };
}

async function hillForm(player, area, back) {
    const res = await modal(player, {
        title: "New Hill",
        fields: [{ key: "name", type: "text", label: `Hill name §7(${sizeText(area)} blocks)`, placeholder: "Main Hill" }, ...timingFields(HILL_DEFAULTS)],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const made = createHill(player, area, res);
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(
        player,
        `Hill "${made.hill.name}" is live. It is also a PvP-on protected zone "${made.hill.zone}" (no building, explosions ` +
            "or gens) - you can see it under Protected Zones.",
    );
    return openHill(player, made.hill.id, back);
}

/** Make a hill (and its protected zone) from a picked area and the New Hill form's answers. */
export function createHill(player, area, res) {
    const name = cleanName(res.name);
    if (!name) return { ok: false, error: "Give the hill a name." };
    if (findHillByName(name)) return { ok: false, error: `There is already a hill called "${name}".` };
    const box = { dim: area.dimension.id, min: { ...area.min }, max: { ...area.max } };
    const clash = overlapName(box);
    if (clash) return { ok: false, error: `That area overlaps ${clash}. Pick another spot.` };
    const zone = protectArea("koth", name, area, HILL_RULES);
    if (!zone.ok) return { ok: false, error: zone.error };
    useUpWand(player, area);
    const hill = addHill({ name, ...box, zone: zone.name, ...timingOf(res) });
    syncLabels(system.currentTick, true);
    return { ok: true, hill };
}

function openHill(player, id, back) {
    const hill = getHill(id);
    if (!hill) {
        err(player, "That hill no longer exists.");
        return back();
    }
    const again = () => openHill(player, id, back);
    const body = [
        `§7Where: §f${whereText(hill)}§7 (${sizeText(hill)} blocks)`,
        `§7Protected zone: §f${hill.zone ?? "none"}§7 (PvP on, no building)`,
        `§7King: §f${hill.holder ? hill.holder.name : "nobody"}${isContested(hill) ? " §c(contested)" : ""}`,
        `§7Capture: §f${captureSecondsOf(hill)}s§7 · rewards every §f${payoutSecondsOf(hill)}s§7` + (hill.holder ? ` (next in ${clock(payLeftOf(hill))})` : ""),
        `§7Holder must stay on it: §f${hill.mustStay !== false ? "yes" : "no"}`,
        `§7Pays: ${describeRewards(hill.rewards)}`,
    ].join("\n");
    return menu(player, {
        title: hill.name,
        body,
        buttons: [
            { text: "Edit name and timing", icon: GEAR, run: () => editHill(player, id, again) },
            {
                text: "Rewards",
                icon: "textures/items/gold_ingot",
                run: () =>
                    editRewards(player, {
                        title: `${hill.name}: Rewards`,
                        rewards: () => getHill(id)?.rewards ?? [],
                        save(list) {
                            const h = getHill(id);
                            if (!h) return;
                            h.rewards = list;
                            save();
                        },
                        back: again,
                    }),
            },
            hill.holder && { text: "§eTake it from the holder", run: () => clearHolder(player, id, again) },
            { text: "Teleport there", icon: "textures/ui/worldsIcon", run: () => requestTeleport(player, destOf(hill), hill.name) },
            { text: "§cDelete this hill", run: () => deleteHill(player, id, back) },
        ],
        back,
    });
}

function clearHolder(player, id, back) {
    if (!requireAdmin(player)) return undefined;
    const hill = getHill(id);
    if (hill) {
        resetHolder(hill);
        ok(player, `${hill.name} is uncaptured again.`);
    }
    return back();
}

async function editHill(player, id, back) {
    const hill = getHill(id);
    if (!hill) return back();
    const res = await modal(player, {
        title: `${hill.name}: Settings`,
        fields: [{ key: "name", type: "text", label: "Hill name", value: hill.name }, ...timingFields(hill)],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const h = getHill(id);
    if (!h) return back();
    const name = cleanName(res.name);
    const other = findHillByName(name);
    if (!name || (other && other.id !== id)) {
        err(player, name ? `There is already a hill called "${name}".` : "The hill needs a name.");
        return back();
    }
    Object.assign(h, { name, ...timingOf(res) });
    save();
    ok(player, `Saved ${name}.`);
    return back();
}

async function deleteHill(player, id, back) {
    const hill = getHill(id);
    if (!hill) return back();
    const yes = await confirm(player, "Delete Hill", `§7Delete the hill "${hill.name}" and its protected zone "${hill.zone ?? "-"}"?`, "Delete");
    if (!yes) return openHill(player, id, back);
    if (!requireAdmin(player)) return undefined;
    const gone = removeHill(id);
    if (gone) {
        unprotect(gone.zone);
        removeHillLabels(gone);
        forgetHill(gone.id);
        ok(player, `Hill "${gone.name}" deleted.`);
    }
    return openHills(player, back);
}

// --- settings -------------------------------------------------------------------------------------

const MODES = ["always", "event"];

export async function openKothSettings(player, back) {
    const c = kothCfg();
    const res = await modal(player, {
        title: "KOTH Settings",
        fields: [
            { key: "mode", type: "dropdown", label: "When King of the Hill runs", options: ["Always on", "Only during events (/koth start)"], value: Math.max(0, MODES.indexOf(c.mode)) },
            { key: "eventMinutes", type: "slider", label: "Event length when /koth start gives no minutes", min: 5, max: 240, step: 5, value: secs(c.eventMinutes, KOTH_DEFAULTS.eventMinutes, 5, 240) },
            {
                key: "idleSeconds",
                type: "slider",
                label: "Idle limit (seconds): a player who stops looking around cannot capture, contest or be paid",
                min: 30,
                max: 600,
                step: 10,
                value: secs(c.idleSeconds, KOTH_DEFAULTS.idleSeconds, 30, 600),
            },
            {
                key: "teamPaidMax",
                type: "slider",
                label: "Most teammates paid per payout (stops one player's alt accounts multiplying a team's rewards)",
                min: 1,
                max: 10,
                value: secs(c.teamPaidMax, KOTH_DEFAULTS.teamPaidMax, 1, 10),
            },
            { key: "announce", type: "toggle", label: "Tell the server when a hill is captured or contested", value: c.announce !== false },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const mode = MODES[res.mode] ?? "always";
    if (setScheduleMode(mode)) ok(player, "Schedule changed: every hill starts uncaptured again.");
    setKothCfg({
        mode,
        eventMinutes: secs(res.eventMinutes, KOTH_DEFAULTS.eventMinutes, 5, 240),
        idleSeconds: secs(res.idleSeconds, KOTH_DEFAULTS.idleSeconds, 30, 600),
        teamPaidMax: secs(res.teamPaidMax, KOTH_DEFAULTS.teamPaidMax, 1, 10),
        announce: !!res.announce,
    });
    ok(player, "KOTH settings saved.");
    return back();
}

// --- Pulse Dust -----------------------------------------------------------------------------------

export function openPulseDust(player, back) {
    const again = () => openPulseDust(player, back);
    return menu(player, {
        title: "Pulse Dust",
        body:
            "§dPulse Dust§7 is only obtainable from King of the Hill (and from crates or reward lists an admin fills with it). " +
            "It has no recipe and is not in the shop. Players sell it with §f/sell§7 like a gen item.\n\n" +
            `§7Price: ${priceText()}.`,
        buttons: [
            { text: "Change the price", icon: "textures/items/gold_ingot", run: () => changePrice(player, again) },
            { text: "Give me 64 Pulse Dust\n§8for crates or rewards", icon: DUST_ICON, run: () => giveDust(player, again) },
        ],
        back,
    });
}

async function changePrice(player, back) {
    const res = await modal(player, {
        title: "Pulse Dust price",
        fields: [{ key: "price", type: "text", label: "Sell price of one Pulse Dust (e.g. 2500 or 2.5k; 0 = cannot be sold)", value: String(pulsePrice()) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const price = parseAmount(res.price);
    if (!Number.isFinite(price) || price < 0 || price > MAX_MONEY) {
        err(player, `"${res.price}" is not a price.`);
        return back();
    }
    setPulsePrice(price);
    ok(player, price > 0 ? `Pulse Dust now sells for ${fmtMoney(price)} each.` : "Pulse Dust can no longer be sold.");
    return back();
}

function giveDust(player, back) {
    if (!requireAdmin(player)) return undefined;
    if (giveReward(player, { type: "item", item: { typeId: PULSE_DUST, amount: 64 } })) ok(player, "64 Pulse Dust added to your inventory.");
    else err(player, "Pulse Dust is not in this pack's items - reinstall the pack.");
    return back();
}
