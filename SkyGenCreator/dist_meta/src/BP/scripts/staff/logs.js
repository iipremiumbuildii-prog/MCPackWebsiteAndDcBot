// staff/logs.js - the join/leave log, the pack's command log (fed by core/cmd.js onCommandRun) and
// the staff-action log, each capped to the last N entries; plus the server status readout.
// There is no chat log yet (social/chat.js formats chat but does not record it).
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { isVanished, opt } from "./config.js";

// Entries are { t: ms, n: player name, x: text }, oldest first.
const LOGS = {
    join: new Store("staff_log_join", () => []),
    cmd: new Store("staff_log_cmd", () => []),
    mod: new Store("staff_log_mod", () => []),
    ac: new Store("staff_log_ac", () => []), // anti-cheat flags and punishments (anticheat/core_log.js)
};
export const LOG_KINDS = ["join", "cmd", "mod", "ac"];
export const LOG_NAMES = { join: "Join / Leave", cmd: "Commands", mod: "Staff Actions", ac: "Anti-Cheat" };

export function addLog(kind, name, text) {
    const store = LOGS[kind];
    const list = store.data;
    list.push({ t: Date.now(), n: String(name ?? "?"), x: String(text ?? "").slice(0, 180) });
    const cap = clamp(Math.floor(Number(opt("staffLogSize")) || 300), 50, 2000);
    if (list.length > cap) list.splice(0, list.length - cap);
    store.save();
}

// Newest first. `query` matches the player name or the text (so "Steve" also finds "banned Steve").
export function readLog(kind, query) {
    const kinds = kind === "all" ? LOG_KINDS : [kind];
    const q = String(query ?? "").trim().toLowerCase();
    const out = [];
    for (const k of kinds) {
        for (const e of LOGS[k].data) {
            if (q && !e.n.toLowerCase().includes(q) && !e.x.toLowerCase().includes(q)) continue;
            out.push({ ...e, k });
        }
    }
    return out.sort((a, b) => b.t - a.t);
}

// Arguments arrive as the game parsed them (Player[], BlockType, Vector3...), so they are turned
// back into roughly what was typed.
function argText(a) {
    if (a === undefined) return "";
    if (Array.isArray(a)) return a.map((p) => p?.name ?? String(p)).join(",");
    if (a && typeof a === "object") {
        if (typeof a.id === "string") return a.id;
        if ("x" in a && "y" in a && "z" in a) return `${Math.floor(a.x)} ${Math.floor(a.y)} ${Math.floor(a.z)}`;
    }
    const s = String(a);
    return /\s/.test(s) ? `"${s}"` : s;
}

// Listener for core/cmd.js onCommandRun: { name, player, origin, args }.
export function logCommand({ name, player, origin, args }) {
    const who = player?.name ?? `(${origin?.sourceType ?? "server"})`;
    const text = `/${name} ${(args ?? []).map(argText).join(" ")}`.trim();
    addLog("cmd", who, text);
}

// ---------------------------------------------------------------------------------------------
// Server status
// ---------------------------------------------------------------------------------------------

const samples = []; // [tick, ms], one every second, the last 16 kept
let startMs = Date.now();

export function initStatus() {
    startMs = Date.now();
    every(20, "staff.tps", () => {
        samples.push([system.currentTick, Date.now()]);
        if (samples.length > 16) samples.shift();
    });
}

// Ticks actually run per wall-clock second over the last ~15 seconds. The game aims for 20.
export function measureTps() {
    if (samples.length < 2) return 20;
    const [t0, m0] = samples[0];
    const [t1, m1] = samples[samples.length - 1];
    const seconds = (m1 - m0) / 1000;
    if (seconds <= 0) return 20;
    return clamp((t1 - t0) / seconds, 0, 20);
}

const DIM_LABELS = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "End" };

export function serverStatus() {
    const players = world.getAllPlayers();
    const dims = DIM_IDS.map((id) => {
        const dim = world.getDimension(id);
        const all = dim.getEntities().length;
        const items = dim.getEntities({ type: "minecraft:item" }).length;
        const mobs = dim.getEntities({ families: ["mob"], excludeTypes: ["minecraft:player"] }).length;
        const here = players.filter((p) => p.dimension.id === id).length;
        return { name: DIM_LABELS[id], items, mobs, other: Math.max(0, all - items - mobs - here) };
    });
    return {
        tps: measureTps(),
        online: players.length,
        vanished: players.filter(isVanished).length,
        uptime: Math.floor((Date.now() - startMs) / 1000),
        dims,
        tick: system.currentTick,
        bytes: world.getDynamicPropertyTotalByteCount(),
    };
}

export function statusLines(s) {
    const tpsColor = s.tps >= 18 ? "§a" : s.tps >= 14 ? "§e" : "§c";
    const up = s.uptime >= 60 ? `${Math.floor(s.uptime / 3600)}h ${Math.floor((s.uptime % 3600) / 60)}m` : `${s.uptime}s`;
    return [
        `§7TPS: ${tpsColor}${s.tps.toFixed(1)}§7 / 20`,
        `§7Players online: §f${s.online}§7 (${s.vanished} vanished)`,
        `§7Uptime: §f${up}§7 (since the scripts started)`,
        ...s.dims.map((d) => `§7${d.name}: §f${d.items}§7 items, §f${d.mobs}§7 mobs, §f${d.other}§7 other`),
        `§7Saved pack data: §f${Math.round(s.bytes / 1024)} KB`,
    ];
}
