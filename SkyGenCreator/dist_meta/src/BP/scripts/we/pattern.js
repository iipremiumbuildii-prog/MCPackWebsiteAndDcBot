import { BlockPermutation } from "@minecraft/server";
import { prettyId, withNamespace } from "../core/util.js";

// Patterns and masks. A pattern says what to place, a mask says where it is allowed to happen.
// Both are parsed from one word of chat, so everything a player types must survive being quoted:
//   /set "70%stone,30%cobblestone"      /replace #solid "oak_log[pillar_axis=x]"
// Parsing throws Error with a message the player can act on - never a silent fallback, because a
// typo that quietly places stone somewhere is worse than an error.

export const PATTERN_HELP =
    "§7A pattern is one word: §fstone§7, §fstone,dirt§7, §f\"70%stone,30%cobblestone\"§7, " +
    "§foak_log[pillar_axis=x]§7, §fhand§7 (the block you are holding) or §fhotbar§7 (mix of every block " +
    "in your hotbar). Quote anything with a §f%§7 or a space.";

export const MASK_HELP =
    "§7A mask is §fair§7, §f#solid§7, §f#existing§7, §f*§7 (anything), a block list like §fstone,dirt§7, " +
    "or §f!stone§7 to mean everything except stone.";

// Split on `sep` but keep bracketed block states together: "stone,oak_log[pillar_axis=x]".
function splitTop(text, sep) {
    const out = [];
    let depth = 0;
    let cur = "";
    for (const ch of text) {
        if (ch === "[") depth++;
        else if (ch === "]") depth--;
        else if (ch === sep && depth === 0) {
            out.push(cur);
            cur = "";
            continue;
        }
        cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim()).filter((s) => s !== "");
}

function parseStateValue(raw) {
    const v = raw.trim().replace(/^"|"$/g, "");
    if (v === "true") return true;
    if (v === "false") return false;
    if (/^-?\d+$/.test(v)) return parseInt(v, 10);
    return v;
}

// "oak_log[pillar_axis=x]" -> { id: "minecraft:oak_log", states: { pillar_axis: "x" } }
export function parseBlockSpec(spec) {
    const m = /^([A-Za-z0-9_.:]+)(?:\[(.*)\])?$/.exec(spec.trim());
    if (!m) throw new Error(`"${spec}" is not a block name. ${PATTERN_HELP}`);
    const id = withNamespace(m[1]);
    const states = {};
    let hasStates = false;
    for (const part of splitTop(m[2] ?? "", ",")) {
        const eq = part.indexOf("=");
        if (eq < 0) throw new Error(`Block state "${part}" needs a value, like §f[pillar_axis=x]§c.`);
        states[part.slice(0, eq).trim()] = parseStateValue(part.slice(eq + 1));
        hasStates = true;
    }
    return { id, states: hasStates ? states : undefined };
}

export function resolveBlock(spec) {
    const { id, states } = parseBlockSpec(spec);
    try {
        return BlockPermutation.resolve(id, states);
    } catch (e) {
        const why = states ? ` with states ${JSON.stringify(states)}` : "";
        throw new Error(`The game does not know a block called "${id}"${why}. (${e?.message ?? e})`);
    }
}

// Same as resolveBlock but never throws - used for built-in palettes where a renamed vanilla id
// must degrade to something visible instead of killing the whole generator.
export function resolveOr(id, fallbackId) {
    try {
        return BlockPermutation.resolve(withNamespace(id));
    } catch {
        return BlockPermutation.resolve(withNamespace(fallbackId));
    }
}

function heldStack(player, slot) {
    const container = player.getComponent("minecraft:inventory")?.container;
    return container?.getItem(slot);
}

function permutationOfItem(item) {
    if (!item) return undefined;
    try {
        return BlockPermutation.resolve(item.typeId);
    } catch {
        return undefined; // not a placeable block (a sword, a bucket, ...)
    }
}

function handPermutation(player) {
    const item = heldStack(player, player.selectedSlotIndex);
    if (!item) throw new Error("You are not holding anything - §fhand§c needs a block in your main hand.");
    const perm = permutationOfItem(item);
    if (!perm) throw new Error(`${prettyId(item.typeId)} is not a block you can place.`);
    return perm;
}

function hotbarPermutations(player) {
    const out = [];
    for (let slot = 0; slot < 9; slot++) {
        const perm = permutationOfItem(heldStack(player, slot));
        if (perm) out.push(perm);
    }
    if (!out.length) throw new Error("There are no placeable blocks in your hotbar for §fhotbar§c.");
    return out;
}

/**
 * Parse a pattern. `player` is only needed for the `hand` / `hotbar` keywords.
 * @returns {{ entries: any[], total: number, single: any, text: string, pick: () => any }}
 */
export function parsePattern(text, player) {
    const raw = String(text ?? "").trim();
    if (!raw) throw new Error(`Give me something to place. ${PATTERN_HELP}`);
    const entries = [];
    for (const part of splitTop(raw, ",")) {
        let weight = 1;
        let body = part;
        const pm = /^(\d+(?:\.\d+)?)\s*%\s*(.+)$/.exec(body);
        if (pm) {
            weight = parseFloat(pm[1]);
            body = pm[2].trim();
        }
        if (weight <= 0) continue;
        const low = body.toLowerCase();
        if (low === "hand") {
            entries.push({ perm: handPermutation(player), weight });
        } else if (low === "hotbar") {
            const perms = hotbarPermutations(player);
            for (const perm of perms) entries.push({ perm, weight: weight / perms.length });
        } else {
            entries.push({ perm: resolveBlock(body), weight });
        }
    }
    if (!entries.length) throw new Error(`"${raw}" did not name any block. ${PATTERN_HELP}`);
    const total = entries.reduce((a, e) => a + e.weight, 0);
    return {
        entries,
        total,
        text: raw,
        // One block means the whole edit can go through the native fillBlocks path.
        single: entries.length === 1 ? entries[0].perm : undefined,
        pick() {
            if (entries.length === 1) return entries[0].perm;
            let r = Math.random() * total;
            for (const e of entries) {
                r -= e.weight;
                if (r <= 0) return e.perm;
            }
            return entries[entries.length - 1].perm;
        },
    };
}

function blockMatches(block, id, states) {
    try {
        return states ? block.permutation.matches(id, states) : block.typeId === id;
    } catch {
        return false;
    }
}

/**
 * Parse a mask.
 * @returns {{ matches: (block: any) => boolean, text: string, filter: any, isAll: boolean }}
 */
export function parseMask(text) {
    const raw = String(text ?? "").trim();
    if (!raw || raw === "*") {
        return { matches: (block) => !!block, text: "*", filter: undefined, isAll: true };
    }
    const entries = [];
    for (let part of splitTop(raw, ",")) {
        let neg = false;
        while (part.startsWith("!")) {
            neg = !neg;
            part = part.slice(1).trim();
        }
        // Otherwise a bare "!" fell through to the block parser and came back as
        // '"" is not a block name', which tells the builder nothing.
        if (!part) throw new Error(`There is a §f!§c with nothing after it in "${raw}". Write §f!stone§c to mean "anything except stone". ${MASK_HELP}`);
        const low = part.toLowerCase();
        if (low === "air") entries.push({ neg, kind: "air", test: (b) => b.isAir });
        else if (low === "#solid" || low === "solid") {
            entries.push({ neg, kind: "solid", test: (b) => !b.isAir && !b.isLiquid });
        } else if (low === "#existing" || low === "existing") {
            entries.push({ neg, kind: "existing", test: (b) => !b.isAir });
        } else if (low === "#liquid" || low === "liquid") {
            entries.push({ neg, kind: "liquid", test: (b) => b.isLiquid });
        } else {
            const { id, states } = parseBlockSpec(part);
            entries.push({ neg, kind: "id", id, states, test: (b) => blockMatches(b, id, states) });
        }
    }
    if (!entries.length) throw new Error(`"${raw}" is not a mask. ${MASK_HELP}`);
    return {
        text: raw,
        isAll: false,
        filter: toFilter(entries),
        matches(block) {
            if (!block) return false;
            let anyPositive = false;
            let positiveHit = false;
            for (const e of entries) {
                let hit;
                try {
                    hit = e.test(block);
                } catch {
                    hit = false;
                }
                if (e.neg) {
                    if (hit) return false;
                } else {
                    anyPositive = true;
                    if (hit) positiveHit = true;
                }
            }
            return anyPositive ? positiveHit : true;
        },
    };
}

// A BlockFilter that fillBlocks can apply natively, or undefined when the mask is too expressive.
// Only plain block-id lists translate; anything with states or a mix of signs falls back to the
// per-block path so the result stays correct.
function toFilter(entries) {
    const ids = [];
    let sign;
    for (const e of entries) {
        if (e.kind === "air") ids.push("minecraft:air");
        else if (e.kind === "id" && !e.states) ids.push(e.id);
        else return undefined;
        if (sign === undefined) sign = e.neg;
        else if (sign !== e.neg) return undefined;
    }
    if (!ids.length) return undefined;
    return sign ? { excludeTypes: ids } : { includeTypes: ids };
}
