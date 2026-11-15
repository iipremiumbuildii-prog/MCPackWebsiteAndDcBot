import { BlockTypes, world } from "@minecraft/server";
import { command, usageOf } from "../core/cmd.js";
import { warnThrottled } from "../core/events.js";
import { flow, info, ok } from "../core/ui.js";
import { clamp, commas, parsePosKey, prettyId, vecStr, withNamespace } from "../core/util.js";
import { invalidateBlockCache } from "../eco/blocks.js";
import { myGens } from "./admin.js";
import { eggName } from "./eggs.js";
import { tierSuffix } from "../core/genitem.js";
import { baseTicks, fmtSecs, tierOf } from "./levels.js";
import { giveEggs } from "./place.js";
import { ensureBlockType, findBlockType, getGenType, getGenTypes, refuseReason } from "./registry.js";
import { addTrust, deleteGenByKey, genKeys, getGenByKey, gensOf, removeTrust } from "./storage.js";

// --- /givegen name resolution ------------------------------------------------------------------

// Edit distance, capped: only used to suggest "did you mean" for a mistyped name.
function distance(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 99;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prev = cur;
    }
    return prev[b.length];
}

/** Up to five type ids / block names close to what was typed. */
export function suggestGenNames(text) {
    const q = String(text ?? "").toLowerCase().replace(/^minecraft:/, "");
    if (!q) return [];
    const names = new Set(getGenTypes().map((t) => t.id));
    for (const b of BlockTypes.getAll()) {
        if (!refuseReason(b.id)) names.add(b.id.startsWith("minecraft:") ? b.id.slice(10) : b.id);
    }
    const scored = [];
    for (const n of names) {
        const score = n.startsWith(q) ? 0 : n.includes(q) ? 1 : 1 + distance(q, n);
        if (score <= 3) scored.push({ n, score });
    }
    scored.sort((a, b) => a.score - b.score || a.n.length - b.n.length || a.n.localeCompare(b.n));
    return scored.slice(0, 5).map((s) => s.n);
}

/**
 * What a /givegen name means: a live gen type id first, then any block ("pale_moss_block",
 * "minecraft:pale_moss_block"), which becomes a gen type on the spot. { type, created } | { error }.
 */
export function resolveGenName(text) {
    const raw = String(text ?? "").trim().toLowerCase();
    const live = getGenType(raw);
    if (live && !live.deleted) return { type: live };
    const block = withNamespace(raw);
    if (!BlockTypes.get(block)) {
        const close = suggestGenNames(raw);
        return { error: `"§f${text}§c" is not a gen type or a block.${close.length ? ` Did you mean: §f${close.join("§c, §f")}§c?` : ""}` };
    }
    const refused = refuseReason(block);
    if (refused) return { error: refused };
    const existed = !!findBlockType(block);
    const type = ensureBlockType(block);
    if (!type) return { error: `§f${prettyId(block)}§c could not be made a gen.` };
    if (!existed) invalidateBlockCache(); // the Blocks shop stops selling what a gen now grows
    return { type, created: !existed };
}

// Remove the block a record points at, when its chunk happens to be loaded. An unloaded gen just
// loses its record; the sweep no longer knows about it, so the block is left as scenery.
function clearBlockAt(key) {
    try {
        const { dimId, pos } = parsePosKey(key);
        const dimension = world.getDimension(dimId);
        const range = dimension.heightRange;
        if (pos.y < range.min || pos.y > range.max) return false;
        const block = dimension.getBlock(pos);
        if (!block || block.isAir) return false;
        block.setType("minecraft:air");
        return true;
    } catch (e) {
        warnThrottled("gens.clearBlock", e);
        return false;
    }
}

command({ name: "gens", description: "Your gens: how many, what kind and where." }, (ctx) => {
    if (!ctx.player) return;
    flow(ctx.player, (p) => myGens(p, undefined));
});

command(
    {
        name: "gentrust",
        description: "Let another player mine every gen you own.",
        params: [{ name: "player", type: "player" }],
    },
    (ctx, targets) => {
        const me = ctx.player;
        if (!me) return;
        let n = 0;
        for (const target of targets ?? []) {
            if (target.id === me.id) continue;
            if (addTrust(me.id, target.id, target.name)) {
                n++;
                info(target, `§f${me.name}§7 trusted you with their gens.`);
            }
        }
        if (n) ok(me, `Trusted §f${n}§a player${n === 1 ? "" : "s"}.`);
        else ctx.fail("Nobody new to trust there.");
    },
);

command(
    {
        name: "genuntrust",
        description: "Stop another player from mining your gens.",
        params: [{ name: "player", type: "player" }],
    },
    (ctx, targets) => {
        const me = ctx.player;
        if (!me) return;
        let n = 0;
        for (const target of targets ?? []) if (removeTrust(me.id, target.id)) n++;
        if (n) ok(me, `Removed §f${n}§a player${n === 1 ? "" : "s"} from your trust list.`);
        else ctx.fail("They were not trusted. Offline players can be removed from /gens » Trusted players.");
    },
);

command(
    {
        name: "givegen",
        description: "Give gen eggs: a gen type id, or any block name (it becomes a gen type).",
        permission: "admin",
        params: [
            { name: "type", type: "string" },
            { name: "amount", type: "int", optional: true },
            { name: "player", type: "player", optional: true },
        ],
    },
    (ctx, typeName, amount, targets) => {
        const list = targets?.length ? targets : ctx.player ? [ctx.player] : [];
        if (!list.length) return ctx.fail(`${usageOf("givegen")} - name a player when running from the console.`);
        const found = resolveGenName(typeName);
        if (found.error) return ctx.fail(found.error);
        const type = found.type;
        const count = clamp(Math.floor(amount ?? 1), 1, 64);
        const label = eggName(type, type.id);
        for (const target of list) {
            if (!target.isValid) continue;
            // Split into as many stacks as the item really holds (a cake egg stacks to 1).
            giveEggs(target, type.id, count);
            info(target, `You received §f${count}x ${label}§7.`);
        }
        if (found.created) {
            ctx.reply(`Made §f${type.block}§7 a gen type: id §f${type.id}§7, miner time = the default, egg not sold in the shop yet (Admin > Gens > Make any block a gen to change that).`);
        }
        ctx.reply(`Gave §f${count}x ${label}§7 to §f${list.length}§7 player(s).`);
    },
);

command({ name: "gentypes", description: "List every gen type id.", permission: "admin" }, (ctx) => {
    const lines = getGenTypes().map((t) => {
        const speed = t.mode === "drop" ? `${fmtSecs(t.interval)}s drop` : `${fmtSecs(baseTicks(t))}s${t.defaultDelay ? " default" : ""}`;
        return `§8- §f${t.id}§7 ${t.name} §8(${t.mode}, ${speed}${t.enabled ? "" : ", disabled"})`;
    });
    ctx.reply(`§f${lines.length}§7 gen types:\n${lines.join("\n")}`);
});

command(
    {
        name: "removegens",
        description: "Delete every gen a player owns.",
        permission: "admin",
        params: [{ name: "player", type: "player" }],
    },
    (ctx, targets) => {
        let removed = 0;
        let cleared = 0;
        for (const target of targets ?? []) {
            for (const gen of gensOf(target.id)) {
                if (clearBlockAt(gen.key)) cleared++;
                if (deleteGenByKey(gen.key)) removed++;
            }
        }
        ctx.reply(`Removed §f${commas(removed)}§7 gens (§f${commas(cleared)}§7 blocks were loaded and cleared).`);
    },
);

command(
    {
        name: "gensnear",
        description: "List the gens around you.",
        permission: "admin",
        params: [{ name: "radius", type: "int", optional: true }],
    },
    (ctx, radius) => {
        const me = ctx.player;
        if (!me) return;
        const r = clamp(Math.floor(radius ?? 16), 1, 128);
        const origin = me.location;
        const dimId = me.dimension.id;
        const found = [];
        for (const key of genKeys()) {
            const { dimId: keyDim, pos } = parsePosKey(key);
            if (keyDim !== dimId) continue;
            const dx = pos.x + 0.5 - origin.x;
            const dz = pos.z + 0.5 - origin.z;
            const dy = pos.y + 0.5 - origin.y;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist > r) continue;
            const rec = getGenByKey(key);
            if (rec) found.push({ dist, rec, pos });
        }
        found.sort((a, b) => a.dist - b.dist);
        if (!found.length) return ctx.reply(`No gens within §f${r}§7 blocks.`);
        const lines = found
            .slice(0, 25)
            .map((g) => `§8- §f${getGenType(g.rec.t)?.name ?? prettyId(g.rec.t)}${tierSuffix(tierOf(g.rec))}§7 ${vecStr(g.pos)} §8(${g.dist.toFixed(1)}m, ${g.rec.n ?? "public"})`);
        ctx.reply(`§f${found.length}§7 gens within §f${r}§7 blocks:\n${lines.join("\n")}${found.length > 25 ? "\n§8...and more" : ""}`);
    },
);
