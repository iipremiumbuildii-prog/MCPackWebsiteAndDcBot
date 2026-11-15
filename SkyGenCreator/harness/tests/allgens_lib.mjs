// Shared by the scenario.allgens.*.test.mjs files: every check there loops over EVERY entry of
// DEFAULT_GEN_TYPES (no hand-picked subset), collects every failing gen id per check, and asserts once
// per check with the whole list grouped by reason - so one run tells each helper everything they own.
// Not a test file itself (runall.mjs only runs *.test.mjs).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseVanillaIds } from "../mock/typings.mjs";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const at = (...p) => path.join(ROOT, ...p);

// Bedrock JSON may carry // comments; the generated files do not, but a hand-edited one might.
export function readJson(file) {
    const text = readFileSync(file, "utf8").replace(/^﻿/, "");
    try {
        return JSON.parse(text);
    } catch {
        return JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
    }
}

// --- failure collection ----------------------------------------------------------------------------

/**
 * One per check. add(id, reason, detail?) for every gen that fails; assert() throws ONCE with every
 * failing id grouped by reason ("no RP texture (212): a, b [detail], ..."), or returns quietly.
 */
export class Fails {
    constructor(label) {
        this.label = label;
        this.byReason = new Map();
        this.ids = new Set();
        this.notes = [];
    }
    add(id, reason, detail) {
        if (!this.byReason.has(reason)) this.byReason.set(reason, []);
        const entry = detail === undefined ? String(id) : `${id} [${detail}]`;
        const list = this.byReason.get(reason);
        if (!list.includes(entry)) list.push(entry); // two copies of one gen failing alike = one line
        this.ids.add(String(id));
    }
    note(text) {
        this.notes.push(text);
    }
    text() {
        const lines = [];
        for (const [reason, list] of this.byReason) lines.push(`  - ${reason} (${list.length}): ${list.join(", ")}`);
        return lines.join("\n");
    }
    assert() {
        for (const n of this.notes) console.log(`# ${this.label}: ${n}`);
        // One machine-greppable line per failing check, for the QA report.
        if (this.ids.size) console.log(`# FAILIDS ${this.label}: ${[...this.ids].join(" ")}`);
        if (!this.byReason.size) return;
        const e = new Error(`${this.label}: ${this.ids.size} gen(s) fail\n${this.text()}`);
        e.stack = e.message; // the list is the report; a stack trace would only bury it
        throw e;
    }
}

// --- ids the game knows ------------------------------------------------------------------------------

const VANILLA = at("check", "node_modules", "@minecraft", "vanilla-data", "lib");
export const VANILLA_BLOCKS = parseVanillaIds(path.join(VANILLA, "mojang-block.d.ts"));
export const VANILLA_ITEMS = parseVanillaIds(path.join(VANILLA, "mojang-item.d.ts"));

function scanIds(dir, kind) {
    const out = new Map(); // id -> file
    if (!existsSync(dir)) return out;
    for (const ent of readdirSync(dir, { withFileTypes: true, recursive: true })) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        const file = path.join(ent.parentPath ?? ent.path, ent.name);
        try {
            const id = readJson(file)?.[kind]?.description?.identifier;
            if (id) out.set(id, file);
        } catch {
            // guard.mjs reports malformed JSON
        }
    }
    return out;
}
export const PACK_BLOCKS = scanIds(at("BP", "blocks"), "minecraft:block");
export const PACK_ITEMS = scanIds(at("BP", "items"), "minecraft:item");

export const withNs = (id) => (typeof id === "string" && id && !id.includes(":") ? `minecraft:${id}` : id);
export const isBlockId = (id) => VANILLA_BLOCKS.has(withNs(id)) || PACK_BLOCKS.has(withNs(id));
// A custom block is an item too (the game gives every custom block an item of the same id).
export const isItemId = (id) => VANILLA_ITEMS.has(withNs(id)) || PACK_ITEMS.has(withNs(id)) || PACK_BLOCKS.has(withNs(id));

// --- the pieces other helpers produce -----------------------------------------------------------------

/** tools/usg/catalog_*.json: [{ usg, fn, command, name, block, item, kind, proposal, notes }] */
export function loadCatalog() {
    const dir = at("tools", "usg");
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^catalog_.*\.json$/.test(f)).sort() : [];
    const entries = [];
    for (const f of files) {
        const j = readJson(path.join(dir, f));
        const list = Array.isArray(j) ? j : (j.entries ?? j.gens ?? []);
        for (const e of list) entries.push({ ...e, file: f });
    }
    return { files, entries };
}

/** gens/drops.js GEN_DROPS (keyed by gen type id), or undefined while it does not exist yet. */
export async function loadDropRules() {
    const url = new URL("../../BP/scripts/gens/drops.js", import.meta.url);
    if (!existsSync(fileURLToPath(url))) return undefined;
    const mod = await import(url.href);
    return mod.GEN_DROPS;
}

/** tools/out_ladder.json from the roster: [{ id, rung, product, E, hf, v, u, price, B }] */
export function loadLadder() {
    const file = at("tools", "out_ladder.json");
    return existsSync(file) ? readJson(file) : undefined;
}

// --- what a gen should give ----------------------------------------------------------------------------

// Minerals an ore block drops (vanilla) - the only products Fortune may multiply (owner's rule via the lead).
export const ORE_MINERALS = new Set(
    ["coal", "raw_iron", "raw_copper", "raw_gold", "diamond", "emerald", "lapis_lazuli", "redstone", "quartz", "gold_nugget", "amethyst_shard"].map(
        (id) => `minecraft:${id}`,
    ),
);

/**
 * What one break of a gen of `type` gives with a harvesting tool and no enchantments, the roll pinned
 * to its low ("min") or high ("max") end: GEN_DROPS[id] when the roster wrote one, else the type's
 * product x productAmount (genloot.js dropRuleOf's fallback). -> { item, count }
 */
export function expectedDrop(type, rules, roll) {
    const rule = rules?.[type.id];
    if (rule) return { item: withNs(rule.item), count: roll === "max" ? rule.max : rule.min };
    return { item: type.product, count: Math.max(1, Math.floor(type.productAmount ?? 1)) };
}

/** The netherite tool of the right kind for a block (shears for wool), or undefined = a fist will do. */
export function rightToolId(need) {
    if (!need) return undefined;
    return need.kind === "shears" ? "minecraft:shears" : `minecraft:netherite_${need.kind}`;
}

/** A top-tier tool of the WRONG kind for a block that needs one. */
export function wrongToolId(need) {
    if (!need) return undefined;
    return need.kind === "pickaxe" ? "minecraft:netherite_shovel" : "minecraft:netherite_pickaxe";
}

/** Everything in a container, summed per item id: { "minecraft:coal": 3 }. */
export function contents(container) {
    const out = {};
    for (let i = 0; i < container.size; i++) {
        const s = container.getItem(i);
        if (s) out[s.typeId] = (out[s.typeId] ?? 0) + s.amount;
    }
    return out;
}

export const show = (obj) =>
    Object.entries(obj)
        .map(([k, v]) => `${v}x ${k}`)
        .join(" + ") || "nothing";

/** Whether a money amount has at most two decimals. */
export const cents = (n) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** A grid of positions far from every other test's, 4 blocks apart (drop pick-up radius). */
export function gridPos(i, origin = { x: 2000, y: 64, z: 2000 }, perRow = 40) {
    return { x: origin.x + (i % perRow) * 4, y: origin.y, z: origin.z + Math.floor(i / perRow) * 4 };
}
