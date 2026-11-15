// Classes, ZONES (classes/zones.js + zones_menu.js, BOSSES_CONTRACT.md): an admin sets each class's zone
// box from the Zone Wand selection (WorldEdit selection as the fallback; sky to void or exactly as
// marked) and its teleport point where they stand - never typed coordinates. Members teleport there
// with the normal warps.js rules (warm-up), other classes and classless players are refused, testers
// may go to any zone. The keep-out sweep puts a player who may not be inside back on a safe spot just
// past the nearest face (never onto lava, into a wall, over the void or into a plot space), then their
// last allowed spot, then spawn; with nowhere safe they are left where they stand. Overlapping zones
// and a teleport point inside another class's zone are refused. Spectators are left alone.
// QUESTS' and ABILITIES' files are stubbed (they have their own tests). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_zones.test.mjs
// NOT covered: the duel / cutscene / staff-freeze exemptions (read-only checks of pvp/duels.js inDuel,
// cinema/play.js isWatching, staff/control.js isFrozen/isSpectating), real chunk loading at the
// landing spot, the engine's own checkForBlocks refusal (the mock's tryTeleport always succeeds).
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const HOOK = `
let stubs = {};
export function initialize(d) { stubs = (d && d.stubs) || {}; }
export async function resolve(spec, ctx, next) {
    const m = /^\\.\\/(quests|abilities)\\.js$/.exec(spec);
    if (m && stubs[m[1]] && ctx.parentURL && ctx.parentURL.includes("/BP/scripts/classes/")) {
        return { url: "data:text/javascript," + encodeURIComponent(stubs[m[1]]), shortCircuit: true };
    }
    return next(spec, ctx);
}`;
const STUBS = {
    quests: `
export function initClassQuests() {}
export function openClassQuests(player, back) { return back?.(); }
export function openClassBounties(player, back) { return back?.(); }`,
    abilities: `
export function initAbilities() {}`,
};
register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url, { data: { stubs: STUBS } });

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const zones = await import(`${S}classes/zones.js`);
const zmenu = await import(`${S}classes/zones_menu.js`);
const state = await import(`${S}classes/state.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { setSpawn } = await import(`${S}world/warps.js`);
const { createRegion, deleteRegion } = await import(`${S}world/regions.js`);
const { setPos1, setPos2 } = await import(`${S}we/selection.js`);
const { setSetting, settings } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
zones.initClassZones();
zones.initClassZones(); // twice is harmless (classes/index.js may call it too)

const OW = "minecraft:overworld";
const dim = H.dimension();
const TOP = dim.heightRange.max - 1;
const BOTTOM = dim.heightRange.min;
const [A, B, C] = CLASSES.filter((c) => !c.paid);
const WAND = "sg:zone_wand";

// --- helpers ------------------------------------------------------------------------------------------
async function flush() {
    for (let i = 0; i < 100; i++) await Promise.resolve();
}
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
function floor(x0, x1, z0, z1, y = 64, id = "minecraft:stone") {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) dim.setBlockType({ x, y, z }, id);
}
let n = 0;
function join(name, { classId, tags = [], loc = { x: 0.5, y: 65, z: 0.5 } } = {}) {
    const p = H.addPlayer({ name: `${name}${++n}`, location: loc });
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    p.location = { ...loc };
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    return p;
}
const said = (p, part) => p.messages.some((m) => m.includes(part));
const count = (p, part) => p.messages.filter((m) => m.includes(part)).length;
const blockAt = (x, y, z) => dim.getBlock({ x, y, z })?.typeId;
function hold(p, id) {
    p.getComponent("minecraft:inventory").container.setItem(0, new ItemStack(id, 1));
    p.selectedSlotIndex = 0;
}
// The Zone Wand: survival left click = corner 1, right click = corner 2 (world/zonewand.js).
function wandMark(p, a, b) {
    hold(p, WAND);
    H.runTicks(10);
    H.fireBefore("playerBreakBlock", { player: p, block: dim.getBlock(a), dimension: dim, itemStack: new ItemStack(WAND, 1) });
    H.runTicks(1);
    H.fireBefore("playerInteractWithBlock", { player: p, block: dim.getBlock(b), blockFace: "Up", faceLocation: b, itemStack: new ItemStack(WAND, 1), isFirstEvent: true });
    H.runTicks(1);
}
const classBtn = (c, status) => `${c.color}${c.name}\n§7${status}`;
const inside = (box, loc) => zones.holds(box, { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) });

// Ground: a 61 x 61 stone floor at y 64 around zone A (x/z 100..119), spawn on its own pad.
floor(80, 140, 80, 140);
floor(-2, 2, -2, 2);
setSpawn(OW, { x: 0.5, y: 65, z: 0.5 }, { x: 0, y: 0 });
const admin = join("ZoneAdmin", { tags: [settings().adminTag], loc: { x: 110.5, y: 65, z: 110.5 } });

// -------------------------------------------------------------------------------------------------
test("admin: set a class's box from the Zone Wand selection, sky to void; the selection is used up", async () => {
    assert.equal(zones.classZoneOf(A.id), undefined, "nothing set yet");
    wandMark(admin, { x: 100, y: 64, z: 100 }, { x: 119, y: 64, z: 119 });
    ui.pick(admin, classBtn(A, "not set"));
    ui.pick(admin, "Set box from selection");
    ui.pick(admin, "Sky to void");
    ui.respond(admin, { canceled: true }); // the class screen it comes back to
    await zones.openClassZonesAdmin(admin, () => undefined);
    await flush();
    const box = zones.classZoneOf(A.id)?.box;
    assert.deepEqual(box, { dim: OW, min: { x: 100, y: BOTTOM, z: 100 }, max: { x: 119, y: TOP, z: 119 } });
    assert.ok(said(admin, `The ${A.name} zone box is set`), "confirmed");
    assert.ok(said(admin, "Set teleport here"), "points at the next step");
    // Used up: the next attempt has no Zone Wand box (and no WorldEdit one) to take.
    ui.pick(admin, classBtn(A, "box, no teleport"));
    ui.pick(admin, "Set box from selection");
    ui.respond(admin, { canceled: true });
    await zones.openClassZonesAdmin(admin, () => undefined);
    await flush();
    assert.ok(said(admin, "Mark the box first"), "no selection left");
    clean();
});

test("admin: the WorldEdit selection is the fallback; 'Exactly as marked' keeps the box as clicked", async () => {
    setPos1(admin, { x: 200, y: 64, z: 200 });
    setPos2(admin, { x: 206, y: 70, z: 204 });
    ui.pick(admin, classBtn(B, "not set"));
    ui.pick(admin, "Set box from selection");
    ui.pick(admin, "Exactly as marked");
    ui.respond(admin, { canceled: true });
    await zones.openClassZonesAdmin(admin, () => undefined);
    await flush();
    assert.deepEqual(zones.classZoneOf(B.id).box, { dim: OW, min: { x: 200, y: 64, z: 200 }, max: { x: 206, y: 70, z: 204 } });
    clean();
});

test("class zones cannot overlap; a teleport point inside another class's zone is refused", () => {
    const res = zones.setZoneBox(C.id, OW, { x: 115, y: 60, z: 115 }, { x: 125, y: 70, z: 125 });
    assert.equal(res.ok, false);
    assert.match(res.error, new RegExp(`overlaps the ${A.name} zone`));
    assert.equal(zones.classZoneOf(C.id), undefined, "nothing stored");
    const tp = zones.setZoneTeleport(B.id, OW, { x: 110.5, y: 65, z: 110.5 }, { x: 0, y: 0 });
    assert.equal(tp.ok, false, "inside A's zone");
    assert.equal(zones.classZoneOf(B.id).tp, undefined);
    clean();
});

test("admin: 'Set teleport here' stores where the admin stands and faces", async () => {
    admin.location = { x: 110.5, y: 65, z: 112.5 };
    admin._rotation = { x: 12, y: 90 };
    ui.pick(admin, classBtn(A, "box, no teleport"));
    ui.pick(admin, "Set teleport here");
    ui.respond(admin, { canceled: true });
    await zones.openClassZonesAdmin(admin, () => undefined);
    await flush();
    assert.deepEqual(zones.classZoneOf(A.id).tp, { dim: OW, pos: { x: 110.5, y: 65, z: 112.5 }, rot: { x: 12, y: 90 } });
    assert.equal(zmenu.zoneStatus(A.id), "box + teleport");
    assert.equal(said(admin, "no solid ground"), false, "standing on the floor");
    clean();
});

test("a member teleports with the warm-up; other classes and classless players are refused", async () => {
    const member = join("Member", { classId: A.id });
    ui.pick(member, "Teleport to the zone");
    await zones.openClassZone(member, () => undefined);
    await flush();
    assert.ok(said(member, `Teleporting to the ${A.name} zone in 3s`), "the normal warm-up");
    H.runTicks(70);
    assert.deepEqual(member.location, { x: 110.5, y: 65, z: 112.5 }, "arrived");
    H.runTicks(20);
    assert.ok(inside(zones.classZoneOf(A.id).box, member.location), "a member is never pushed out");

    const other = join("OtherClass", { classId: B.id });
    zones.teleportToClassZone(other, A.id);
    assert.ok(said(other, `Only ${A.color}${A.name}§c members may go to the ${A.name} zone - you are ${B.color}${B.name}`), "refused");
    H.runTicks(70);
    assert.deepEqual(other.location, { x: 0.5, y: 65, z: 0.5 }, "stayed put");

    const none = join("Classless");
    let back = 0;
    await zones.openClassZone(none, () => back++);
    await flush();
    assert.ok(said(none, "You have no class yet"), "refused");
    assert.equal(back, 1, "back to the menu it came from");
    zones.teleportToClassZone(none, A.id);
    assert.ok(said(none, "you have no class yet"));
    clean();
});

test("a tester (rank:Admin) may go to any class's zone", async () => {
    const tester = join("Tester", { tags: ["rank:Admin"], classId: B.id });
    ui.pick(tester, classBtn(A, "teleport"));
    await zones.openClassZone(tester, () => undefined);
    await flush();
    H.runTicks(70);
    assert.deepEqual(tester.location, { x: 110.5, y: 65, z: 112.5 }, "arrived in another class's zone");
    H.runTicks(20);
    assert.deepEqual(tester.location, { x: 110.5, y: 65, z: 112.5 }, "and is not pushed out");
    clean();
});

test("keep-out: a player of another class who walks in is put just past the nearest face, with one notice", () => {
    const box = zones.classZoneOf(A.id).box;
    const p = join("Walker", { classId: B.id, loc: { x: 98.5, y: 65, z: 110.5 } });
    H.runTicks(10);
    p.location = { x: 101.5, y: 65, z: 110.5 }; // 1.5 blocks past the west face
    H.runTicks(10);
    assert.deepEqual(p.location, { x: 99.5, y: 65, z: 110.5 }, "one block outside the west face, same height");
    assert.equal(blockAt(99, 64, 110), "minecraft:stone", "on the ground");
    assert.equal(count(p, "members only - you were moved back outside"), 1, "told once");
    assert.match(String(p.hud.actionBar ?? ""), /members may enter here/);
    p.location = { x: 110.5, y: 65, z: 117.8 }; // straight back in, near the south face
    H.runTicks(10);
    assert.equal(inside(box, p.location), false, "out again");
    assert.deepEqual(p.location, { x: 110.5, y: 65, z: 120.5 }, "past the south face this time");
    assert.equal(count(p, "members only"), 1, "the chat notice is throttled");
    const none = join("ClasslessWalker", { loc: { x: 118.5, y: 65, z: 105.5 } });
    H.runTicks(10);
    assert.deepEqual(none.location, { x: 120.5, y: 65, z: 105.5 }, "classless players too");
    clean();
});

test("keep-out: never onto lava, into a wall or into a plot space", () => {
    const box = zones.classZoneOf(A.id).box;
    for (let z = 104; z <= 116; z++) dim.setBlockType({ x: 99, y: 64, z }, "minecraft:lava"); // the first column
    for (let z = 104; z <= 116; z++) for (let y = 65; y <= 72; y++) dim.setBlockType({ x: 98, y, z }, "minecraft:stone"); // a wall too tall to stand on
    const plot = createRegion("plot_zonetest", OW, { x: 90, y: 60, z: 104 }, { x: 97, y: 80, z: 116 });
    assert.ok(plot.ok);
    try {
        const p = join("LavaWalker", { classId: B.id, loc: { x: 101.5, y: 65, z: 110.5 } });
        H.runTicks(10);
        const at = p.location;
        assert.equal(inside(box, at), false, "outside");
        const [x, y, z] = [Math.floor(at.x), Math.floor(at.y), Math.floor(at.z)];
        assert.ok(x > 97 || z < 104 || z > 116, `not in the plot space (${x} ${y} ${z})`);
        assert.equal(blockAt(x, y, z), "minecraft:air", "feet in the open");
        assert.equal(blockAt(x, y + 1, z), "minecraft:air", "head in the open");
        assert.equal(blockAt(x, y - 1, z), "minecraft:stone", "solid ground, not lava");
        assert.ok(zones.standable(dim, at));
    } finally {
        deleteRegion("plot_zonetest");
        for (let z = 104; z <= 116; z++) {
            dim.setBlockType({ x: 99, y: 64, z }, "minecraft:stone");
            for (let y = 65; y <= 72; y++) dim.setBlockType({ x: 98, y, z }, "minecraft:air");
        }
    }
    clean();
});

test("keep-out over the void: the last allowed spot, else spawn; the top and bottom faces too", () => {
    // C: a floating platform (x/z 300..305, floor at 64) in the void, the box exactly around it.
    floor(300, 305, 300, 305);
    assert.ok(zones.setZoneBox(C.id, OW, { x: 300, y: 60, z: 300 }, { x: 305, y: 70, z: 305 }).ok);
    floor(295, 295, 302, 302); // a lone pad 5 blocks west: out of the face search's reach
    const p = join("Pad", { classId: A.id, loc: { x: 295.5, y: 65, z: 302.5 } });
    H.runTicks(10); // seen standing outside
    p.location = { x: 302.5, y: 65, z: 302.5 };
    H.runTicks(10);
    assert.deepEqual(p.location, { x: 295.5, y: 65, z: 302.5 }, "back to the last allowed spot");
    const q = join("Dropped", { classId: A.id, loc: { x: 302.5, y: 65, z: 302.5 } });
    H.runTicks(10);
    assert.deepEqual(q.location, { x: 0.5, y: 65, z: 0.5 }, "nothing else: spawn");
    // A roof to stand on: the box's top layer is solid, so the top face is the way out from up there.
    floor(300, 305, 300, 305, 70);
    const r = join("Roof", { classId: A.id, loc: { x: 302.5, y: 69, z: 302.5 } });
    H.runTicks(10);
    assert.deepEqual(r.location, { x: 302.5, y: 71, z: 302.5 }, "on the roof, just above the box");
    floor(300, 305, 300, 305, 70, "minecraft:air");
    clean();
});

test("keep-out with nowhere safe (spawn inside the zone): the player is left where they stand", () => {
    setSpawn(OW, { x: 302.5, y: 65, z: 302.5 }, { x: 0, y: 0 });
    try {
        const p = join("Stuck", { classId: A.id, loc: { x: 303.5, y: 65, z: 303.5 } });
        p.location = { x: 303.5, y: 65, z: 303.5 };
        H.runTicks(10);
        assert.deepEqual(p.location, { x: 303.5, y: 65, z: 303.5 }, "not dropped into the void");
        assert.ok(said(p, "no safe way out"), "told why they were not moved");
        H.clearExceptions();
    } finally {
        setSpawn(OW, { x: 0.5, y: 65, z: 0.5 }, { x: 0, y: 0 });
    }
    clean();
});

test("keep-out leaves spectators alone", () => {
    const p = join("Ghost", { classId: B.id, loc: { x: 110.5, y: 65, z: 110.5 } });
    p._gameMode = GameMode.Spectator;
    H.runTicks(20);
    assert.deepEqual(p.location, { x: 110.5, y: 65, z: 110.5 });
    clean();
});

test("admin: clear a zone - the keep-out stops there", async () => {
    ui.pick(admin, classBtn(A, "box + teleport"));
    ui.pick(admin, "§cClear zone");
    ui.respond(admin, { selection: 1 }); // confirm
    ui.respond(admin, { canceled: true });
    await zones.openClassZonesAdmin(admin, () => undefined);
    await flush();
    assert.equal(zones.classZoneOf(A.id), undefined);
    const p = join("FreeWalk", { classId: B.id, loc: { x: 110.5, y: 65, z: 110.5 } });
    H.runTicks(20);
    assert.deepEqual(p.location, { x: 110.5, y: 65, z: 110.5 }, "no longer a class zone");
    const member = join("NoZone", { classId: A.id });
    await zones.openClassZone(member, () => undefined);
    await flush();
    assert.ok(said(member, `The ${A.name} zone has not been set up yet`));
    clean();
});

test("a plain player cannot open the admin screen", async () => {
    const p = join("Nobody");
    await zones.openClassZonesAdmin(p, () => undefined);
    await flush();
    assert.ok(said(p, "Admins only"));
    clean();
});

await run();
