// server/boosts.js - timed server events: Double Drops, Sell Boost and Money Rain (online players
// paid every minute). Start one now for N minutes, or put it on a weekly schedule (day + hour on the
// server clock). One of each type can run at once. (Gen Frenzy, "gens respawn faster", was removed
// when gens started respawning instantly; tickEvents drops old Gen Frenzy entries without a word.)
//
// The effects live in the modules that own them, through small hooks this file registers:
//   gens/levels.js setGenEventSource  -> double drops (hand-mined block gens only)
//   eco/sell.js addSellMultiplierSource -> every sale
// Times are wall-clock milliseconds, so an event survives a restart and ends when it said it would.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { addMoney, fmtMoney, withMoneyReason } from "../core/money.js";
import { duration, roundMoney, template } from "../core/util.js";
import { addSellMultiplierSource } from "../eco/sell.js";
import { setGenEventSource } from "../gens/levels.js";
import { clockParts, DAY_NAMES, now } from "./common.js";

export const EVENT_TYPES = {
    drops: { name: "Double Drops", about: "hand-mined gens drop twice", def: 2, fixed: true },
    sell: { name: "Sell Boost", about: "every sale pays more", def: 2, min: 1.1, max: 10 },
    money: { name: "Money Rain", about: "everyone online is paid every minute", def: 100, min: 0.01, max: 1e9 },
};
export const EVENT_IDS = Object.keys(EVENT_TYPES);
export const EVENT_DEFAULTS = {
    tz: 0, // hours added to UTC for the weekly schedule
    startMsg: "§6§l[EVENT]§r §e{event}§7 is live for §f{minutes}m§7 - {about}!",
    endMsg: "§6§l[EVENT]§r §e{event}§7 has ended. Thanks for playing!",
};
const MINUTE = 60000;
const MAX_MINUTES = 10080; // one week

// active:   { [type]: { value, ends (ms), paid (ms, money only), by } }
// schedule: [{ id, on, day 0-6, hour, minute, type, minutes, value }]
// fired:    { [schedule id]: "YYYY-MM-DD" } - the date it last started, so it fires once per day
const store = new Store("server_events", () => ({ active: {}, schedule: [], fired: {}, cfg: {} }));

export function eventsData() {
    return store.data;
}

export function evCfg() {
    return { ...EVENT_DEFAULTS, ...(store.data.cfg ?? {}) };
}

export function setEvCfg(patch) {
    store.data.cfg = { ...(store.data.cfg ?? {}), ...patch };
    store.save();
}

export function normalizeValue(type, value) {
    const t = EVENT_TYPES[type];
    if (!t) return undefined;
    if (t.fixed) return t.def;
    const n = Number(value);
    if (value === undefined || value === "" || !Number.isFinite(n)) return t.def;
    const v = Math.min(t.max, Math.max(t.min, n));
    return type === "money" ? roundMoney(v) : Math.round(v * 100) / 100; // money: to the cent
}

export function describeEvent(type, value) {
    const t = EVENT_TYPES[type];
    if (!t) return type;
    if (type === "money") return `${t.name} ${fmtMoney(value)}/min`;
    if (t.fixed) return t.name;
    return `${t.name} x${value}`;
}

// The value of a running event of this type, or undefined. Checks the clock itself, so an event
// that expired a moment ago stops counting before the next tick gets round to announcing it.
export function eventValue(type) {
    const e = store.data.active[type];
    return e && e.ends > now() ? e.value : undefined;
}

export function activeEvents() {
    const t = now();
    return Object.entries(store.data.active)
        .filter(([, e]) => e.ends > t)
        .map(([type, e]) => ({ type, value: e.value, ends: e.ends, left: Math.ceil((e.ends - t) / 1000) }))
        .sort((a, b) => a.ends - b.ends);
}

function announce(template_, type, value, minutes) {
    const t = EVENT_TYPES[type];
    const text = template(template_, { event: describeEvent(type, value), about: t.about, minutes: String(minutes), value: String(value) });
    if (text) world.sendMessage(text);
}

export function startEvent(type, minutes, value, by = "admin") {
    if (!EVENT_TYPES[type]) return { ok: false, error: `Unknown event "${type}". Types: ${EVENT_IDS.join(", ")}.` };
    const mins = Math.floor(Number(minutes));
    if (!Number.isFinite(mins) || mins < 1 || mins > MAX_MINUTES) return { ok: false, error: `Minutes must be between 1 and ${MAX_MINUTES}.` };
    const v = normalizeValue(type, value);
    const t = now();
    store.data.active[type] = { value: v, ends: t + mins * MINUTE, paid: t, by };
    store.save();
    announce(evCfg().startMsg, type, v, mins);
    return { ok: true, type, value: v, minutes: mins };
}

export function stopEvent(type, announceEnd = true) {
    const e = store.data.active[type];
    if (!e) return false;
    delete store.data.active[type];
    store.save();
    if (announceEnd) announce(evCfg().endMsg, type, e.value, 0);
    return true;
}

function payMoneyRain(amount) {
    withMoneyReason("event", () => {
        for (const p of world.getAllPlayers()) {
            addMoney(p, amount);
            p.onScreenDisplay.setActionBar(`§a+${fmtMoney(amount)} §7(${EVENT_TYPES.money.name})`);
        }
    });
}

function runSchedule(t) {
    const d = store.data;
    const parts = clockParts(t, Number(evCfg().tz) || 0);
    const nowMin = parts.hour * 60 + parts.minute;
    for (const e of d.schedule) {
        if (!e.on || !EVENT_TYPES[e.type] || e.day !== parts.day) continue;
        // Started late (server was down, or the admin added it mid-slot): run for what is left.
        const late = nowMin - (e.hour * 60 + (e.minute ?? 0));
        if (late < 0 || late >= e.minutes) continue;
        if (d.fired[e.id] === parts.key) continue;
        d.fired[e.id] = parts.key;
        store.save();
        startEvent(e.type, e.minutes - late, e.value, "schedule");
    }
}

// One pass: end what has expired, pay Money Rain, start scheduled events. Exported for the tests.
export function tickEvents() {
    const t = now();
    const d = store.data;
    // An event type that no longer exists (Gen Frenzy) is dropped quietly: its end message would
    // describe an effect that is gone.
    const gone = (type) => !EVENT_TYPES[type];
    if (Object.keys(d.active).some(gone) || d.schedule.some((e) => gone(e.type))) {
        for (const type of Object.keys(d.active).filter(gone)) delete d.active[type];
        d.schedule = d.schedule.filter((e) => !gone(e.type));
        store.save();
    }
    for (const [type, e] of Object.entries(d.active)) {
        if (e.ends <= t) stopEvent(type, true);
    }
    const rain = d.active.money;
    if (rain && t - (rain.paid ?? t) >= MINUTE) {
        rain.paid = t;
        store.save();
        payMoneyRain(rain.value);
    }
    runSchedule(t);
}

// --- schedule editing ---------------------------------------------------------------------------

export function saveScheduleEntry(entry) {
    const d = store.data;
    const type = EVENT_TYPES[entry.type] ? entry.type : EVENT_IDS[0];
    const clean = {
        id: entry.id ?? `s${now().toString(36)}${d.schedule.length}`,
        on: entry.on !== false,
        day: Math.max(0, Math.min(6, Math.floor(entry.day))),
        hour: Math.max(0, Math.min(23, Math.floor(entry.hour))),
        minute: Math.max(0, Math.min(59, Math.floor(entry.minute ?? 0))),
        type,
        minutes: Math.max(1, Math.min(1440, Math.floor(entry.minutes))),
        value: normalizeValue(type, entry.value),
    };
    const i = d.schedule.findIndex((e) => e.id === clean.id);
    if (i >= 0) d.schedule[i] = clean;
    else d.schedule.push(clean);
    store.save();
    return clean;
}

export function deleteScheduleEntry(id) {
    const d = store.data;
    const i = d.schedule.findIndex((e) => e.id === id);
    if (i < 0) return false;
    d.schedule.splice(i, 1);
    delete d.fired[id];
    store.save();
    return true;
}

export function scheduleText(e) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${DAY_NAMES[e.day]} ${pad(e.hour)}:${pad(e.minute ?? 0)} - ${describeEvent(e.type, e.value)} for ${e.minutes}m${e.on ? "" : " §c(off)"}`;
}

// --- scoreboard values ----------------------------------------------------------------------------

// {event} = the running events, {eventtime} = time left on the one that ends first. Both read
// "none" while nothing runs, so a HUD line starting with {?} hides itself.
export function boostHud() {
    const list = activeEvents();
    if (!list.length) return { event: "none", eventtime: "none" };
    return { event: list.map((e) => describeEvent(e.type, e.value)).join(", "), eventtime: duration(list[0].left) };
}

// --- hooks into gens and eco (top level is fine: these only store a function) ---------------------

addSellMultiplierSource(() => eventValue("sell") ?? 1);
setGenEventSource({
    doubleDrops: () => eventValue("drops") !== undefined,
});

export function initBoosts() {
    every(20, "server.events", tickEvents);
}
