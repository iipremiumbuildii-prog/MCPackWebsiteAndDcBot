// Bosses: the class BEGINNER ITEMS (bosses/loot_data.js) and the SUMMON ITEMS (bosses/summon.js).
// Loot: a different seven-slot table per class, valid vanilla ids, named + lored in the class colour,
// rolls = max(1, floor(share / 0.2)), paid never out-powers free (per slot, per stack, durability too).
// Summons: the map is the original add-on's, bosses are summonable BP entities, one name per boss
// everywhere, stacks as in BP/items (1), a use spawns in front and consumes, 30 s cooldown, refused
// in protected zones / others' plots / closed class zones, one sealed boss per player, none near
// another sealed boss, admins anywhere, one click = one use, a failed spawn costs nothing. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_loot.test.mjs
// NOT covered: the bosses themselves (entities, their AI), DROPS-CORE's damage split and payout.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const loot = await import(`${S}bosses/loot_data.js`);
const summon = await import(`${S}bosses/summon.js`);
const { CLASSES, FREE_IDS, PAID_IDS } = await import(`${S}classes/data.js`);
const { createRegion, deleteRegion, setFlag, addOwner } = await import(`${S}world/regions.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
summon.initBossSummons();
summon.initBossSummons(); // twice is harmless (bosses/index.js calls it)

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OW = "minecraft:overworld";
const dim = H.dimension(OW);
const { BOSSES } = await import(`${S}bosses/data.js`);

// The pack's own JSON definitions under BP/<sub> ("items", "entities"), by identifier.
function packDefs(sub, root) {
    const out = new Map();
    const dir = pathJoin(ROOT, "BP", sub);
    for (const ent of existsSync(dir) ? readdirSync(dir, { withFileTypes: true, recursive: true }) : []) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        let def;
        try {
            def = JSON.parse(readFileSync(pathJoin(ent.parentPath ?? ent.path, ent.name), "utf8"))?.[root];
        } catch {
            continue; // guard.mjs reports malformed JSON
        }
        if (def?.description?.identifier) out.set(def.description.identifier, def);
    }
    return out;
}
const PACK_ITEMS = packDefs("items", "minecraft:item");
const PACK_ENTITIES = packDefs("entities", "minecraft:entity");
const plain = (s) => String(s ?? "").replace(/§./g, "");
const shownName = (id) => PACK_ITEMS.get(id)?.components?.["minecraft:display_name"]?.value?.replace(/§./g, "");
// Real stack sizes: the summon items are "minecraft:max_stack_size": 1, so the game can never hold two
// in one slot (new ItemStack(id, 2) throws). The mock does not know that unless told.
for (const [id, def] of PACK_ITEMS) {
    const m = def.components?.["minecraft:max_stack_size"];
    if (Number.isInteger(m?.value ?? m)) H.setMaxStack(id, m?.value ?? m);
}

// ---------- loot ----------

test("every class has its own seven-slot table of valid vanilla items", () => {
    assert.equal(Object.keys(loot.BEGINNER_TABLES).length, CLASSES.length);
    for (const c of CLASSES) {
        const t = loot.BEGINNER_TABLES[c.id];
        assert.ok(t, `no table for ${c.id}`);
        assert.equal(t.length, loot.SLOTS.length, `${c.id}: one entry per slot`);
        for (const en of t) {
            assert.ok(H.knownItemIds.has(en.id), `${c.id}: ${en.id} is not a vanilla item`);
            assert.ok(loot.POWER[en.id] !== undefined, `${c.id}: ${en.id} has no POWER score`);
            assert.ok(en.amount >= 1 && en.amount <= 16, `${c.id}: ${en.id} amount ${en.amount}`);
            assert.ok(en.name && en.lore.length >= 1, `${c.id}: ${en.id} needs a name and lore`);
        }
    }
    const sigs = CLASSES.map((c) => loot.BEGINNER_TABLES[c.id].map((x) => `${x.id}|${x.name}`).join(","));
    assert.equal(new Set(sigs).size, CLASSES.length, "two classes share a table");
    const names = CLASSES.flatMap((c) => loot.BEGINNER_TABLES[c.id].map((x) => x.name));
    assert.equal(new Set(names).size, names.length, "an item name is used by two classes");
    // every class's items differ as a set of vanilla ids + amounts from every other class's
    const kits = CLASSES.map((c) => loot.BEGINNER_TABLES[c.id].map((x) => `${x.id}x${x.amount}`).sort().join(","));
    assert.equal(new Set(kits).size, CLASSES.length, "two classes get the same vanilla items");
});

test("paid classes never out-power free ones (per slot and per roll on average)", () => {
    assert.ok(FREE_IDS.length === 4 && PAID_IDS.length === 3);
    // a stack's worth counts its amount and its item: more of the same, or a better food, is more
    const sp = (id, amount) => loot.stackPower({ id: `minecraft:${id}`, amount });
    assert.ok(sp("cooked_mutton", 6) > sp("cooked_chicken", 6) && sp("wind_charge", 4) > sp("ender_pearl", 2));
    const power = (id, i) => loot.stackPower(loot.BEGINNER_TABLES[id][i]);
    const total = loot.SLOTS.reduce((n, s) => n + s.weight, 0);
    const avg = (id) => loot.SLOTS.reduce((n, s, i) => n + s.weight * power(id, i), 0) / total;
    for (let i = 0; i < loot.SLOTS.length; i++) {
        const freeMin = Math.min(...FREE_IDS.map((id) => power(id, i)));
        for (const id of PAID_IDS) assert.ok(power(id, i) <= freeMin, `${id} slot ${loot.SLOTS[i].slot}: ${power(id, i)} > free ${freeMin}`);
    }
    const freeAvg = Math.min(...FREE_IDS.map(avg));
    for (const id of PAID_IDS) assert.ok(avg(id) <= freeAvg, `${id} averages ${avg(id)} > ${freeAvg}`);
    // the roll count is the same function for everyone (no class argument can raise it)
    for (const share of [0.1, 0.5, 1]) {
        const counts = CLASSES.map((c) => loot.rollBeginnerItems(c.id, share).length);
        assert.equal(new Set(counts).size, 1, `share ${share}: ${counts}`);
    }
});

// Vanilla [kind, max durability] of table gear: POWER ignores durability; only same kinds compare.
const GEAR = Object.fromEntries([
    ["melee", 250, "iron_sword iron_axe"], ["ranged", 384, "bow"], ["ranged", 465, "crossbow"], ["shield", 336, "shield"],
    ["pickaxe", 250, "iron_pickaxe"], ["armour", 165, "iron_helmet chainmail_helmet"], ["armour", 240, "iron_chestplate chainmail_chestplate"],
    ["armour", 225, "iron_leggings chainmail_leggings"], ["armour", 195, "iron_boots chainmail_boots"], ["armour", 77, "golden_helmet"],
    ["armour", 112, "golden_chestplate"], ["armour", 105, "golden_leggings"], ["armour", 91, "golden_boots"],
].flatMap(([kind, dura, ids]) => ids.split(" ").map((id) => [`minecraft:${id}`, [kind, dura]])));
const DURABLE = /(sword|axe|bow|shield|helmet|chestplate|leggings|boots|shovel|hoe|trident|mace|elytra)$/;

test("paid gear never outlasts free gear of the same kind in its slot (durability counts too)", () => {
    const problems = [];
    loot.SLOTS.forEach(({ slot }, i) => {
        for (const [pid, pe, pg] of PAID_IDS.map((id) => [id, loot.BEGINNER_TABLES[id][i], GEAR[loot.BEGINNER_TABLES[id][i].id]])) {
            assert.ok(pg || !DURABLE.test(pe.id), `${pe.id}: add its kind and vanilla durability to GEAR in this test`);
            for (const [fid, fe, fg] of FREE_IDS.map((id) => [id, loot.BEGINNER_TABLES[id][i], GEAR[loot.BEGINNER_TABLES[id][i].id]])) {
                if (pg && fg?.[0] === pg[0] && pg[1] * pe.amount > fg[1] * fe.amount) problems.push(`${pid} ${slot}: ${pe.id} (${pg[1]}) outlasts ${fid}'s ${fe.id} (${fg[1]})`);
            }
        }
    });
    assert.deepEqual(problems, [], `paid must be at or below the weakest free entry of its slot (loot_data.js):\n${problems.join("\n")}`);
});

test("rolls = max(1, floor(share / 0.2)), 1..5", () => {
    const cases = [[0, 1], [0.05, 1], [0.19, 1], [0.2, 1], [0.39, 1], [0.4, 2], [0.6, 3], [0.79, 3], [0.8, 4], [0.99, 4], [1, 5], [3, 5], [-1, 1], [NaN, 1], [undefined, 1]];
    for (const [share, n] of cases) assert.equal(loot.rollCount(share), n, `share ${share}`);
    for (const [share, n] of cases) assert.equal(loot.rollBeginnerItems("ironroot", share).length, n, `items for share ${share}`);
});

test("items are the class's own, named and lored in the class colour", () => {
    for (const c of CLASSES) {
        const table = loot.BEGINNER_TABLES[c.id];
        let k = 0;
        const rng = () => ((k++ * 0.137) % 1);
        const items = loot.rollBeginnerItems(c.id, 1, rng);
        assert.equal(items.length, 5);
        for (const it of items) {
            assert.ok(it instanceof ItemStack);
            const en = table.find((x) => x.id === it.typeId && it.nameTag === `§r${c.color}${x.name}`);
            assert.ok(en, `${c.id}: ${it.typeId} ${it.nameTag} is not in its table`);
            assert.equal(it.amount, en.amount);
            const lore = it.getLore();
            assert.ok(lore.includes(`${c.color}${c.name} beginner item`), `${c.id}: lore ${JSON.stringify(lore)}`);
            for (const l of lore) assert.ok(l.length <= 50 && !/§[08]/.test(l), `lore line ${JSON.stringify(l)}`);
        }
    }
    assert.deepEqual(loot.rollBeginnerItems("nobody", 1), []);
    assert.deepEqual(loot.rollBeginnerItems(undefined, 1), []);
});

test("weighted picks: rng 0 -> weapon, rng ~1 -> utility, frequencies follow the weights", () => {
    assert.equal(loot.pickSlot(() => 0), 0);
    assert.equal(loot.pickSlot(() => 0.9999999), loot.SLOTS.length - 1);
    const counts = new Array(loot.SLOTS.length).fill(0);
    const N = 20000;
    for (let i = 0; i < N; i++) counts[loot.pickSlot(() => (i + 0.5) / N)]++;
    const total = loot.SLOTS.reduce((n, s) => n + s.weight, 0);
    loot.SLOTS.forEach((s, i) => assert.ok(Math.abs(counts[i] / N - s.weight / total) < 0.001, `${s.slot}: ${counts[i]}`));
    // the same roll gives each class a different item
    const first = CLASSES.map((c) => loot.rollBeginnerItems(c.id, 0.1, () => 0)[0].nameTag);
    assert.equal(new Set(first).size, CLASSES.length);
});

// ---------- summons ----------

// The original add-on's items: which ones ran "summon <entity>" from their on_use event.
function originalSummons(dir) {
    const out = {};
    for (const ent of readdirSync(dir, { withFileTypes: true, recursive: true })) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        const item = JSON.parse(readFileSync(pathJoin(ent.parentPath ?? ent.path, ent.name), "utf8"))["minecraft:item"];
        for (const ev of Object.values(item?.events ?? {})) {
            for (const cmd of ev?.run_command?.command ?? []) {
                const m = /^\s*summon\s+(\S+)/.exec(cmd);
                if (m) out[item.description.identifier] = m[1];
            }
        }
    }
    return out;
}

test("the summon map is exactly the original add-on's summon commands (plus SkyGen's own direct ones)", () => {
    const src = pathJoin(ROOT, "..", "bosses", "be", "all bosses BE", "items");
    const ported = Object.entries(summon.SUMMONS).filter(([, v]) => !v.direct);
    if (existsSync(src)) {
        const orig = originalSummons(src);
        assert.deepEqual(Object.fromEntries(ported.map(([k, v]) => [k, v.entity])), orig);
    } else console.log("# original add-on source not on disk - map not re-checked");
    // Once PORT has shipped them: every summon item is a BP item and every boss a summonable BP entity.
    const packItems = new Set([...H.knownItemIds].filter((id) => id.startsWith("tnt:")));
    if (packItems.size) {
        for (const [id] of ported) assert.ok(packItems.has(id), `${id} is not in BP/items`);
    } else console.log("# no tnt: items in BP/items yet (PORT) - item presence not checked");
    for (const [id, def] of Object.entries(summon.SUMMONS)) {
        if (def.direct) assert.ok(PACK_ITEMS.has(id) && def.name && def.entity.startsWith("sg:"), `${id}: a BP item summoning an sg: boss`);
        else assert.ok(def.name && def.entity.startsWith("tnt:"), id);
        // the boss must exist in BP/entities and be summonable, or every use says it "could not appear"
        const ent = PACK_ENTITIES.get(def.entity);
        assert.ok(ent, `${id}: ${def.entity} is not in BP/entities`);
        assert.equal(ent.description.is_summonable, true, `${id}: ${def.entity} is not "is_summonable": true`);
    }
});

let n = 0;
function player(opts = {}) {
    return H.addPlayer({ name: `Summoner${++n}`, location: { x: 1000 * n + 0.5, y: 65, z: 0.5 }, ...opts });
}
// Puts a stack in the player's hand. Never a stack the game could not hold (summon items stack to 1).
function give(p, id, amount = 1) {
    const stack = new ItemStack(id, amount);
    assert.ok(amount <= stack.maxAmount, `test bug: ${id} stacks to ${stack.maxAmount}, not ${amount}`);
    p.getComponent("minecraft:inventory").container.setItem(p.selectedSlotIndex, stack);
}
function hand(p) {
    return p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
}
function bosses(type) {
    return dim.getEntities({}).filter((e) => e.typeId === type);
}
function nearest(p, type, radius = 6) {
    return dim.getEntities({ location: p.location, maxDistance: radius }).find((e) => e.typeId === type);
}
const use = (p, typeId) => H.fireAfter("itemUse", { source: p, itemStack: { typeId } });
const DEMON = "tnt:invocar_boss";
const DEMON_E = "tnt:lord_demon_selado";

test("a use spawns the boss in front of the player and consumes one", () => {
    const p = player();
    give(p, DEMON);
    const before = bosses(DEMON_E).length;
    use(p, DEMON);
    const now = bosses(DEMON_E);
    assert.equal(now.length, before + 1);
    const b = now[now.length - 1];
    assert.deepEqual({ x: b.location.x, z: b.location.z }, { x: p.location.x, z: p.location.z + 3 });
    assert.equal(hand(p), undefined, "item consumed");
    // it is sealed: the line names the boss as the player sees it and the item that wakes it
    assert.ok(p.messages.some((m) => m.includes("sealed Demon King") && m.includes("Demon King's Eye")), p.messages.join("|"));
    assert.ok(!p.messages.some((m) => /Demon Lord|is coming/.test(m)), p.messages.join("|"));
    // summon items stack to 1: every use empties the hand
    const q = player();
    give(q, "tnt:invocar_boss_golem_shadow");
    use(q, "tnt:invocar_boss_golem_shadow");
    assert.equal(hand(q), undefined, "item consumed");
    assert.equal(bosses("tnt:golem_shadow_selado").length, 1);
    assert.ok(q.messages.some((m) => m.includes("sealed Shadow Golem") && m.includes("Rebirth Crystal")), q.messages.join("|"));
    const r = player();
    give(r, "tnt:portal");
    use(r, "tnt:portal");
    assert.equal(bosses("tnt:pedra").length, 1);
    assert.equal(hand(r), undefined, "item consumed");
    assert.ok(r.messages.some((m) => m.includes("Portal Stone") && m.includes("7 Eyes of Ender") && m.includes("Ender Warlord")), r.messages.join("|"));
    assert.ok(!r.messages.some((m) => m.includes("Ender Rift")), r.messages.join("|"));
    assert.equal(summon.trySummon(r, "minecraft:stick"), "none");
});

test("one name per boss: bosses/data.js, the summon line, the summon + wake items and the nameplates", () => {
    const langFile = pathJoin(ROOT, "RP", "texts", "en_US.lang");
    const lines = existsSync(langFile) ? readFileSync(langFile, "utf8").split(/\r?\n/) : [];
    const lang = new Map(lines.map((l) => /^([^#=\s][^=]*)=([^\t]*)/.exec(l)).filter(Boolean).map((m) => [m[1].trim(), m[2].trim()]));
    const problems = [];
    for (const [id, def] of Object.entries(summon.SUMMONS)) {
        const boss = BOSSES.find((b) => b.sealed.includes(def.entity) || (def.direct && b.fight[0] === def.entity));
        assert.ok(boss, `${def.entity} is no boss's sealed form (or, direct, first fight form) in bosses/data.js`);
        const p = player();
        if (def.direct) for (let k = 0; k < 70; k++) H.setBlock(OW, { x: Math.floor(p.location.x) + (k % 7) - 3, y: 64, z: Math.floor(k / 7) - 3 }, "minecraft:stone"); // solid ground for a direct summon
        give(p, id);
        const m0 = p.messages.length;
        assert.equal(summon.trySummon(p, id), "ok", id);
        const said = p.messages.slice(m0).map(plain).join(" ");
        if (!said.includes(boss.name)) problems.push(`${id}: the chat line does not say "${boss.name}": ${said}`);
        if (/(?:^|[.!?]\s+)[a-z]/.test(said)) problems.push(`${id}: a sentence starts in lower case: ${said}`);
        if (shownName(id) !== `Summon ${boss.name}`) problems.push(`${id}: item display_name "${shownName(id)}", not "Summon ${boss.name}"`);
        for (const [form, shown] of boss.fight.map((f) => [f, lang.get(`entity.${f}.name`)])) {
            if (shown !== undefined && !shown.includes(boss.name)) problems.push(`${form}: nameplate "${shown}" does not say "${boss.name}"`);
        }
        // the pack item that wakes it (the sealed form's minecraft:interact) is named as the game shows it
        const src = JSON.stringify(PACK_ENTITIES.get(def.entity) ?? {});
        for (const [, wake] of src.matchAll(/"test":"has_equipment"[^}]*?"value":"(tnt:[^"]+)"/g)) {
            if (shownName(wake) && !said.includes(shownName(wake))) problems.push(`${id}: the chat line does not name the wake item "${shownName(wake)}": ${said}`);
        }
    }
    assert.deepEqual(problems, [], problems.join("\n"));
});

test("blocked ahead: the spot moves closer, then to the player's feet", () => {
    const p = player();
    const { x, z } = { x: Math.floor(p.location.x), z: Math.floor(p.location.z) };
    for (const d of [3, 2]) H.setBlock(OW, { x, y: 65, z: z + d }, "minecraft:stone");
    assert.deepEqual(summon.spawnSpot(p), { x: x + 0.5, y: 65, z: z + 1.5 });
    H.setBlock(OW, { x, y: 66, z: z + 1 }, "minecraft:stone");
    assert.deepEqual(summon.spawnSpot(p), { ...p.location });
});

test("30 s cooldown per player; refused uses keep the item", () => {
    const p = player();
    give(p, DEMON);
    assert.equal(summon.trySummon(p, DEMON), "ok");
    assert.equal(hand(p), undefined, "item consumed");
    give(p, DEMON); // their next summon item (they do not stack)
    H.runTicks(20);
    assert.equal(summon.trySummon(p, DEMON), "cooldown");
    assert.equal(hand(p)?.typeId, DEMON, "a refused use keeps the item");
    assert.ok(p.messages.at(-1).includes("29s"), p.messages.at(-1));
    const other = player();
    give(other, DEMON);
    assert.equal(summon.trySummon(other, DEMON), "ok", "the cooldown is per player");
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS - 20);
    nearest(p, DEMON_E).remove(); // its first boss is gone (one sealed boss per player: tested below)
    assert.equal(summon.trySummon(p, DEMON), "ok");
    assert.equal(hand(p), undefined, "item consumed");
});

test("refused in a protected zone and in someone else's plot; allowed for its owner and for admins", () => {
    const p = player();
    const base = { x: Math.floor(p.location.x), y: 65, z: 0 };
    createRegion("boss_spawnzone", dim, { x: base.x - 10, y: 0, z: -10 }, { x: base.x + 10, y: 120, z: 10 });
    setFlag("boss_spawnzone", "build", false);
    give(p, DEMON);
    const before = bosses(DEMON_E).length;
    assert.equal(summon.trySummon(p, DEMON), "protected");
    assert.equal(hand(p)?.typeId, DEMON, "not consumed");
    assert.equal(bosses(DEMON_E).length, before);
    assert.ok(p.messages.at(-1).includes("protected zone"));
    H.runTicks(20); // past the 10-tick click dedupe only, far inside the 30 s cooldown
    // it started no cooldown: as its owner (a plot holder) the same spot works at once
    addOwner("boss_spawnzone", p.id, p.name);
    assert.equal(summon.trySummon(p, DEMON), "ok");
    // a stranger on that plot is refused
    const stranger = player({ location: { x: p.location.x, y: 65, z: 0.5 } });
    give(stranger, DEMON);
    H.runTicks(20);
    assert.equal(summon.trySummon(stranger, DEMON), "protected");
    // standing outside, aiming the spawn INTO the plot is refused too
    const edge = player({ location: { x: base.x + 0.5, y: 65, z: -11.5 } });
    give(edge, DEMON);
    assert.equal(summon.trySummon(edge, DEMON), "protected");
    // an admin summons anywhere
    stranger.addTag("sgadmin");
    H.runTicks(20);
    assert.equal(summon.trySummon(stranger, DEMON), "ok");
    deleteRegion("boss_spawnzone");
});

test("itemUse + a block click on the same tick count once; not holding it does nothing", () => {
    const p = player();
    give(p, DEMON);
    const before = bosses(DEMON_E).length;
    const m0 = p.messages.length;
    use(p, DEMON);
    assert.equal(hand(p), undefined, "item consumed");
    // a second summon item is in hand when the same click's block event arrives: it must not act
    give(p, DEMON);
    H.fireAfter("playerInteractWithBlock", { player: p, isFirstEvent: true, beforeItemStack: { typeId: DEMON }, itemStack: { typeId: DEMON }, block: dim.getBlock({ x: 0, y: 64, z: 0 }) });
    assert.equal(bosses(DEMON_E).length, before + 1);
    assert.equal(hand(p)?.typeId, DEMON, "the second item is untouched");
    assert.equal(p.messages.length, m0 + 1, `one line for one click: ${p.messages.slice(m0).join("|")}`);
    // a held-button repeat never summons (the last boss is gone, so only isFirstEvent stops it)
    nearest(p, DEMON_E).remove();
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);
    H.fireAfter("playerInteractWithBlock", { player: p, isFirstEvent: false, beforeItemStack: { typeId: DEMON }, itemStack: { typeId: DEMON }, block: dim.getBlock({ x: 0, y: 64, z: 0 }) });
    assert.equal(bosses(DEMON_E).length, before);
    assert.equal(hand(p)?.typeId, DEMON, "a repeat takes nothing");
    // the event names the item but the hand holds something else (moved away)
    const q = player();
    give(q, "minecraft:stick");
    assert.equal(summon.trySummon(q, DEMON), "missing");
    assert.equal(bosses(DEMON_E).length, before);
});

test("a spawn the engine refuses costs nothing and starts no cooldown", () => {
    const p = player();
    give(p, DEMON);
    const orig = p.dimension.spawnEntity;
    p.dimension.spawnEntity = () => {
        throw new Error("EntitySpawnError");
    };
    try {
        assert.equal(summon.trySummon(p, DEMON), "failed");
    } finally {
        p.dimension.spawnEntity = orig;
    }
    assert.equal(hand(p)?.typeId, DEMON);
    H.runTicks(20);
    assert.equal(summon.trySummon(p, DEMON), "ok");
    assert.equal(hand(p), undefined);
    assert.deepEqual(H.getExceptions(), []);
});

const zones = await import(`${S}classes/zones.js`);
const cstate = await import(`${S}classes/state.js`);

test("never inside (or at the edge of) a class zone the player may not enter; members may", () => {
    const [A, B] = CLASSES.filter((c) => !c.paid);
    const p = player(); // faces +z, the spot is 3 ahead
    const bx = Math.floor(p.location.x);
    assert.ok(zones.setZoneBox(A.id, OW, { x: bx - 5, y: 60, z: 3 }, { x: bx + 5, y: 75, z: 12 }).ok);
    try {
        // classless, standing outside and aiming the boss in
        give(p, DEMON);
        const before = bosses(DEMON_E).length;
        assert.equal(summon.trySummon(p, DEMON), "zone");
        assert.equal(hand(p)?.typeId, DEMON, "not consumed");
        assert.equal(bosses(DEMON_E).length, before);
        assert.ok(p.messages.at(-1).includes(`${A.name} zone`), p.messages.at(-1));
        // the spot one block short of the face still touches it
        const q = player({ location: { x: p.location.x, y: 65, z: -0.5 } });
        give(q, DEMON);
        assert.equal(summon.spawnSpot(q).z, 2.5);
        assert.equal(summon.trySummon(q, DEMON), "zone");
        // another class is kept out the same way
        const b = player({ location: { ...p.location } });
        assert.ok(cstate.joinClass(b, B.id));
        give(b, DEMON);
        assert.equal(summon.trySummon(b, DEMON), "zone");
        // a member of the zone's class may
        const m = player({ location: { ...p.location } });
        assert.ok(cstate.joinClass(m, A.id));
        give(m, DEMON);
        assert.equal(summon.trySummon(m, DEMON), "ok");
        // standing inside, aiming out: refused too
        const inside = player({ location: { x: p.location.x, y: 65, z: 11.5 } });
        give(inside, DEMON);
        assert.equal(summon.trySummon(inside, DEMON), "zone");
        assert.equal(bosses(DEMON_E).length, before + 1);
        // an admin may
        const admin = player({ location: { ...p.location } });
        admin.addTag("sgadmin");
        give(admin, DEMON);
        assert.equal(summon.trySummon(admin, DEMON), "ok");
    } finally {
        zones.clearClassZone(A.id);
    }
});

test("one sealed boss per player: the next waits until it wakes (followed through the Portal Stone)", () => {
    const p = player();
    give(p, DEMON);
    assert.equal(summon.trySummon(p, DEMON), "ok");
    give(p, DEMON); // their next summon item
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);
    assert.equal(summon.trySummon(p, DEMON), "waiting");
    assert.equal(hand(p)?.typeId, DEMON, "not consumed");
    assert.ok(p.messages.at(-1).includes("still sealed"), p.messages.at(-1));
    // a relog does not free it
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);
    assert.equal(summon.trySummon(p, DEMON), "waiting");
    // woken (the sealed form becomes the real boss): free again
    const sealed = nearest(p, DEMON_E);
    const at = { ...sealed.location };
    sealed.remove();
    H.spawnEntity("tnt:lord_demon", OW, at);
    H.runTicks(20);
    assert.equal(summon.trySummon(p, DEMON), "ok");
    assert.equal(hand(p), undefined, "item consumed");
    // the Portal Stone is a new entity with every eye; it still counts until the Warlord is out
    const r = player();
    give(r, "tnt:portal");
    assert.equal(summon.trySummon(r, "tnt:portal"), "ok");
    give(r, "tnt:portal");
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);
    let stone = nearest(r, "tnt:pedra");
    const spot = { ...stone.location };
    stone.remove();
    stone = H.spawnEntity("tnt:pedra_1", OW, spot);
    assert.equal(summon.trySummon(r, "tnt:portal"), "waiting");
    stone.remove();
    H.spawnEntity("tnt:boss_enderman", OW, spot);
    H.runTicks(20);
    assert.equal(summon.trySummon(r, "tnt:portal"), "ok");
});

test("no summon within SEALED_NEAR blocks of any sealed boss (admins excepted)", () => {
    const a = player();
    give(a, DEMON);
    assert.equal(summon.trySummon(a, DEMON), "ok");
    const b = player({ location: { x: a.location.x + 6, y: 65, z: 0.5 } });
    give(b, DEMON);
    assert.equal(summon.trySummon(b, DEMON), "crowded");
    assert.equal(hand(b)?.typeId, DEMON, "not consumed");
    const far = player({ location: { x: a.location.x + summon.SEALED_NEAR + 4, y: 65, z: 0.5 } });
    give(far, DEMON);
    assert.equal(summon.trySummon(far, DEMON), "ok");
    const admin = player({ location: { x: a.location.x + 2, y: 65, z: 0.5 } });
    admin.addTag("sgadmin");
    give(admin, DEMON);
    assert.equal(summon.trySummon(admin, DEMON), "ok");
    assert.deepEqual(H.getExceptions(), []);
});

run();
