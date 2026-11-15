// Bosses, SkyGen's own (sg:): the Hollow Wraith and the Seedstone Colossus (BP/entities/bosses_new,
// RP/**/bosses_new) as first-class bosses next to the ported tnt: ones. Data: in BOSSES / BOSS_IDS,
// pools above every ported boss (Colossus biggest), a lot of health, a boss bar, the "monster" family
// that lets class abilities hit them (the ported fight forms too), no griefing, valid formats, every
// BP/RP reference resolving (bosses_new_lib.mjs). Fights: each contributor's OWN class dust + beginner
// items by share, classless money, {bosskills}, the Colossus's death prop (and its script fallback)
// paying nothing more, the Wraith's shades never counting. Summons: straight into the fight, in front,
// one taken; one live summoned boss per player; not near a fighting boss; the build / zone / class-zone
// / cooldown rules; admins anywhere. Admin: listed with pools and icons, editable. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_new.test.mjs
// NOT covered: the bosses' AI and looks in game (static checks only), sounds (tools/bosses_new/check_sounds.mjs).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import * as L from "./bosses_new_lib.mjs";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const data = await import(`${S}bosses/data.js`);
const tracker = await import(`${S}bosses/tracker.js`);
const config = await import(`${S}bosses/config.js`);
const admin = await import(`${S}bosses/admin.js`);
const summon = await import(`${S}bosses/summon.js`);
const deathprop = await import(`${S}bosses/deathprop.js`);
const loot = await import(`${S}bosses/loot_data.js`);
const state = await import(`${S}classes/state.js`);
const safety = await import(`${S}classes/abilities_safety.js`);
const zones = await import(`${S}classes/zones.js`);
const { DUST_ID } = await import(`${S}classes/forge_data.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { getMoney } = await import(`${S}core/money.js`);
const { getStat } = await import(`${S}core/stats.js`);
const { buttonText } = await import(`${S}core/ui.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { createRegion, deleteRegion, setFlag } = await import(`${S}world/regions.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
for (const c of CLASSES) H.setMaxStack(DUST_ID(c.id), 64);

const OW = "minecraft:overworld";
const dim = H.dimension(OW);
const WRAITH = data.bossById("hollow_wraith");
const COLOSSUS = data.bossById("seedstone_colossus");
const NEW = [WRAITH, COLOSSUS];
const PORTED = data.BOSSES.filter((b) => !NEW.includes(b));
const BP_ENT = L.defs("BP/entities", "minecraft:entity");
const RP_ENT = L.defs("RP/entity", "minecraft:client_entity");
const BP_ITEMS = L.defs("BP/items", "minecraft:item");
const NEW_BP = [...BP_ENT].filter(([, v]) => v.file.startsWith("BP/entities/bosses_new/"));
const ITEMS = { wraith: "sg:summon_wraith", colossus: "sg:summon_colossus" };
for (const [id, v] of BP_ITEMS) if (Number.isInteger(v.def.components?.["minecraft:max_stack_size"])) H.setMaxStack(id, v.def.components["minecraft:max_stack_size"]);

// ---- players, boss forms and fights (as scenario.bosses.test.mjs) ----
let spot = 0;
function join(name, classId, op = false) {
    const p = H.addPlayer({ name, op, location: { x: spot, y: 65, z: 0 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    H.runTicks(2);
    inv(p).clearAll();
    p.messages.length = 0;
    return p;
}
const micro = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
};
async function settle(ticks = 2) {
    for (let i = 0; i < 3; i++) {
        await micro();
        H.runTicks(ticks);
    }
    await micro();
}
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    assert.deepEqual(H.getWarnings().filter((w) => String(w).includes("bosses")), [], `${label} bosses warnings`);
    ui.clear();
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);
const dust = (p, classId) => count(p, DUST_ID(classId));
const anyDust = (p) => CLASSES.reduce((n, c) => n + dust(p, c.id), 0);
const said = (p, re) => p.messages.some((m) => re.test(L.plain(m)));
const nonDust = (p) => slots(p).filter((s) => s && !s.typeId.startsWith("sg:dust_"));
const entryOf = (table, s) => table.find((x) => x.id === s.typeId && String(s.nameTag ?? "").endsWith(x.name));
const rollsIn = (stacks, table) => stacks.reduce((n, s) => n + s.amount / (entryOf(table, s)?.amount ?? NaN), 0);
function form(typeId, at, hp = 100) {
    const e = H.spawnEntity(typeId, OW, at);
    e.__hp = { currentValue: hp, effectiveMax: hp };
    e.getComponent = (id) => (id === "minecraft:health" ? e.__hp : undefined);
    return e;
}
const summoned = (e) => (H.fireAfter("entitySpawn", { entity: e, cause: "Spawned" }), e);
function hit(entity, source, damage) {
    entity.__hp.currentValue = Math.max(0, entity.__hp.currentValue - damage);
    H.fireAfter("entityHurt", { hurtEntity: entity, damage, damageSource: { cause: "entityAttack", ...source } });
}
const by = (player) => ({ damagingEntity: player });
function die(entity) {
    entity.isValid = false;
    H.fireAfter("entityDie", { deadEntity: entity, damageSource: { cause: "entityAttack" } });
}
function transform(from, typeId, hp) {
    from.isValid = false;
    const to = form(typeId, from.location, hp);
    H.fireAfter("entitySpawn", { entity: to, cause: "Transformed" });
    return to;
}
function arena() {
    spot += 500;
    return { x: spot, y: 65, z: 0 };
}
function fight(entity, plan) {
    for (const [p, d] of plan) hit(entity, by(p), d);
    die(entity);
}
const props = (at) => dim.getEntities({ type: "sg:colossus_death", location: at, maxDistance: 4 });
const hp = (id) => BP_ENT.get(id).def.components["minecraft:health"];
const families = (id) => BP_ENT.get(id)?.def.components?.["minecraft:type_family"]?.family ?? [];

// ---------------------------------------------------------------------------------------------- data
test("data: both are bosses (BOSS_IDS, own chains), pools above every ported boss, Colossus the biggest", () => {
    assert.deepEqual(NEW.map((b) => b && b.name), ["Hollow Wraith", "Seedstone Colossus"]);
    for (const id of ["sg:boss_wraith", "sg:boss_colossus"]) assert.ok(data.BOSS_IDS.includes(id), `${id} pays out`);
    const top = Math.max(...PORTED.map((b) => b.pool));
    assert.ok(top < WRAITH.pool && WRAITH.pool < COLOSSUS.pool, `pools: ported ${top} < Wraith ${WRAITH.pool} < Colossus ${COLOSSUS.pool}`);
    assert.ok(Math.max(...PORTED.map((b) => b.money)) < WRAITH.money && WRAITH.money < COLOSSUS.money, "money pools too");
    const c = data.formOf("sg:boss_colossus");
    assert.ok(c.kind === "fight" && c.final && c.entry && c.next === "sg:colossus_death", "Colossus: one fight form, then its prop");
    assert.equal(data.formOf("sg:colossus_death").kind, "prop");
    const w = data.formOf("sg:boss_wraith");
    assert.ok(w.kind === "fight" && w.final && w.entry && w.next === undefined, "Wraith: one fight form, no prop");
    for (const id of ["sg:hollow_shade", "sg:wraith_bolt", "sg:colossus_shard"]) assert.equal(data.formOf(id), undefined, `${id} is no boss form`);
    for (const [from, prop] of Object.entries(deathprop.SCRIPT_PROPS)) {
        assert.ok(data.formOf(from)?.final && data.formOf(from).boss.props.includes(prop), `deathprop: ${from} -> ${prop} is its boss's prop`);
    }
    for (const b of data.BOSSES) assert.ok(b.icon && L.textureExists(b.icon), `${b.name}: admin icon ${b.icon}`);
});

test("entity JSON: a lot of health, a boss bar with the boss's name, monster family, no loot, summonable, valid format", () => {
    for (const [b, id, want] of [[WRAITH, "sg:boss_wraith", 2400], [COLOSSUS, "sg:boss_colossus", 3200]]) {
        const e = BP_ENT.get(id);
        assert.ok(e, `${id} has a BP entity file`);
        const c = e.def.components;
        assert.deepEqual([hp(id).value, hp(id).max], [want, want], `${id} health`);
        assert.ok(want >= Math.max(...PORTED.flatMap((p) => p.fight).map((f) => hp(f).max)), `${id}: at least any ported form's health`);
        assert.equal(L.plain(c["minecraft:boss"]?.name), b.name, `${id}: boss bar`);
        assert.ok(c["minecraft:boss"].hud_range >= 32, `${id}: boss bar range`);
        assert.ok(families(id).includes("monster"), `${id}: monster family`);
        assert.equal(c["minecraft:loot"]?.table, "loot_tables/empty.json", `${id}: no loot of its own`);
        assert.equal(e.def.description.is_summonable, true, `${id}: summonable (the summon item spawns it)`);
    }
    const GRIEF = /"minecraft:explode"|"breaks_blocks"\s*:\s*true|"catch_fire"\s*:\s*true|"fire_affected_by_griefing"|enderman_(take|leave)_block|"minecraft:behavior\.(break_door|place_block|take_block|raid_garden|eat_block)"|minecraft:(fire|lava|flowing_lava)"/;
    for (const [id, e] of NEW_BP) {
        assert.ok(!GRIEF.test(e.text), `${id}: nothing that breaks, burns or places blocks`);
        assert.ok(L.versionAtMost(e.json.format_version, "1.26.51"), `${id}: format_version ${e.json.format_version} runs on 1.26.51`);
        assert.ok(RP_ENT.has(id), `${id} has an RP client entity`);
        const groups = new Set(Object.keys(e.def.component_groups ?? {}));
        const events = new Set(Object.keys(e.def.events ?? {}));
        for (const m of e.text.matchAll(/"event"\s*:\s*"([^"]+)"/g)) assert.ok(events.has(m[1]), `${id}: event ${m[1]} is defined`);
        for (const ev of Object.values(e.def.events ?? {})) {
            for (const g of JSON.stringify(ev).matchAll(/"component_groups":\[([^\]]*)\]/g)) {
                for (const n of JSON.parse(`[${g[1]}]`)) assert.ok(groups.has(n), `${id}: component group ${n}`);
            }
        }
        for (const m of e.text.matchAll(/"(?:def|entity_type|into)"\s*:\s*"(sg:[^"<]+)/g)) assert.ok(BP_ENT.has(m[1]), `${id} -> ${m[1]} exists`);
    }
});

test("classes: every boss's fight forms (ported ones too) and the Wraith's shades are hostile to class abilities", () => {
    const caster = H.addPlayer({ name: "Caster", location: { x: -900, y: 65, z: 0 } });
    const ids = [...data.BOSSES.flatMap((b) => b.fight), "sg:hollow_shade"];
    for (const id of ids) {
        assert.ok(families(id).includes("monster"), `${id}: the "monster" family (canHarm -> isHostile)`);
        const e = H.spawnEntity(id, OW, { x: -900, y: 65, z: 5 });
        e.getComponent = (c) => (c === "minecraft:type_family" ? { hasTypeFamily: (f) => families(id).includes(f) } : undefined);
        assert.equal(safety.canHarm(caster, e), true, `${id}: a class ability may hit it`);
        e.remove();
    }
});

test("RP: every geometry, texture, animation, controller, render controller, effect, icon, lang line and recipe resolves", () => {
    const geos = L.geometries();
    const anims = L.keysOf("RP/animations", "animations");
    const ctrls = L.keysOf("RP/animation_controllers", "animation_controllers");
    const renders = L.keysOf("RP/render_controllers", "render_controllers");
    const MATERIALS = new Set(["entity", "entity_alphatest", "entity_alphablend", "entity_emissive", "entity_emissive_alpha", "entity_emissive_alpha_one_sided", "entity_alphatest_one_sided", "entity_nocull"]);
    const lang = L.lang();
    const problems = [];
    const need = (ok, what) => {
        if (!ok) problems.push(what);
        return !!ok;
    };
    for (const [id, bp] of NEW_BP) {
        const d = RP_ENT.get(id).def.description;
        const geo = geos.get(d.geometry?.default);
        need(geo, `${id}: geometry ${d.geometry?.default}`);
        for (const t of Object.values(d.textures ?? {})) need(L.textureExists(t), `${id}: texture ${t}`);
        for (const m of Object.values(d.materials ?? {})) need(MATERIALS.has(m), `${id}: material ${m}`);
        for (const r of d.render_controllers ?? []) {
            const rid = typeof r === "string" ? r : Object.keys(r)[0];
            need(rid === "controller.render.default" || renders.has(rid), `${id}: render controller ${rid}`);
        }
        const map = d.animations ?? {};
        for (const a of d.scripts?.animate ?? []) need(map[typeof a === "string" ? a : Object.keys(a)[0]], `${id}: animate ${JSON.stringify(a)}`);
        const uses = { names: [], particles: [], sounds: [], bones: [] };
        for (const [short, full] of Object.entries(map)) {
            const src = full.startsWith("controller.") ? ctrls.get(full) : anims.get(full);
            if (!need(src, `${id}: ${short} -> ${full}`)) continue;
            const u = full.startsWith("controller.") ? L.controllerUses(src) : L.animUses(src);
            for (const k of Object.keys(uses)) uses[k].push(...(u[k] ?? []));
        }
        for (const n of uses.names) need(map[n], `${id}: a controller plays "${n}", not in its animations`);
        for (const [fx, loc] of uses.particles) {
            need(d.particle_effects?.[fx], `${id}: particle effect "${fx}"`);
            if (loc && geo) need(geo.locators.has(loc), `${id}: locator ${loc}`);
        }
        for (const fx of uses.sounds) need(d.sound_effects?.[fx], `${id}: sound effect "${fx}"`);
        if (geo) for (const bone of uses.bones) need(geo.bones.has(bone), `${id}: animated bone ${bone}`);
        need(lang.get(`entity.${id}.name`), `${id}: lang entity.${id}.name`);
        if (bp.def.description.is_spawnable) need(lang.get(`item.spawn_egg.entity.${id}.name`), `${id}: spawn egg lang line`);
    }
    const atlas = L.readJson("RP/textures/item_texture.json").texture_data;
    const recipes = L.recipesByResult();
    for (const id of Object.keys(summon.SUMMONS)) {
        const def = BP_ITEMS.get(id)?.def;
        if (!need(def, `${id}: a BP item`)) continue;
        need(def.description.menu_category?.category === "items", `${id}: in the creative menu's items category`);
        const key = def.components["minecraft:icon"]?.textures?.default;
        need(atlas[key] && L.textureExists(atlas[key].textures), `${id}: icon ${key}`);
        const r = recipes.get(id); // every summon item is crafted, like the ported ones
        if (!need(r, `${id}: a crafting recipe`)) continue;
        for (const k of Object.values(r.recipe.key ?? {})) need(H.knownItemIds.has(k.item), `${r.file}: ingredient ${k.item}`);
    }
    need(existsSync(pathJoin(L.ROOT, "BP/loot_tables/empty.json")), "BP/loot_tables/empty.json");
    const sounds = L.readJson("RP/sounds.json").entity_sounds.entities;
    for (const id of ["sg:boss_wraith", "sg:boss_colossus", "sg:hollow_shade"]) need(sounds[id]?.events?.hurt, `${id}: a hurt sound`);
    assert.deepEqual(problems, [], problems.join("\n"));
});

// -------------------------------------------------------------------------------------------- fights
test("Colossus: four players, each their OWN class's dust + beginner items by share, classless money, bosskills", () => {
    const at = arena();
    const [a, b, c, d] = [join("Aro", "ironroot"), join("Bel", "cinderscribe"), join("Cyr", "starwright"), join("Dov")];
    const kills = [a, b, c, d].map((p) => getStat(p, "bosskills"));
    const money0 = getMoney(d);
    const boss = summoned(form("sg:boss_colossus", at, 3200));
    fight(boss, [[a, 1000], [b, 800], [c, 480], [d, 320], [a, 600]]); // a 50%, b 25%, c 15%, d 10%
    const f = tracker.fightOfEntity(boss);
    assert.ok(f?.closedAt !== undefined && f.boss === COLOSSUS.id, "its death ends its fight");
    assert.deepEqual([dust(a, "ironroot"), dust(b, "cinderscribe"), dust(c, "starwright")], [25, 13, 8], "50 * 50% / 25% / 15%");
    assert.equal(anyDust(a) + anyDust(b) + anyDust(c), 46, "no other class's dust");
    for (const [p, id, share] of [[a, "ironroot", 0.5], [b, "cinderscribe", 0.25], [c, "starwright", 0.15]]) {
        const got = nonDust(p);
        assert.equal(rollsIn(got, loot.BEGINNER_TABLES[id]), loot.rollCount(share), `${p.name}: beginner rolls`);
        for (const s of got) assert.ok(loot.BEGINNER_TABLES[id].some((e) => e.id === s.typeId), `${p.name}: ${s.typeId} from the ${id} table`);
    }
    assert.equal(getMoney(d) - money0, 500, "classless: 5000 * 10%");
    assert.equal(anyDust(d), 0);
    assert.ok(said(a, /Seedstone Colossus slain!.*50%.*#1 of 4.*25 Ironroot Dust/), a.messages.join("|"));
    assert.ok(said(d, /Choose a class in My Class/));
    assert.deepEqual([a, b, c, d].map((p) => getStat(p, "bosskills")), kills.map((k) => k + 1), "+1 boss kill each");
    // its death prop (the transformation) pays nothing more, and the script adds no second one
    transform(boss, "sg:colossus_death", 1000);
    H.runTicks(deathprop.PROP_CHECK_TICKS + 40);
    assert.equal(props(at).length, 1, "one death prop");
    assert.equal(dust(a, "ironroot"), 25, "paid once");
    assert.equal(a.messages.filter((m) => m.includes("slain!")).length, 1);
    clean();
});

test("Colossus: when on_death never turns it into its prop, the script places one where it fell", () => {
    const at = arena();
    const a = join("Eda", "hushblade");
    const boss = summoned(form("sg:boss_colossus", at, 3200));
    fight(boss, [[a, 3200]]);
    assert.equal(dust(a, "hushblade"), COLOSSUS.pool, "paid at the death, solo: the whole pool");
    H.runTicks(deathprop.PROP_CHECK_TICKS - 2);
    assert.equal(props(at).length, 0, "waits for the transformation first");
    H.runTicks(4);
    assert.equal(props(at).length, 1, "the prop is placed");
    H.runTicks(100);
    assert.equal(props(at).length, 1, "once");
    assert.equal(dust(a, "hushblade"), COLOSSUS.pool, "the placed prop pays nothing");
    clean();
});

test("Wraith: shares of 44, an ability shot credits its caster, her shades never count", () => {
    const at = arena();
    const [a, b] = [join("Fae", "galeborn"), join("Gus", "cinderscribe")];
    const kills = [a, b].map((p) => getStat(p, "bosskills"));
    const w = summoned(form("sg:boss_wraith", at, 2400));
    const shade = form("sg:hollow_shade", at, 16);
    fight(shade, [[a, 16]]);
    assert.equal(tracker.fightOfEntity(shade), undefined, "a shade is no boss form");
    assert.equal(anyDust(a), 0, "a slain shade pays nothing");
    const bolt = H.spawnEntity("sg:ember_bolt", OW, at);
    safety.recordShot(bolt, b.id, 999999);
    bolt.isValid = false;
    hit(w, { damagingProjectile: bolt }, 600);
    hit(w, by(a), 1800);
    assert.deepEqual([...tracker.fightOfEntity(w).dmg].sort(), [[a.id, 1800], [b.id, 600]].sort());
    die(w);
    assert.deepEqual([dust(a, "galeborn"), dust(b, "cinderscribe")], [33, 11], "44 * 75% / 25%");
    assert.ok(said(b, /Hollow Wraith slain!.*25%.*#2 of 2.*11 Cinderscribe Dust/), b.messages.join("|"));
    assert.deepEqual([a, b].map((p) => getStat(p, "bosskills")), kills.map((k) => k + 1));
    H.runTicks(100);
    assert.equal(dust(a, "galeborn"), 33, "paid once");
    clean();
});

// ------------------------------------------------------------------------------------------- summons
let n = 0;
function player(opts = {}) {
    const p = H.addPlayer({ name: `Caller${++n}`, location: { x: 200000 + 1000 * n + 0.5, y: 65, z: 0.5 }, ...opts });
    const [x, z] = [Math.floor(p.location.x), Math.floor(p.location.z)];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 6; j++) H.setBlock(OW, { x: x + i, y: 64, z: z + j }, "minecraft:stone");
    return p;
}
const give = (p, id, amount = 1) => inv(p).setItem(p.selectedSlotIndex, new ItemStack(id, amount));
const hand = (p) => inv(p).getItem(p.selectedSlotIndex);
const near = (p, type, r = 6) => dim.getEntities({ type, location: p.location, maxDistance: r })[0];
const later = () => H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);

test("summon items: the boss itself (no seal) appears in front, one item is taken, the line names it", () => {
    for (const [item, entity, name] of [[ITEMS.colossus, "sg:boss_colossus", "Seedstone Colossus"], [ITEMS.wraith, "sg:boss_wraith", "Hollow Wraith"]]) {
        const p = player();
        give(p, item, 2);
        assert.equal(summon.trySummon(p, item), "ok", item);
        const boss = near(p, entity);
        assert.ok(boss, `${entity} spawned`);
        assert.deepEqual({ x: boss.location.x, z: boss.location.z }, { x: p.location.x + 0.5, z: p.location.z + 3.5 }, "centred on a 2x2 spot 3 blocks ahead");
        assert.equal(hand(p)?.amount, 1, "one of the stack taken");
        assert.ok(said(p, new RegExp(`${name}.*drops for their own class`)), p.messages.join("|"));
        assert.ok(!said(p, /sealed|wake/i), "no seal to wake");
    }
    // the Colossus needs 4 free blocks over its 2x2: a block at head height + 3 moves it closer
    const q = player();
    const { x, z } = { x: Math.floor(q.location.x), z: Math.floor(q.location.z) };
    H.setBlock(OW, { x, y: 68, z: z + 3 }, "minecraft:stone");
    const at = (item) => summon.spawnSpot(q, summon.SUMMONS[item].height, summon.SUMMONS[item].size, true);
    assert.equal(at(ITEMS.colossus).z, z + 2, "2x2 on z+1..z+2");
    assert.equal(at(ITEMS.wraith).z, z + 4, "the Wraith fits under it");
    clean();
});

test("one live summoned boss per player, and no direct summon within LIVE_NEAR of a fighting boss", () => {
    const p = player();
    give(p, ITEMS.colossus);
    assert.equal(summon.trySummon(p, ITEMS.colossus), "ok");
    const boss = near(p, "sg:boss_colossus");
    give(p, ITEMS.wraith);
    later();
    assert.equal(summon.trySummon(p, ITEMS.wraith), "waiting");
    assert.equal(hand(p)?.typeId, ITEMS.wraith, "a refused use keeps the item");
    assert.ok(said(p, /still alive/), p.messages.at(-1));
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    later();
    assert.equal(summon.trySummon(p, ITEMS.wraith), "waiting", "a relog does not free it");
    // someone else, 10 blocks from the fighting Colossus: crowded; past LIVE_NEAR: fine
    const q = player({ location: { x: p.location.x + 10, y: 65, z: 0.5 } });
    give(q, ITEMS.wraith);
    assert.equal(summon.trySummon(q, ITEMS.wraith), "crowded");
    assert.ok(said(q, new RegExp(`fighting within ${summon.LIVE_NEAR} blocks`)), q.messages.at(-1));
    const far = player({ location: { x: p.location.x + summon.LIVE_NEAR + 8, y: 65, z: 0.5 } });
    give(far, ITEMS.wraith);
    assert.equal(summon.trySummon(far, ITEMS.wraith), "ok");
    // a ported (tnt:) fight form counts as fighting too
    const g = player();
    form("tnt:golem_shadow", { x: g.location.x + 12, y: 65, z: 0.5 }, 2400);
    give(g, ITEMS.colossus);
    assert.equal(summon.trySummon(g, ITEMS.colossus), "crowded");
    // an admin summons anywhere
    const op = player({ location: { x: p.location.x + 6, y: 65, z: 0.5 } });
    op.addTag("sgadmin");
    give(op, ITEMS.colossus);
    assert.equal(summon.trySummon(op, ITEMS.colossus), "ok");
    // the Colossus dies: p may summon again
    boss.remove();
    later();
    assert.equal(summon.trySummon(p, ITEMS.wraith), "crowded", "the admin's Colossus still fights 6 blocks away");
    near(op, "sg:boss_colossus").remove();
    H.runTicks(11); // past the one-click dedupe
    assert.equal(summon.trySummon(p, ITEMS.wraith), "ok", "free once its boss is gone");
    assert.equal(hand(p), undefined);
    clean();
});

test("summon rules: build rights, class zones, sealed bosses nearby, the 30 s cooldown", () => {
    const p = player();
    const bx = Math.floor(p.location.x);
    createRegion("sgboss_zone", dim, { x: bx - 10, y: 0, z: -10 }, { x: bx + 10, y: 120, z: 10 });
    setFlag("sgboss_zone", "build", false);
    give(p, ITEMS.colossus);
    assert.equal(summon.trySummon(p, ITEMS.colossus), "protected");
    assert.equal(hand(p)?.typeId, ITEMS.colossus, "not consumed");
    assert.equal(near(p, "sg:boss_colossus"), undefined);
    deleteRegion("sgboss_zone");
    const [A] = CLASSES.filter((c) => !c.paid);
    const q = player();
    const qx = Math.floor(q.location.x);
    assert.ok(zones.setZoneBox(A.id, OW, { x: qx - 5, y: 60, z: 3 }, { x: qx + 5, y: 75, z: 12 }).ok);
    try {
        give(q, ITEMS.wraith);
        assert.equal(summon.trySummon(q, ITEMS.wraith), "zone");
        assert.ok(said(q, new RegExp(`${A.name} zone`)));
    } finally {
        zones.clearClassZone(A.id);
    }
    const r = player();
    give(r, "tnt:invocar_boss");
    assert.equal(summon.trySummon(r, "tnt:invocar_boss"), "ok");
    const s = player({ location: { x: r.location.x + 8, y: 65, z: 0.5 } });
    give(s, ITEMS.colossus);
    assert.equal(summon.trySummon(s, ITEMS.colossus), "crowded", "a sealed boss 8 blocks away");
    const t = player();
    give(t, ITEMS.wraith, 2);
    assert.equal(summon.trySummon(t, ITEMS.wraith), "ok");
    H.runTicks(summon.VANISH_CHECK_TICKS + 1); // gone at once = the world removed it (item back): scenario.bosses_summon
    near(t, "sg:boss_wraith").remove();
    H.runTicks(20);
    assert.equal(summon.trySummon(t, ITEMS.wraith), "cooldown");
    assert.equal(hand(t)?.amount, 1);
    clean();
});

// --------------------------------------------------------------------------------------------- admin
test("admin: the Bosses screen lists both with their pools and summon-item icons; the Colossus's pool pays", async () => {
    const op = join("Opa", undefined, true);
    const shown = ui.discover(op);
    admin.openBossesAdmin(op, undefined);
    const screen = await shown;
    await settle();
    for (const b of NEW) {
        const btn = screen.buttons.find((x) => L.plain(x.text).startsWith(`${b.name}\n`));
        assert.ok(btn, `${b.name} is listed`);
        assert.ok(L.plain(btn.text).includes(`${b.pool} dust a fight`), btn.text);
        assert.equal(btn.icon, b.icon, `${b.name}: its summon item's picture`);
    }
    ui.pick(op, buttonText(`${COLOSSUS.name}\n§7${COLOSSUS.pool} dust a fight`));
    ui.respond(op, { formValues: [true, "80", "7000"] });
    ui.respond(op, { canceled: true });
    await admin.openBossesAdmin(op, undefined);
    await settle();
    assert.deepEqual(config.bossConfig(COLOSSUS.id), { on: true, pool: 80, money: 7000 });
    const a = join("Pax", "gapwalker");
    fight(summoned(form("sg:boss_colossus", arena(), 3200)), [[a, 3200]]);
    assert.equal(dust(a, "gapwalker"), 80, "the admin's pool");
    config.setBossConfig(WRAITH.id, { on: false });
    fight(summoned(form("sg:boss_wraith", arena(), 2400)), [[a, 2400]]);
    assert.equal(dust(a, "gapwalker"), 80, "drops off: nothing");
    config.resetBossConfig();
    assert.deepEqual(config.bossConfig(COLOSSUS.id), { on: true, pool: COLOSSUS.pool, money: COLOSSUS.money });
    clean();
});

await run();
