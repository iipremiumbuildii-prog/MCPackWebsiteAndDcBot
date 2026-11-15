// Classes, GEAR (classes/gear.js, gear_pieces.js) on Ironroot's Crusader Set: the ladder (act I, act II,
// class levels 10/20/25/30), the Class Armory re-giving without duplicates, gear weapons casting ability 1,
// a non-Ironroot's hit with a Crusader weapon cancelled, and the armour lock moving worn pieces off.
// Runs the real data.js, state.js, items.js, gear.js and abilities.js; QUESTS' files are stubbed (they
// have their own tests). The Crusader item JSONs are not needed: the mock accepts any sg: id. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_crusader.test.mjs
// NOT covered: the 3D models and attachables, real armour protection / weapon damage numbers.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const HOOK = `
let stub = "";
export function initialize(d) { stub = (d && d.stub) || ""; }
export async function resolve(spec, ctx, next) {
    if (spec === "./quests.js" && ctx.parentURL && ctx.parentURL.includes("/BP/scripts/classes/")) {
        return { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true };
    }
    return next(spec, ctx);
}`;
const QUESTS_STUB = `
export function initClassQuests() {}
export function openClassQuests(player, back) { return back?.(); }
export function openClassBounties(player, back) { return back?.(); }`;
register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url, { data: { stub: QUESTS_STUB } });

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const gear = await import(`${S}classes/gear.js`);
const cmenu = await import(`${S}classes/menu.js`);
const { classById } = await import(`${S}classes/data.js`);
const { buttonText } = await import(`${S}core/ui.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const C = (n) => `sg:crusader_${n}`;
const ALL = ["helm", "boots", "warhammer", "chestplate", "leggings", "sword", "battleaxe", "spear", "mace"].map(C);
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));

function join(name, classId) {
    const p = H.addPlayer({ name, location: { x: 0, y: 65, z: 0 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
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
    ui.clear();
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).filter((s) => s?.typeId === id).length;
const drop = (p, id) => slots(p).forEach((s, i) => s?.typeId === id && inv(p).setItem(i, undefined));
const said = (p, part) => p.messages.some((m) => m.includes(part));
const equip = (p) => p.getComponent("minecraft:equippable");
const hold = (p, id) => {
    inv(p).setItem(0, new ItemStack(id, 1));
    p.selectedSlotIndex = 0;
};
const toLevel = (p, level) => state.addClassXp(p, state.xpForLevel(level) - state.getClassState(p).xp);

// -------------------------------------------------------------------------------------------------
test("data: Ironroot's weapon is the Crusader warhammer, and its gear ladder lists all 9 pieces", () => {
    const c = classById("ironroot");
    assert.equal(c.weapon.id, C("warhammer"));
    assert.deepEqual(c.gear.flatMap((r) => r.items).sort(), [...ALL].sort());
});

test("the ladder: act I helm + boots, act II warhammer + chestplate + leggings, levels 10/20/25/30", () => {
    const iron = join("Iron", "ironroot");
    assert.deepEqual(state.classGear(iron), [], "nothing at the oath");
    assert.equal(ALL.some((id) => count(iron, id)), false);
    state.unlock(iron, "ability2");
    assert.deepEqual([C("helm"), C("boots")].map((id) => count(iron, id)), [1, 1], "act I");
    assert.equal(count(iron, C("chestplate")), 0);
    state.unlock(iron, "weapon");
    assert.deepEqual([C("warhammer"), C("chestplate"), C("leggings")].map((id) => count(iron, id)), [1, 1, 1], "act II (one warhammer, not two)");
    const hammer = slots(iron).find((s) => s?.typeId === C("warhammer"));
    assert.ok(hammer.getLore().at(-1).includes("Ironroot only"), "the class weapon's lore");
    assert.equal(said(iron, "not in this pack"), false);
    const rungs = [
        [10, "sword"],
        [20, "battleaxe"],
        [25, "spear"],
        [30, "mace"],
    ];
    for (const [level, piece] of rungs) {
        toLevel(iron, level - 1);
        assert.equal(count(iron, C(piece)), 0, `not before level ${level}`);
        toLevel(iron, level);
        assert.equal(count(iron, C(piece)), 1, `${piece} at level ${level}`);
    }
    assert.deepEqual([...state.classGear(iron)].sort(), [...ALL].sort(), "every piece kept in the class state");
    for (const id of ALL) assert.equal(count(iron, id), 1, `exactly one ${id}`);
    // a full inventory: the next piece lands at the feet
    const late = join("Late", "ironroot");
    for (let i = 0; i < inv(late).size; i++) inv(late).setItem(i, new ItemStack("minecraft:stone", 64));
    state.unlock(late, "ability2");
    const dropped = H.dimension().getEntities().filter((e) => e.typeId === "minecraft:item" && e.__itemStack?.typeId === C("helm"));
    assert.equal(dropped.length, 1, "dropped at the feet when full");
    clean();
});

test("the Class Armory re-gives lost pieces, one each, never duplicates; worn pieces count", async () => {
    const iron = join("Armory", "ironroot");
    state.unlock(iron, "ability2");
    state.unlock(iron, "weapon");
    drop(iron, C("helm"));
    drop(iron, C("warhammer"));
    drop(iron, C("chestplate"));
    equip(iron).setEquipment(EquipmentSlot.Chest, new ItemStack(C("chestplate"), 1)); // wearing it
    ui.pick(iron, buttonText("Class Armory\n§8get lost gear again"));
    ui.respond(iron, { canceled: true });
    await cmenu.openMyClass(iron, undefined);
    await settle();
    assert.deepEqual([C("helm"), C("warhammer"), C("boots"), C("leggings")].map((id) => count(iron, id)), [1, 1, 1, 1]);
    assert.equal(count(iron, C("chestplate")), 0, "worn: not given again");
    assert.equal(count(iron, C("sword")), 0, "not earned yet");
    const again = gear.regiveGear(iron);
    assert.equal(again.ok, false, "nothing missing");
    assert.deepEqual([C("helm"), C("warhammer")].map((id) => count(iron, id)), [1, 1], "no duplicates");
    const other = join("NoGear", "cinderscribe");
    assert.equal(gear.regiveGear(other).ok, false);
    clean();
});

test("the warhammer and the sword cast Ironroot's ability 1", () => {
    for (const piece of ["warhammer", "sword"]) {
        const p = join(`Caster_${piece}`, "ironroot");
        const before = events.length;
        H.fireAfter("itemUse", { source: p, itemStack: { typeId: C(piece) } });
        const cast = events.slice(before).find((e) => e.name === p.name && e.type === "ability");
        assert.equal(cast?.data?.id, "ironroot_holdfast", `${piece} casts Holdfast`);
    }
    const outsider = join("Outsider", "cinderscribe");
    const before = events.length;
    H.fireAfter("itemUse", { source: outsider, itemStack: { typeId: C("warhammer") } });
    assert.equal(events.slice(before).some((e) => e.type === "ability"), false, "another class does not cast with it");
    clean();
});

test("class lock: a non-Ironroot's hit or use with a Crusader weapon is cancelled, with a notice", () => {
    const iron = join("Owner", "ironroot");
    const thief = join("Thief", "cinderscribe");
    for (const piece of ["sword", "spear", "battleaxe", "mace", "warhammer"]) {
        hold(thief, C(piece));
        const hurt = H.fireBefore("entityHurt", { hurtEntity: iron, damage: 5, damageSource: { cause: "entityAttack", damagingEntity: thief } });
        assert.equal(hurt.cancel, true, `${piece}: the hit does nothing`);
        const use = H.fireBefore("itemUse", { source: thief, itemStack: inv(thief).getItem(0) });
        assert.equal(use.cancel, true, `${piece}: using it does nothing`);
    }
    H.runTicks(2);
    assert.ok(said(thief, "can wield"), "told in chat");
    assert.ok(inv(thief).getItem(0), "the item is not taken");
    hold(iron, C("sword"));
    const own = H.fireBefore("entityHurt", { hurtEntity: thief, damage: 5, damageSource: { cause: "entityAttack", damagingEntity: iron } });
    assert.equal(own.cancel, false, "Ironroot hits normally");
    clean();
});

test("armour lock: Crusader armour on a non-Ironroot goes to the inventory (or the feet), never deleted", () => {
    const iron = join("Wearer", "ironroot");
    const other = join("Borrower", "cinderscribe");
    const classless = join("Nobody");
    equip(iron).setEquipment(EquipmentSlot.Head, new ItemStack(C("helm"), 1));
    equip(other).setEquipment(EquipmentSlot.Head, new ItemStack(C("helm"), 1));
    equip(other).setEquipment(EquipmentSlot.Chest, new ItemStack(C("chestplate"), 1));
    equip(other).setEquipment(EquipmentSlot.Feet, new ItemStack("minecraft:iron_boots", 1));
    equip(classless).setEquipment(EquipmentSlot.Legs, new ItemStack(C("leggings"), 1));
    for (let i = 0; i < inv(classless).size; i++) inv(classless).setItem(i, new ItemStack("minecraft:stone", 64));
    H.runTicks(61);
    assert.equal(equip(iron).getEquipment(EquipmentSlot.Head)?.typeId, C("helm"), "Ironroot keeps wearing it");
    assert.equal(equip(other).getEquipment(EquipmentSlot.Head), undefined, "helm off");
    assert.equal(equip(other).getEquipment(EquipmentSlot.Chest), undefined, "chestplate off");
    assert.equal(equip(other).getEquipment(EquipmentSlot.Feet)?.typeId, "minecraft:iron_boots", "other armour untouched");
    assert.deepEqual([count(other, C("helm")), count(other, C("chestplate"))], [1, 1], "moved into the inventory");
    assert.ok(said(other, "can wear"), "told in chat");
    assert.equal(equip(classless).getEquipment(EquipmentSlot.Legs), undefined);
    const dropped = H.dimension().getEntities().filter((e) => e.typeId === "minecraft:item" && e.__itemStack?.typeId === C("leggings"));
    assert.equal(dropped.length, 1, "a full inventory: dropped at the feet");
    // throttled: wearing it again within the notice window moves it but says nothing new
    const lines = other.messages.filter((m) => m.includes("can wear")).length;
    drop(other, C("helm"));
    equip(other).setEquipment(EquipmentSlot.Head, new ItemStack(C("helm"), 1));
    H.runTicks(60);
    assert.equal(equip(other).getEquipment(EquipmentSlot.Head), undefined);
    assert.equal(other.messages.filter((m) => m.includes("can wear")).length, lines, "one notice per window");
    clean();
});

// Cinderscribe's Ken Maho staffs (same gear system): the Ember Staff is the class weapon at act II,
// Runeflame Staff at level 15, Staff of the Unburnt at level 30. The Ember Staff casts Emberline; the
// other two cast their own spells (scenario.classes_staffspells covers those in depth).
test("Ken Maho staffs: Cinderscribe gets km_staff at act II, km_staff2/3 at levels 15/30, each casts its spell", () => {
    const K = (n) => `sg:km_${n}`;
    const STAVES = ["staff", "staff2", "staff3"].map(K);
    const c = classById("cinderscribe");
    assert.equal(c.weapon.id, K("staff"), "the Ember Staff is the class weapon");
    for (const a of c.abilities.filter((x) => x.fx)) assert.ok(a.fx.particle.startsWith("sg:km_") && a.fx.sound.startsWith("km."), `${a.id}: Ken Maho fx`);
    const mage = join("Scribe", "cinderscribe");
    state.unlock(mage, "ability2");
    assert.equal(STAVES.some((id) => count(mage, id)), false, "nothing at act I");
    state.unlock(mage, "weapon");
    assert.equal(count(mage, K("staff")), 1, "act II: one Ember Staff (not two)");
    assert.ok(slots(mage).find((s) => s?.typeId === K("staff")).getLore().at(-1).includes("Cinderscribe only"), "the class weapon's lore");
    for (const [level, piece] of [[15, "staff2"], [30, "staff3"]]) {
        toLevel(mage, level - 1);
        assert.equal(count(mage, K(piece)), 0, `not before level ${level}`);
        toLevel(mage, level);
        assert.equal(count(mage, K(piece)), 1, `${piece} at level ${level}`);
    }
    assert.deepEqual([...state.classGear(mage)].sort(), [...STAVES].sort(), "every staff kept in the class state");
    for (const id of STAVES) {
        const p = join(`Scribe_${id.slice(3)}`, "cinderscribe");
        toLevel(p, 30); // a staff's own spell waits for its rung (scenario.classes_staffspells)
        const before = events.length;
        H.fireAfter("itemUse", { source: p, itemStack: { typeId: id } });
        const cast = events.slice(before).find((e) => e.name === p.name && e.type === "ability");
        const spell = { [K("staff")]: "cinderscribe_emberline", [K("staff2")]: "cinderscribe_runeflame_circle", [K("staff3")]: "cinderscribe_cinderstorm" }[id];
        assert.equal(cast?.data?.id, spell, `${id} casts ${spell}`);
    }
    const iron = join("NotAScribe", "ironroot");
    const before = events.length;
    H.fireAfter("itemUse", { source: iron, itemStack: { typeId: K("staff") } });
    assert.equal(events.slice(before).some((e) => e.type === "ability"), false, "another class does not cast with a staff");
    clean();
});

await run();
