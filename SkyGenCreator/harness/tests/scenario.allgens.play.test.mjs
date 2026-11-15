// EVERY default gen, part 2 of 4: play. For each entry of DEFAULT_GEN_TYPES (a loop, no subset) two
// copies are placed from real eggs, the way a player does it (right click, egg in hand), then:
//   copy A: mined with the right netherite tool (gens/tools.js toolFor) -> exactly its drop in the
//           inventory (gens/drops.js GEN_DROPS[id], else product x productAmount; the roll pinned low),
//           tagged "From: <Name> Generator"; regrows as its gen block after exactly its delay; mined
//           again with the roll pinned high -> the top of the range.
//   copy B: a fist -> nothing when the block needs a tool (tools.js requiredTool), else the drop; after
//           the regrow a top-tier tool of the WRONG kind -> nothing.
// Every check collects every failing gen id and asserts once (allgens_lib.mjs Fails). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.allgens.play.test.mjs
// NOT covered: vanilla's own loot (the mock has none): a gen still standing as its PLAIN vanilla block
// (no gen block) gets the expected drop spawned where vanilla would drop it, which only proves the
// collection pipeline - such gens already fail "placed as sg:genblock_<id>". Enchanted tools (Fortune)
// and break times are not exercised; scenario.gentools covers them on a few gens.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { Fails, contents, expectedDrop, gridPos, loadDropRules, rightToolId, show, wrongToolId } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { genLore } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen } = await import("../../BP/scripts/gens/storage.js");
const { setLootRandom } = await import("../../BP/scripts/gens/genloot.js");
const { requiredTool, toolFor } = await import("../../BP/scripts/gens/tools.js");
const levels = await import("../../BP/scripts/gens/levels.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

const RULES = await loadDropRules();
const dim = __harness.dimension();
const owner = __harness.addPlayer({ name: "AllGensMiner", op: false, location: { x: 2000, y: 65, z: 2000 } });
const inv = owner.getComponent("minecraft:inventory").container;
const centre = (p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
const itemsNear = (p) => dim.getEntities({ type: "minecraft:item", location: centre(p), maxDistance: 1.5 });
const clearGround = (p) => itemsNear(p).forEach((e) => e.remove());

// Two copies of every gen, on one grid well away from every other test's positions.
const GENS = DEFAULT_GEN_TYPES.map((g, i) => ({
    id: g.id,
    a: gridPos(2 * i),
    b: gridPos(2 * i + 1),
}));
const placed = new Map(); // id -> { a: bool, b: bool }
const type = (id) => registry.getGenType(id);
console.log(`# play: ${GENS.length} gens, ${GENS.length * 2} placements; gens/drops.js ${RULES ? "present" : "missing (product x productAmount expected)"}`);
{
    const kinds = {};
    let required = 0;
    let ranged = 0;
    let customEggs = 0;
    for (const g of GENS) {
        const t = type(g.id);
        const k = toolFor(t.block)?.kind ?? "anything";
        kinds[k] = (kinds[k] ?? 0) + 1;
        if (requiredTool(t.block)) required++;
        if (RULES?.[g.id] && RULES[g.id].min !== RULES[g.id].max) ranged++;
        if (registry.makeGenEgg(g.id, 1).typeId === "sg:gen_custom") customEggs++;
    }
    console.log(`# tools: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", ")}; ${required} need a tool (fist = nothing); ${ranged} ranged drops; ${customEggs} eggs are sg:gen_custom (block has no item)`);
}

function placeEgg(id, pos) {
    inv.clearAll();
    inv.setItem(0, registry.makeGenEgg(id, 1));
    owner.selectedSlotIndex = 0;
    const ev = __harness.fireBefore("playerInteractWithBlock", {
        player: owner,
        block: dim.getBlock({ x: pos.x, y: pos.y - 1, z: pos.z }),
        dimension: dim,
        itemStack: inv.getItem(0),
        blockFace: "Up",
        isFirstEvent: true,
    });
    __harness.runTicks(1);
    return ev;
}

// A whole break as the game does it: the before event with what is in hand, the block going, the after
// event. A gen block's drop is made in script inside the after event; a plain vanilla block's drop is
// spawned here (the mock has no loot) exactly as the game would, then collected a tick or three later.
function mine(id, pos, toolId, vanillaDrop) {
    const block = dim.getBlock(pos);
    const broken = block.permutation;
    const itemStack = toolId ? new ItemStack(toolId, 1) : undefined;
    const ev = __harness.fireBefore("playerBreakBlock", { player: owner, block, dimension: dim, itemStack });
    if (ev.cancel) return { cancelled: true };
    const genBlock = broken.type.id === `sg:genblock_${id}` || broken.type.id.startsWith("sg:genblock_");
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: owner, block: dim.getBlock(pos), brokenBlockPermutation: broken, itemStackBeforeBreak: itemStack, dimension: dim });
    const tick = __harness.currentTick;
    if (!genBlock) {
        if (vanillaDrop) dim.spawnItem(new ItemStack(vanillaDrop.item, vanillaDrop.count), centre(pos));
        __harness.runTicks(3);
    }
    return { cancelled: false, genBlock, tick };
}

// Checks one break's result: exactly `want` ({ item, count } or nothing) in the inventory, tagged, and
// nothing left on the ground.
function judge(f, id, want, label) {
    const got = contents(inv);
    const expect = want ? { [want.item]: want.count } : {};
    if (show(got) !== show(expect)) f.add(id, `${label}: wrong drop`, `got ${show(got)}, want ${show(expect)}`);
    else if (want) {
        const lore = genLore(type(id).name);
        for (let i = 0; i < inv.size; i++) {
            const s = inv.getItem(i);
            if (s && JSON.stringify(s.getLore()) !== JSON.stringify([lore])) {
                f.add(id, `${label}: drop not tagged "From: <Name> Generator" (cannot be sold)`, JSON.stringify(s.getLore()));
                break;
            }
        }
    }
}

// --- place ----------------------------------------------------------------------------------------------

test("play: every gen's egg places the gen - its own gen block, a record owned by the placer, the egg used up", () => {
    const f = new Fails("place");
    for (const g of GENS) {
        const ok = { a: false, b: false };
        for (const copy of ["a", "b"]) {
            const pos = g[copy];
            let ev;
            try {
                ev = placeEgg(g.id, pos);
            } catch (e) {
                f.add(g.id, "placing threw", e.message);
                continue;
            }
            if (!ev.cancel) f.add(g.id, "the click was not cancelled (vanilla would place the plain block too)");
            const rec = getGen(dim, pos);
            const blockId = dim.getBlock(pos).typeId;
            if (!rec) {
                f.add(g.id, "no gen record after placing", owner.messages.at(-1));
                continue;
            }
            if (rec.t !== g.id || rec.o !== owner.id) f.add(g.id, "record is wrong", JSON.stringify(rec));
            if (blockId === "minecraft:air") {
                f.add(g.id, "nothing stands there");
                continue;
            }
            if (blockId !== `sg:genblock_${g.id}`) f.add(g.id, "stands as another block, not sg:genblock_<id>", blockId);
            if (inv.getItem(0)) f.add(g.id, "the egg was not used up");
            ok[copy] = true;
        }
        placed.set(g.id, ok);
    }
    f.assert();
});

// --- mine ----------------------------------------------------------------------------------------------

const minedAt = new Map(); // key "id/a" -> { tick, pos, id }

test("play: every gen mined with the right netherite tool gives exactly its own drop, tagged, straight into the inventory", () => {
    const f = new Fails("drop (low roll)");
    setLootRandom(() => 0);
    try {
        for (const g of GENS) {
            if (!placed.get(g.id)?.a) continue;
            const t = type(g.id);
            const want = expectedDrop(t, RULES, "min");
            inv.clearAll();
            const res = mine(g.id, g.a, rightToolId(toolFor(t.block)), want);
            if (res.cancelled) {
                f.add(g.id, "the break was cancelled", owner.messages.at(-1));
                continue;
            }
            minedAt.set(`${g.id}/a`, { tick: res.tick, pos: g.a, id: g.id });
            judge(f, g.id, want, "right tool");
            if (itemsNear(g.a).length) f.add(g.id, "items left on the ground");
            clearGround(g.a);
        }
    } finally {
        setLootRandom();
    }
    f.assert();
});

test("play: a fist gets nothing from a gen whose block needs a tool (and the drop from one that does not)", () => {
    const f = new Fails("fist");
    setLootRandom(() => 0);
    try {
        for (const g of GENS) {
            if (!placed.get(g.id)?.b) continue;
            const t = type(g.id);
            const need = requiredTool(t.block);
            const want = need ? undefined : expectedDrop(t, RULES, "min");
            inv.clearAll();
            const res = mine(g.id, g.b, undefined, want);
            if (res.cancelled) {
                f.add(g.id, "the break was cancelled");
                continue;
            }
            minedAt.set(`${g.id}/b`, { tick: res.tick, pos: g.b, id: g.id });
            judge(f, g.id, want, need ? `fist on a block that needs ${need.kind}` : "fist on a block anything mines");
            if (itemsNear(g.b).length) f.add(g.id, "items left on the ground after a fist");
            clearGround(g.b);
        }
    } finally {
        setLootRandom();
    }
    f.assert();
});

// --- regrow --------------------------------------------------------------------------------------------

test("play: every mined gen regrows as its gen block after exactly its own respawn time, not a tick early", () => {
    const f = new Fails("regrow");
    const pending = new Map();
    let longest = 0;
    for (const [key, m] of minedAt) {
        const t = type(m.id);
        const delay = levels.delayOf(t, getGen(dim, m.pos) ?? {});
        longest = Math.max(longest, m.tick + delay - __harness.currentTick);
        pending.set(key, { ...m, delay, want: registry.placedBlockOf(t) });
        if (!getGen(dim, m.pos)) f.add(m.id, "the gen record vanished when it was mined", key);
    }
    // Gens mined with ticks passing afterwards (only plain-vanilla-block gens: their drop is collected
    // a few ticks later) may already be back; all that can be judged for those is "not early".
    let unjudged = 0;
    for (const [key, p] of pending) {
        const now = dim.getBlock(p.pos).typeId;
        if (now === "minecraft:air") continue;
        const after = __harness.currentTick - p.tick;
        if (after < p.delay) f.add(p.id, "regrew early", `${after} of ${p.delay} ticks`);
        else unjudged++;
        pending.delete(key);
    }
    if (unjudged) f.note(`${unjudged} gen(s) were already back before the watch started (lateness not judged)`);
    for (let i = 0; i <= longest + 2 && pending.size; i++) {
        __harness.runTicks(1);
        for (const [key, p] of pending) {
            const now = dim.getBlock(p.pos).typeId;
            if (now === "minecraft:air") continue;
            const after = __harness.currentTick - p.tick;
            if (now !== p.want) f.add(p.id, "regrew as the wrong block", `${now}, want ${p.want}`);
            if (after < p.delay) f.add(p.id, "regrew early", `${after} of ${p.delay} ticks`);
            else if (after > p.delay + 1) f.add(p.id, "regrew late", `${after} of ${p.delay} ticks`);
            pending.delete(key);
        }
    }
    for (const p of pending.values()) f.add(p.id, "never regrew", `${p.delay} ticks`);
    console.log(`# regrow: waited ${longest + 2} ticks for ${minedAt.size} mined gens`);
    f.assert();
});

// --- after the regrow --------------------------------------------------------------------------------------

test("play: after regrowing, the right tool gets the top of the drop range; a tool of the wrong kind gets nothing", () => {
    const f = new Fails("drop (high roll) / wrong tool");
    setLootRandom(() => 0.999999);
    try {
        for (const g of GENS) {
            const t = type(g.id);
            if (placed.get(g.id)?.a && minedAt.has(`${g.id}/a`)) {
                const want = expectedDrop(t, RULES, "max");
                inv.clearAll();
                const res = mine(g.id, g.a, rightToolId(toolFor(t.block)), want);
                if (res.cancelled) f.add(g.id, "the second break was cancelled");
                else judge(f, g.id, want, "right tool, high roll");
                clearGround(g.a);
            }
            const need = requiredTool(t.block);
            if (need && placed.get(g.id)?.b && minedAt.has(`${g.id}/b`)) {
                inv.clearAll();
                const res = mine(g.id, g.b, wrongToolId(need), undefined);
                if (res.cancelled) f.add(g.id, "the wrong-tool break was cancelled");
                else judge(f, g.id, undefined, `${wrongToolId(need)} on a ${need.kind} block`);
                if (itemsNear(g.b).length) f.add(g.id, "items left on the ground after a wrong tool");
                clearGround(g.b);
            }
        }
    } finally {
        setLootRandom();
    }
    f.assert();
});

test("play: nothing threw while every gen was placed, mined and regrown", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
