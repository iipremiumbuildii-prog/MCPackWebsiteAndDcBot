// server/common.js - small helpers shared by the server/ features (broadcasts, join messages,
// border, events, prestige, nicknames, custom menus, audit log). Nothing here touches the world
// at import time.
import { world } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { template } from "../core/util.js";

// Wall clock in milliseconds. Events, schedules and the audit log all read it through here so the
// tests can jump days ahead without sleeping.
let clock = () => Date.now();

export function now() {
    return clock();
}

export function setServerClock(fn) {
    clock = typeof fn === "function" ? fn : () => Date.now();
}

// Fill {server} {online} plus any extra values into admin-written text. "\n" typed literally in a
// form field (text fields cannot hold a real newline) becomes a line break.
export function fill(text, extra = {}) {
    const values = { server: `${settings().serverName}§r`, online: world.getAllPlayers().length, ...extra };
    return template(String(text ?? "").replaceAll("\\n", "\n"), values);
}

// One line of admin-typed text: real newlines and tabs folded into spaces, trimmed, capped.
export function oneLine(raw, max = 256) {
    return String(raw ?? "")
        .replace(/[\r\n\t]+/g, " ")
        .trim()
        .slice(0, max);
}

export function tellAdmins(text) {
    for (const p of world.getAllPlayers()) {
        if (isAdmin(p)) p.sendMessage(text);
    }
}

export function onlineById(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

export function onlineByName(name) {
    const key = String(name ?? "").toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === key);
}

// Vanilla textures offered wherever the owner picks an icon (all of them are already used by other
// menus in this pack, so they are known to exist in the vanilla resource pack).
export const ICONS = [
    { name: "No icon", path: "" },
    { name: "Emerald", path: "textures/items/emerald" },
    { name: "Diamond", path: "textures/items/diamond" },
    { name: "Gold ingot", path: "textures/items/gold_ingot" },
    { name: "Nether star", path: "textures/items/nether_star" },
    { name: "Enchanted book", path: "textures/items/book_enchanted" },
    { name: "Ender pearl", path: "textures/items/ender_pearl" },
    { name: "Diamond sword", path: "textures/items/diamond_sword" },
    { name: "Diamond pickaxe", path: "textures/items/diamond_pickaxe" },
    { name: "Name tag", path: "textures/items/name_tag" },
    { name: "Golden apple", path: "textures/items/apple_golden" },
    { name: "Paper", path: "textures/items/paper" },
    { name: "Trade", path: "textures/items/emerald" },
    { name: "Portal", path: "textures/items/ender_pearl" },
    { name: "Home", path: "textures/items/bed_red" },
    { name: "Crown", path: "textures/ui/permissions_op_crown" },
    { name: "Clock", path: "textures/ui/timer" },
];

export function iconIndex(path) {
    const i = ICONS.findIndex((x) => x.path === (path ?? ""));
    return i < 0 ? 0 : i;
}

// "My Shop Menu!" -> "my_shop_menu", made unique against `taken` (a Set or an object's keys).
export function makeId(raw, taken) {
    let base = String(raw ?? "")
        .toLowerCase()
        .replace(/§./g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 20);
    if (!base) base = "menu";
    const has = (id) => (taken instanceof Set ? taken.has(id) : Object.prototype.hasOwnProperty.call(taken ?? {}, id));
    if (!has(base)) return base;
    for (let n = 2; n < 1000; n++) {
        const id = `${base.slice(0, 16)}_${n}`;
        if (!has(id)) return id;
    }
    return `${base.slice(0, 12)}_${Math.floor(now() % 1e6)}`;
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The server clock as the schedule sees it: UTC shifted by the owner's offset. Worked out from UTC
// on purpose - the script engine's local time zone is whatever the host machine says (a Realm is
// always UTC), so the offset setting is the only thing that makes "20:00" mean the owner's 20:00.
export function clockParts(ms, offsetHours = 0) {
    const d = new Date(ms + offsetHours * 3600000);
    const pad = (n) => String(n).padStart(2, "0");
    return {
        day: d.getUTCDay(),
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
        text: `${DAY_NAMES[d.getUTCDay()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    };
}

export function offsetText(hours) {
    const h = Number(hours) || 0;
    return `UTC${h >= 0 ? "+" : ""}${h}`;
}

// Parse a whole number from form text; `fallback` when it is not one.
export function intOr(text, fallback) {
    const n = Number(String(text ?? "").trim());
    return Number.isFinite(n) ? Math.floor(n) : fallback;
}
