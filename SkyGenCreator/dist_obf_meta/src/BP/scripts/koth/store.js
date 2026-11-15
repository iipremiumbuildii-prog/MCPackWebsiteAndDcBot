// koth/store.js - everything King of the Hill and the AFK zones keep in the world, in one Store.
// Hills and AFK zones are boxes of this module's own (the capture / reward area). Each one also got
// an ordinary protected zone (world/zones.js) when it was made; `zone` remembers that region's name
// so deleting the hill can take it down too. Nothing here touches the world until first use.
//
//   hills:    [{ id, name, dim, min, max, zone, captureSeconds, payoutSeconds, mustStay, rewards,
//                holder?: { key, kind: "player"|"team", id, name } }]
//   afkZones: [{ id, name, dim, min, max, zone }]
//   cfg:      KOTH settings (KOTH_DEFAULTS)          afk: AFK settings (AFK_DEFAULTS) + rewards + tiers
//   event:    { ends (wall-clock ms), by } while an admin-started KOTH event runs
import { Store } from "../core/db.js";
import { clamp } from "../core/util.js";

export const PULSE_DUST = "sg:pulse_dust";
export const PULSE_PRICE = 2500;

// The percentage reward's defaults: 1% of the wallet, never more than $250k or less than $500.
export const PERCENT_DEFAULT = { percent: 1, cap: 250000, min: 500 };

export const HILL_DEFAULTS = { captureSeconds: 10, payoutSeconds: 60, mustStay: true };
export const HILL_LIMITS = { capture: [3, 120], payout: [10, 600] };

export const KOTH_DEFAULTS = {
    mode: "always", // always | event (only while /koth start runs)
    eventMinutes: 30, // /koth start with no minutes
    idleSeconds: 90, // a player who has not looked around this long cannot capture or be paid
    teamPaidMax: 3, // a team on a hill: at most this many members paid per payout (alt farms)
    announce: true, // broadcast captures and contests
};

export const AFK_DEFAULTS = {
    intervalSeconds: 300, // stand in an AFK zone this long for one reward
    perLevel: 0.5, // +50% money per prestige (rebirth) level
    maxMult: 5, // ...never more than x5
    dailyCap: 0, // AFK rewards per player per day, 0 = no limit
};

export function defaultHillRewards() {
    return [
        { type: "balancepercent", ...PERCENT_DEFAULT },
        { type: "item", item: { typeId: PULSE_DUST, amount: 1 } },
    ];
}

export function defaultAfkRewards() {
    return [{ type: "money", amount: 1000 }];
}

// Three optional bonus slots, empty until an admin fills them (Pulse Dust stays KOTH-only).
export function defaultTiers() {
    return [
        { level: 1, rewards: [] },
        { level: 3, rewards: [] },
        { level: 5, rewards: [] },
    ];
}

const store = new Store("koth", () => ({ hills: [], afkZones: [], cfg: {}, afk: {}, event: undefined, seq: 0 }));

function data() {
    const d = store.data;
    // A document written by a broken build (or hand-edited) must not take the whole module down.
    if (!Array.isArray(d.hills)) d.hills = [];
    if (!Array.isArray(d.afkZones)) d.afkZones = [];
    if (!d.cfg || typeof d.cfg !== "object") d.cfg = {};
    if (!d.afk || typeof d.afk !== "object") d.afk = {};
    return d;
}

export function save() {
    store.save();
}

export function nextId(prefix) {
    const d = data();
    d.seq = (Number(d.seq) || 0) + 1;
    return `${prefix}${d.seq}`;
}

// A whole number of seconds in range; anything else in the stored document becomes the default.
export function secs(value, fallback, lo, hi) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
}

// --- hills ---------------------------------------------------------------------------------------

export function listHills() {
    return data().hills;
}

export function getHill(id) {
    return data().hills.find((h) => h.id === id);
}

export function findHillByName(name) {
    const key = String(name ?? "").toLowerCase();
    return data().hills.find((h) => h.name.toLowerCase() === key);
}

export function captureSecondsOf(hill) {
    return secs(hill.captureSeconds, HILL_DEFAULTS.captureSeconds, HILL_LIMITS.capture[0], HILL_LIMITS.capture[1]);
}

export function payoutSecondsOf(hill) {
    return secs(hill.payoutSeconds, HILL_DEFAULTS.payoutSeconds, HILL_LIMITS.payout[0], HILL_LIMITS.payout[1]);
}

export function addHill(fields) {
    const hill = {
        id: nextId("h"),
        ...HILL_DEFAULTS,
        rewards: defaultHillRewards(),
        holder: undefined,
        ...fields,
    };
    data().hills.push(hill);
    save();
    return hill;
}

export function removeHill(id) {
    const list = data().hills;
    const i = list.findIndex((h) => h.id === id);
    if (i < 0) return undefined;
    const [gone] = list.splice(i, 1);
    save();
    return gone;
}

// --- AFK zones -----------------------------------------------------------------------------------

export function listAfkZones() {
    return data().afkZones;
}

export function getAfkZone(id) {
    return data().afkZones.find((z) => z.id === id);
}

export function findAfkZoneByName(name) {
    const key = String(name ?? "").toLowerCase();
    return data().afkZones.find((z) => z.name.toLowerCase() === key);
}

export function addAfkZone(fields) {
    const zone = { id: nextId("a"), ...fields };
    data().afkZones.push(zone);
    save();
    return zone;
}

export function removeAfkZone(id) {
    const list = data().afkZones;
    const i = list.findIndex((z) => z.id === id);
    if (i < 0) return undefined;
    const [gone] = list.splice(i, 1);
    save();
    return gone;
}

// --- settings --------------------------------------------------------------------------------------

export function kothCfg() {
    return { ...KOTH_DEFAULTS, ...data().cfg };
}

export function setKothCfg(patch) {
    Object.assign(data().cfg, patch);
    save();
}

export function afkCfg() {
    const a = data().afk;
    return { ...AFK_DEFAULTS, ...a, rewards: Array.isArray(a.rewards) ? a.rewards : defaultAfkRewards(), tiers: tiersOf(a.tiers) };
}

export function setAfkCfg(patch) {
    Object.assign(data().afk, patch);
    save();
}

function tiersOf(raw) {
    if (!Array.isArray(raw) || !raw.length) return defaultTiers();
    return raw.map((t) => ({ level: secs(t?.level, 1, 1, 1000), rewards: Array.isArray(t?.rewards) ? t.rewards : [] }));
}

// --- the KOTH event (schedule "event") --------------------------------------------------------------

export function getEvent() {
    const e = data().event;
    return e && typeof e.ends === "number" ? e : undefined;
}

export function setEvent(e) {
    data().event = e;
    save();
}

// --- boxes -----------------------------------------------------------------------------------------

export function inBox(box, dimId, pos) {
    return (
        box.dim === dimId &&
        pos.x >= box.min.x && pos.x <= box.max.x &&
        pos.y >= box.min.y && pos.y <= box.max.y &&
        pos.z >= box.min.z && pos.z <= box.max.z
    );
}

function overlaps(a, b) {
    return (
        a.dim === b.dim &&
        a.min.x <= b.max.x && a.max.x >= b.min.x &&
        a.min.y <= b.max.y && a.max.y >= b.min.y &&
        a.min.z <= b.max.z && a.max.z >= b.min.z
    );
}

// A hill and an AFK zone must never share blocks: one is PvP-on, the other is a safe zone, and a
// player standing in both would be paid twice for one spot.
export function overlapName(box) {
    for (const h of data().hills) if (overlaps(h, box)) return `the hill "${h.name}"`;
    for (const z of data().afkZones) if (overlaps(z, box)) return `the AFK zone "${z.name}"`;
    return undefined;
}

export function boxCentre(box) {
    return {
        x: Math.floor((box.min.x + box.max.x) / 2),
        y: box.min.y,
        z: Math.floor((box.min.z + box.max.z) / 2),
    };
}

// 75 -> "1:15". Shown on the action bar, the labels and the scoreboard.
export function clock(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
