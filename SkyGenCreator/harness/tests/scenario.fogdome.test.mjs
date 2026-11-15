// Scenario tests for Fog Domes (BP/scripts/fogdome/*, the sg:fog_dome entity and its RP files, all
// written by tools/fog_dome/make.mjs). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.fogdome.test.mjs
//
// Every form is answered through __uiHarness.pick/respond: an unanswered form fails the test.
//
// Entity properties (sg:radius, sg:r/g/b) are not modelled by the shared mock; the sg:fog_dome
// entities here get getProperty/setProperty that check what the engine checks (Entity.setProperty
// throws on an unknown property, a non-integer or a value outside the declared range), read from the
// shipped BP/entities/fog_dome.json.
//
// NOT covered here (verified only by reading, and by tools/fog_dome/render.mjs -> preview.png):
//   - how the game draws the shell: the custom material's states, the overlay tint, the root bone
//     scale. Checked: the files say what make.mjs means them to say.
//   - the order the real game fires itemUse vs playerInteractWithBlock for one tap on a block (both
//     are driven here, one at a time).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { CustomCommandStatus, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import { decodePNG } from "../../tools/img.mjs";

const ROOT = new URL("../../", import.meta.url);
const text = (p) => readFileSync(new URL(p, ROOT), "utf8");
const json = (p) => JSON.parse(text(p));
const ENTITY = json("BP/entities/fog_dome.json")["minecraft:entity"];
const PROPS = ENTITY.description.properties;

function withProperties(ent) {
    const values = new Map(Object.entries(PROPS).map(([k, p]) => [k, p.default]));
    ent.getProperty = (k) => values.get(k);
    ent.setProperty = (k, v) => {
        const p = PROPS[k];
        if (!p) throw new Error(`[test] Entity.setProperty: ${k} is not a property of ${ent.typeId}`);
        if (p.type === "int" && (!Number.isInteger(v) || v < p.range[0] || v > p.range[1])) {
            throw new Error(`[test] Entity.setProperty: ${k} = ${v} is outside ${p.range.join("..")}`);
        }
        values.set(k, v);
    };
    return ent;
}
for (const id of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    const dim = __harness.dimension(id);
    const spawn = dim.spawnEntity;
    dim.spawnEntity = (typeId, loc, opts) => {
        const e = spawn(typeId, loc, opts);
        return typeId === "sg:fog_dome" ? withProperties(e) : e;
    };
}

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
await import("../../BP/scripts/fogdome/index.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const store = await import("../../BP/scripts/fogdome/store.js");
const { COLORS, TINT, colorIndex } = await import("../../BP/scripts/fogdome/palette.js");
const { WAND_ID } = await import("../../BP/scripts/fogdome/wand.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("fogdome").init();

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "DomeAdmin", op: true, location: { x: 9000, y: 70, z: 9000 } });
const player = __harness.addPlayer({ name: "DomePlayer", op: false, location: { x: 9000, y: 70, z: 9000 } });

// The exact text an admin sees, spelled out so a reworded screen shows up here.
const CREATE = "§aCreate a dome\n§8pick size and colour";
const MOVE = "Move here\n§8to where you stand";
const rgbOf = (key) => COLORS.find((c) => c.key === key).rgb;

// --- helpers --------------------------------------------------------------------------------------
async function flush() {
    for (let i = 0; i < 100; i++) await Promise.resolve();
}
function begin() {
    ui.clear();
    __harness.clearExceptions();
    player.messages.length = 0;
    admin.messages.length = 0;
}
function settled() {
    const ex = __harness.getExceptions();
    assert.deepEqual(ex, [], `a fog dome flow threw: ${ex[0]?.stack ?? ex[0]}`);
    assert.equal(ui.hasUnansweredForm(), false, String(ui.takeUnansweredFailure()));
}
function hold(p, item = WAND_ID) {
    p.getComponent("minecraft:inventory").container.setItem(0, item ? new ItemStack(item, 1) : undefined);
    p.selectedSlotIndex = 0;
}
function held(p) {
    return p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
}
async function useInAir(p) {
    __harness.runTicks(10); // past the one-tap cooldown
    const ev = __harness.fireBefore("itemUse", { source: p, itemStack: held(p) });
    __harness.runTicks(1);
    await flush();
    return ev;
}
function lookAt(p, target) {
    const eye = p.getHeadLocation();
    const d = { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z };
    const l = Math.hypot(d.x, d.y, d.z);
    p._viewDirection = { x: d.x / l, y: d.y / l, z: d.z / l };
}
function lookAway(p) {
    p._viewDirection = { x: 0, y: 1, z: 0 };
}
function entitiesOf(id, d = dim) {
    return d.getEntities({ type: "sg:fog_dome" }).filter((e) => e.getDynamicProperty(store.ID_PROP) === id);
}
function oneEntity(id) {
    const list = entitiesOf(id);
    assert.equal(list.length, 1, `dome #${id} should have exactly one entity, has ${list.length}`);
    return list[0];
}
function lookOf(e) {
    return { r: e.getProperty("sg:radius"), rgb: ["sg:r", "sg:g", "sg:b"].map((k) => e.getProperty(k)) };
}
function sync(ticks = store.SYNC_TICKS) {
    __harness.runTicks(ticks);
}
function clearDomes() {
    for (const d of store.listDomes()) store.removeDome(d.id);
}
const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.02;

// --- the shipped files ----------------------------------------------------------------------------

test("the entity: summonable not spawnable, no collision, not pushable, unkillable, no AI, persistent", () => {
    const d = ENTITY.description;
    assert.equal(d.identifier, "sg:fog_dome");
    assert.equal(d.is_spawnable, false);
    assert.equal(d.is_summonable, true);
    const c = ENTITY.components;
    assert.ok(c["minecraft:collision_box"].width <= 0.01 && c["minecraft:collision_box"].height <= 0.01, "collision box");
    assert.deepEqual(c["minecraft:physics"], { has_gravity: false, has_collision: false });
    assert.deepEqual(c["minecraft:pushable"], { is_pushable: false, is_pushable_by_piston: false });
    assert.deepEqual(c["minecraft:damage_sensor"].triggers, [{ cause: "all", deals_damage: "no" }]);
    assert.deepEqual(c["minecraft:fire_immune"], {}, "never burns (a dome centred in lava or fire)");
    assert.ok(c["minecraft:persistent"], "persistent");
    const ai = Object.keys(c).filter((k) => /^minecraft:(behavior\.|navigation|movement|jump|follow_range)/.test(k));
    assert.deepEqual(ai, [], "no AI components");
    assert.deepEqual(PROPS["sg:radius"], { type: "int", range: [4, 64], default: 16, client_sync: true });
    for (const k of ["sg:r", "sg:g", "sg:b"]) assert.equal(PROPS[k].client_sync, true, `${k} reaches the client`);
});

test("the model is only a shell: 24 x 12 facets, every cube a flat one-faced plane, nothing inside", () => {
    const geo = json("RP/models/entity/fog_dome.geo.json")["minecraft:geometry"][0];
    assert.ok(geo.description.visible_bounds_width >= 128 && geo.description.visible_bounds_height >= 128, "not culled up to radius 64");
    const bones = geo.bones.filter((b) => b.cubes);
    const cubes = bones.flatMap((b) => b.cubes.map((c) => ({ ...c, bone: b.name })));
    assert.equal(cubes.length, 24 * 12 * 2, "inner + outer face of every facet");
    for (const c of cubes) {
        assert.equal(c.size[2], 0, `${c.bone}: a plane, not a filled cube`);
        assert.equal(Object.keys(c.uv).length, 1, `${c.bone}: one face per plane`);
        const r = Math.hypot(c.pivot[1], c.pivot[2]);
        assert.ok(r > 0.95 * 256 && r <= 256, `${c.bone}: on the shell (${r.toFixed(1)} from the centre)`);
    }
    const firstOuter = bones.findIndex((b) => b.name.startsWith("out"));
    assert.ok(bones.slice(0, firstOuter).every((b) => b.name.startsWith("in")), "inner faces are drawn first");
    const tex = decodePNG(readFileSync(new URL("RP/textures/fog_dome/fog_dome.png", ROOT)));
    assert.deepEqual([tex.w, tex.h], [geo.description.texture_width, geo.description.texture_height]);
    const regions = new Set(cubes.map((c) => Object.values(c.uv)[0].uv.join(",")));
    assert.equal(regions.size, cubes.length, "every face has its own fog: nothing repeats round the dome");
    const shades = [];
    for (let i = 0; i < tex.w * tex.h; i++) if (tex.px[i * 4 + 3] > 64) shades.push(tex.px[i * 4]);
    shades.sort((a, b) => a - b);
    const at = (q) => shades[Math.floor(q * (shades.length - 1))];
    assert.ok(at(0.1) < 100 && at(0.9) - at(0.1) > 60, `the smoke carries its own light and dark (${at(0.1)}..${at(0.9)})`);
});

test("look: soft blended double-sided material, overlay colour and scale from the properties", () => {
    const client = json("RP/entity/fog_dome.entity.json")["minecraft:client_entity"].description;
    assert.equal(client.materials.default, "sg_fog_dome");
    const mats = json("RP/materials/entity.material").materials;
    assert.deepEqual(mats["sg_fog_dome:entity_alphablend"], { "+states": ["DisableCulling", "DisableDepthWrite"] });
    for (const kept of ["glow:entity_emissive_alpha", "glass:entity", "glint:entity_alphatest_glint"]) assert.ok(kept in mats, `${kept} kept`);
    const rc = json("RP/render_controllers/fog_dome.render_controllers.json").render_controllers["controller.render.sg_fog_dome"];
    assert.equal(rc.ignore_lighting, true);
    assert.ok(TINT > 0.5 && TINT < 1, "the colour leads, the smoke's own light and dark still show");
    assert.deepEqual(rc.overlay_color, { r: "q.property('sg:r') / 255", g: "q.property('sg:g') / 255", b: "q.property('sg:b') / 255", a: String(TINT) });
    const anim = json("RP/animations/fog_dome.animation.json").animations["animation.sg_fog_dome.shape"];
    assert.match(anim.bones.root.scale, /q\.property\('sg:radius'\)/);
    const turn = anim.bones.root.rotation[1];
    assert.match(turn, /q\.time_stamp/, "the turn follows the level's ticks");
    assert.doesNotMatch(turn, /life_time/, "not the entity's age (that restarts when the dome reloads)");
    assert.ok(client.scripts.animate.includes("shape"));
});

test("the wand item: name, stack of one, icon in the atlas", () => {
    const item = json("BP/items/fog_dome_wand.json")["minecraft:item"];
    assert.equal(item.description.identifier, WAND_ID);
    assert.equal(item.components["minecraft:display_name"].value, "§5Fog Dome Wand");
    assert.equal(item.components["minecraft:max_stack_size"], 1);
    const key = item.components["minecraft:icon"].textures.default;
    const path = json("RP/textures/item_texture.json").texture_data[key]?.textures;
    assert.equal(path, "textures/items/fog_dome_wand");
    const png = decodePNG(readFileSync(new URL(`RP/${path}.png`, ROOT)));
    assert.deepEqual([png.w, png.h], [16, 16]);
});

// --- making and changing domes --------------------------------------------------------------------

test("an admin makes a dome where they stand, size and colour from the form", async () => {
    begin();
    clearDomes();
    hold(admin);
    lookAway(admin);
    __harness.setAimedBlock(admin, undefined);
    ui.pick(admin, CREATE);
    ui.respond(admin, { formValues: [24, colorIndex("red")] });
    const ev = await useInAir(admin);
    settled();
    assert.equal(ev.cancel, false, "a use in the air cancels nothing");
    const [d] = store.listDomes();
    assert.ok(d, "a dome was made");
    assert.deepEqual([d.r, d.c], [24, "red"]);
    const e = oneEntity(d.id);
    assert.ok(close(e.location, admin.location), "centred where the admin stands");
    assert.deepEqual(lookOf(e), { r: 24, rgb: rgbOf("red") });
    assert.ok(admin.messages.some((m) => m.includes(`Fog dome #${d.id} made`)), admin.messages.join(" | "));
});

test("a dome centred on the block the admin looks at, or on the block the wand was used on", async () => {
    begin();
    clearDomes();
    hold(admin);
    const spot = { x: 9010, y: 64, z: 9004 };
    dim.setBlockType(spot, "minecraft:stone");
    __harness.setAimedBlock(admin, dim.getBlock(spot));
    ui.pick(admin, CREATE);
    ui.respond(admin, { formValues: [1, 10, colorIndex("black")] }); // centre: the block
    await useInAir(admin);
    settled();
    const [a] = store.listDomes();
    assert.ok(close(oneEntity(a.id).location, { x: 9010.5, y: 64.5, z: 9004.5 }), "centre of the looked-at block");

    const other = { x: 9020, y: 66, z: 8990 };
    dim.setBlockType(other, "minecraft:stone");
    __harness.setAimedBlock(admin, undefined);
    ui.pick(admin, CREATE);
    ui.respond(admin, { formValues: [1, 12, colorIndex("white")] });
    __harness.runTicks(10);
    const ev = __harness.fireBefore("playerInteractWithBlock", { player: admin, block: dim.getBlock(other), blockFace: "Up", faceLocation: other, itemStack: held(admin), isFirstEvent: true });
    assert.equal(ev.cancel, true, "the clicked block is not opened or used");
    __harness.runTicks(1);
    await flush();
    settled();
    const b = store.listDomes().find((x) => x.id !== a.id);
    assert.ok(close(oneEntity(b.id).location, { x: 9020.5, y: 66.5, z: 8990.5 }), "centre of the clicked block");
    assert.deepEqual([b.r, b.c], [12, "white"]);
});

test("the dome you look at: change its colour, then its size (clamped to 4..64)", async () => {
    begin();
    clearDomes();
    hold(admin);
    __harness.setAimedBlock(admin, undefined);
    admin.teleport({ x: 9000, y: 70, z: 9000 });
    const { dome } = store.createDome({ dimId: dim.id, location: { x: 9000, y: 70, z: 9060 }, radius: 20, color: "red" });
    lookAt(admin, { x: 9000, y: 70, z: 9060 });
    ui.pick(admin, "Change colour\n§8now Red");
    ui.respond(admin, { formValues: [colorIndex("purple")] });
    await useInAir(admin);
    settled();
    assert.deepEqual(lookOf(oneEntity(dome.id)).rgb, rgbOf("purple"));
    assert.equal(store.getDome(dome.id).c, "purple");

    ui.pick(admin, "Change size\n§8now 20 blocks");
    ui.respond(admin, { formValues: [40] });
    await useInAir(admin);
    settled();
    assert.equal(lookOf(oneEntity(dome.id)).r, 40);
    assert.equal(store.updateDome(dome.id, { radius: 500 }).dome.r, 64);
    assert.equal(store.updateDome(dome.id, { radius: 1 }).dome.r, 4);
    assert.equal(lookOf(oneEntity(dome.id)).r, 4);
});

test("standing inside a dome counts as looking at it; Move here re-centres it on the admin", async () => {
    begin();
    clearDomes();
    hold(admin);
    const { dome } = store.createDome({ dimId: dim.id, location: { x: 9000, y: 70, z: 9000 }, radius: 30, color: "blue" });
    admin.teleport({ x: 9012, y: 72, z: 8995 });
    lookAway(admin); // straight up, still inside: its roof is what the view hits
    ui.pick(admin, MOVE);
    await useInAir(admin);
    settled();
    assert.ok(close(store.getDome(dome.id), admin.location), "record moved");
    assert.ok(close(oneEntity(dome.id).location, admin.location), "entity moved");
});

test("Remove asks first, then the dome and its entity are gone", async () => {
    begin();
    clearDomes();
    hold(admin);
    admin.teleport({ x: 9000, y: 70, z: 9000 });
    const { dome } = store.createDome({ dimId: dim.id, location: { x: 9000, y: 70, z: 9000 }, radius: 16, color: "black" });
    lookAway(admin);
    ui.pick(admin, `§cRemove\n§8dome #${dome.id}`);
    ui.respond(admin, { selection: 0 }); // "Keep it"
    await useInAir(admin);
    settled();
    assert.equal(entitiesOf(dome.id).length, 1, "kept");
    ui.pick(admin, `§cRemove\n§8dome #${dome.id}`);
    ui.respond(admin, { selection: 1 }); // "Remove"
    await useInAir(admin);
    settled();
    assert.equal(store.getDome(dome.id), undefined);
    assert.equal(entitiesOf(dome.id).length, 0);
});

test("All domes lists every dome and opens each one's changes", async () => {
    begin();
    clearDomes();
    hold(admin);
    admin.teleport({ x: 9000, y: 70, z: 9000 });
    lookAway(admin);
    store.createDome({ dimId: dim.id, location: { x: 9300, y: 70, z: 9000 }, radius: 10, color: "green" });
    const { dome } = store.createDome({ dimId: dim.id, location: { x: 9400, y: 70, z: 9000 }, radius: 12, color: "cyan" });
    ui.pick(admin, "All domes\n§8pick one to change");
    ui.pick(admin, `Dome #${dome.id} - Cyan\n§812 blocks, 400 away`);
    ui.pick(admin, "Change size\n§8now 12 blocks");
    ui.respond(admin, { formValues: [33] });
    await useInAir(admin);
    settled();
    assert.equal(store.getDome(dome.id).r, 33);
});

// --- only admins ----------------------------------------------------------------------------------

test("anyone else holding the wand gets a notice and nothing else; /fogdome is refused", async () => {
    begin();
    clearDomes();
    hold(player);
    const ev = await useInAir(player);
    settled();
    assert.equal(ui.pendingCount(), 0, "no form");
    assert.ok(player.messages.some((m) => m.includes("Only admins can use the Fog Dome Wand")), player.messages.join(" | "));
    const spot = { x: 9003, y: 64, z: 9003 };
    dim.setBlockType(spot, "minecraft:chest");
    __harness.runTicks(10);
    const click = __harness.fireBefore("playerInteractWithBlock", { player, block: dim.getBlock(spot), blockFace: "Up", faceLocation: spot, itemStack: held(player), isFirstEvent: true });
    assert.equal(click.cancel, false, "their click is left alone");
    __harness.runTicks(1);
    await flush();
    settled();
    assert.equal(ev.cancel, false);
    assert.equal(__harness.runCommand(player, "fogdome wand").status, CustomCommandStatus.Failure);
    __harness.runTicks(1);
    assert.equal(store.listDomes().length, 0);
    const inv = player.getComponent("minecraft:inventory").container;
    let wands = 0;
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === WAND_ID) wands++;
    assert.equal(wands, 1, "only the one they were already holding");
});

test("/fogdome wand gives an admin the wand; it is in Get Tools and the admin panel", async () => {
    begin();
    const inv = admin.getComponent("minecraft:inventory").container;
    for (let i = 0; i < inv.size; i++) inv.setItem(i, undefined);
    __harness.runCommand(admin, "fogdome wand");
    __harness.runTicks(1);
    let found = 0;
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === WAND_ID) found++;
    assert.equal(found, 1);
    assert.match(text("BP/scripts/menus_admin.js"), /id: "sg:fog_dome_wand", name: "Fog Dome Wand"/);
    const entry = getModule("fogdome").adminMenu;
    assert.equal(entry.category, "world");
    assert.equal(entry.text.split("\n")[0], "Fog Domes");
});

// --- the world keeps matching the list ------------------------------------------------------------

test("a dome whose entity went missing gets a new one, once its chunk has been loaded a while", () => {
    begin();
    clearDomes();
    const centre = { x: 9500, y: 80, z: 9500 };
    const { dome } = store.createDome({ dimId: dim.id, location: centre, radius: 18, color: "orange" });
    oneEntity(dome.id).remove();
    sync(); // first look: missing, the grace starts
    assert.equal(entitiesOf(dome.id).length, 0, "not at once - the chunk's entities may still be on their way");
    sync(store.RESPAWN_GRACE + store.SYNC_TICKS);
    const e = oneEntity(dome.id);
    assert.ok(close(e.location, centre));
    assert.deepEqual(lookOf(e), { r: 18, rgb: rgbOf("orange") });

    e.remove();
    const [cx, cz] = [Math.floor(centre.x / 16), Math.floor(centre.z / 16)];
    __harness.markUnloaded(dim.id, cx, cz);
    sync(store.RESPAWN_GRACE + store.SYNC_TICKS * 2);
    assert.equal(entitiesOf(dome.id).length, 0, "nothing is spawned into an unloaded chunk");
    __harness.markLoaded(dim.id, cx, cz);
    sync(store.RESPAWN_GRACE + store.SYNC_TICKS * 2);
    assert.equal(entitiesOf(dome.id).length, 1, "back once the chunk is loaded");
    assert.deepEqual(__harness.getExceptions(), []);
});

test("duplicates and strays are removed; a dome summoned by hand joins the list", () => {
    begin();
    clearDomes();
    const { dome } = store.createDome({ dimId: dim.id, location: { x: 9600, y: 80, z: 9600 }, radius: 16, color: "pink" });
    const copy = withProperties(__harness.spawnEntity("sg:fog_dome", dim.id, { x: 9640, y: 80, z: 9600 }));
    copy.setDynamicProperty(store.ID_PROP, dome.id);
    const stray = withProperties(__harness.spawnEntity("sg:fog_dome", dim.id, { x: 9650, y: 80, z: 9600 }));
    stray.setDynamicProperty(store.ID_PROP, 9999);
    const summoned = withProperties(__harness.spawnEntity("sg:fog_dome", dim.id, { x: 9700, y: 81, z: 9700 }));
    summoned.setProperty("sg:radius", 20);
    sync();
    assert.equal(entitiesOf(dome.id).length, 1, "one entity per dome");
    assert.ok(close(entitiesOf(dome.id)[0].location, { x: 9600, y: 80, z: 9600 }), "the one at the centre is kept");
    assert.equal(stray.isValid, false, "a removed dome's entity goes");
    const adopted = store.listDomes().find((d) => d.id !== dome.id);
    assert.ok(adopted, "the summoned one is now a dome");
    assert.deepEqual([adopted.r, adopted.c, adopted.x, adopted.z], [20, "black", 9700, 9700]);
    assert.equal(summoned.getDynamicProperty(store.ID_PROP), adopted.id);
    assert.deepEqual(__harness.getExceptions(), []);
});

await run();
