// Classes, TESTERS (classes/testers.js): players with the Owner or Admin chat rank (rank:Owner /
// rank:Admin tags, any case) and pack admins wield every class's gear to test it - their hits and uses
// with another class's weapon are not cancelled and bring no lock notice (items.js), they keep another
// class's armour on (gear.js), relic powers fire for them (relics.js) and another class's non-bow
// weapon casts that class's two actives (abilities.js testActives), with no "ability" class event (no
// quest credit). A plain player is still locked; a tester's own class weapon casts as usual.
// Runs the real classes module; QUESTS' files are stubbed (they have their own tests). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_testers.test.mjs
// NOT covered: the chat rank admin screens (scenario.chatranks), real projectile flight.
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
const relics = await import(`${S}classes/relics.js`);
const { cooldownLeft } = await import(`${S}classes/abilities.js`);
const { isTester } = await import(`${S}classes/testers.js`);
const { classById } = await import(`${S}classes/data.js`);
const { setSetting, settings } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const dim = H.dimension();
const BLADE = "sg:sorc_blade"; // Hushblade's (Backstab)
const BOW = "sg:sorc_bow"; // Gapwalker's (a bow: shoots, never casts)
const STAFF = "sg:km_staff"; // Cinderscribe's Ember Staff
const HELM = "sg:crusader_helm"; // Ironroot's armour
const HAMMER = "sg:crusader_warhammer"; // Ironroot's weapon
const EMBER = "cinderscribe_emberline";
const UPDRAFT = "cinderscribe_updraft";
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));

// --- helpers ------------------------------------------------------------------------------------------
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
function watch(e) {
    e.__calls = [];
    for (const name of ["applyDamage", "addEffect"]) {
        const orig = e[name];
        e[name] = function (...args) {
            e.__calls.push({ name, args });
            return orig.apply(this, args);
        };
    }
    return e;
}
const fx = (e, id) => e.__calls.filter((c) => c.name === "addEffect" && c.args[0] === id);
const dmg = (e) => e.__calls.filter((c) => c.name === "applyDamage");

let n = 0;
function join(name, { classId, tags = [], loc = { x: 0, y: 65, z: 0 } } = {}) {
    const p = watch(H.addPlayer({ name: `${name}${++n}`, location: loc }));
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
function mob(loc, facing = { x: 0, y: 0, z: 1 }) {
    const e = watch(dim.spawnEntity("minecraft:zombie", loc));
    const health = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; return true; } };
    const comps = { "minecraft:type_family": { hasTypeFamily: (f) => f === "monster" }, "minecraft:health": health };
    e.getComponent = (id) => comps[id];
    e._viewDirection = facing;
    return e;
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).filter((s) => s?.typeId === id).length;
const said = (p, part) => p.messages.some((m) => m.includes(part));
const equip = (p) => p.getComponent("minecraft:equippable");
function hold(p, id) {
    inv(p).setItem(0, new ItemStack(id, 1));
    p.selectedSlotIndex = 0;
}
const hitBefore = (attacker, victim) => H.fireBefore("entityHurt", { hurtEntity: victim, damage: 5, damageSource: { cause: "entityAttack", damagingEntity: attacker } });
const hitAfter = (attacker, victim, damage = 7) => H.fireAfter("entityHurt", { hurtEntity: victim, damage, damageSource: { cause: "entityAttack", damagingEntity: attacker } });
const useBefore = (p) => H.fireBefore("itemUse", { source: p, itemStack: inv(p).getItem(0) });
function use(p, typeId, { sneak = false } = {}) {
    H.runTicks(11); // past abilities.js USE_GAP_TICKS
    p.isSneaking = sneak;
    const before = events.length;
    H.fireAfter("itemUse", { source: p, itemStack: { typeId } });
    p.isSneaking = false;
    return events.slice(before).filter((e) => e.name === p.name && e.type === "ability");
}

// -------------------------------------------------------------------------------------------------
test("who counts: rank:Admin, rank:owner (any case) and pack admins; a Mod or a plain player does not", () => {
    assert.equal(isTester(join("RankAdmin", { tags: ["rank:Admin"] })), true);
    assert.equal(isTester(join("RankOwnerLower", { tags: ["rank:owner"] })), true);
    assert.equal(isTester(join("PackAdmin", { tags: [settings().adminTag] })), true);
    assert.equal(isTester(join("RankMod", { tags: ["rank:Mod"] })), false);
    assert.equal(isTester(join("Plain")), false);
    clean();
});

test("a classless rank:Admin hits and uses another class's weapon: not cancelled, no lock notice", () => {
    const admin = join("HitAdmin", { tags: ["rank:Admin"] });
    const victim = join("HitVictim");
    hold(admin, BLADE);
    assert.equal(hitBefore(admin, victim).cancel, false, "the hit lands");
    assert.equal(useBefore(admin).cancel, false, "using it is not cancelled");
    hold(admin, BOW);
    assert.equal(useBefore(admin).cancel, false, "drawing another class's bow is not cancelled");
    H.runTicks(40); // the periodic held-item pass has run
    assert.equal(said(admin, "can wield"), false, "no 'Only the X can wield' notice");
    clean();
});

test("a classless rank:Admin keeps Crusader armour on after the armour pass", () => {
    const admin = join("WearAdmin", { tags: ["rank:Admin"] });
    equip(admin).setEquipment(EquipmentSlot.Head, new ItemStack(HELM, 1));
    H.runTicks(61);
    assert.equal(equip(admin).getEquipment(EquipmentSlot.Head)?.typeId, HELM, "still worn");
    assert.equal(count(admin, HELM), 0, "not moved into the inventory");
    assert.equal(said(admin, "can wear"), false, "no armour notice");
    clean();
});

test("the Ember Staff casts Emberline for a tester; sneak casts Updraft; no ability event either time", () => {
    const admin = join("CastAdmin", { tags: ["rank:Admin"] });
    assert.equal(use(admin, STAFF).length, 0, "no 'ability' class event (no quest credit)");
    assert.ok(cooldownLeft(admin, EMBER) > 0, "Emberline was cast");
    assert.ok(admin.hud.actionBar.includes("Emberline"), "action bar names it");
    assert.equal(cooldownLeft(admin, UPDRAFT), 0, "not Updraft");
    assert.equal(use(admin, STAFF, { sneak: true }).length, 0, "sneak: still no event");
    assert.ok(cooldownLeft(admin, UPDRAFT) > 0, "sneak + use casts active #2 (ungated: no act I needed)");
    clean();
});

test("the sorcery bow does not cast for a tester (it shoots)", () => {
    const admin = join("BowAdmin", { tags: ["rank:Admin"] });
    const actives = classById("gapwalker").abilities.filter((a) => a.kind === "active");
    assert.equal(use(admin, BOW).length, 0);
    assert.equal(use(admin, BOW, { sneak: true }).length, 0);
    for (const a of actives) assert.equal(cooldownLeft(admin, a.id), 0, `${a.id}: not cast`);
    clean();
});

test("Backstab fires for a classless tester holding the blade", () => {
    const admin = join("StabAdmin", { tags: ["rank:Admin"], loc: { x: 200, y: 65, z: 0 } });
    hold(admin, BLADE);
    const back = mob({ x: 200, y: 65, z: 2 }); // faces +z, away from the tester
    hitAfter(admin, back);
    assert.equal(fx(back, "blindness").length, 1, "blinded from behind");
    H.runTicks(relics.HURT_GAP + 1);
    assert.equal(dmg(back).length, 1, "the +40% lands");
    const plain = join("StabPlain", { classId: "gapwalker", loc: { x: 210, y: 65, z: 0 } });
    hold(plain, BLADE);
    const prey = mob({ x: 210, y: 65, z: 2 });
    hitAfter(plain, prey);
    H.runTicks(relics.HURT_GAP + 1);
    assert.equal(fx(prey, "blindness").length + dmg(prey).length, 0, "a plain player of another class: nothing");
    clean();
});

test("rank:owner (lower case) is a tester too: hit, armour and cast", () => {
    const owner = join("LowerOwner", { tags: ["rank:owner"] });
    const victim = join("OwnerVictim");
    hold(owner, BLADE);
    assert.equal(hitBefore(owner, victim).cancel, false);
    equip(owner).setEquipment(EquipmentSlot.Head, new ItemStack(HELM, 1));
    H.runTicks(61);
    assert.equal(equip(owner).getEquipment(EquipmentSlot.Head)?.typeId, HELM);
    assert.equal(use(owner, STAFF).length, 0);
    assert.ok(cooldownLeft(owner, EMBER) > 0, "casts Emberline");
    assert.equal(said(owner, "can wield") || said(owner, "can wear"), false);
    clean();
});

test("a plain player is still locked: hit cancelled, armour moved off, no cast", () => {
    const plain = join("LockedPlain");
    const member = join("LockedMember", { classId: "ironroot" });
    const victim = join("LockedVictim");
    hold(plain, BLADE);
    assert.equal(hitBefore(plain, victim).cancel, true, "classless: cancelled");
    assert.equal(useBefore(plain).cancel, true, "use cancelled");
    hold(member, BLADE);
    assert.equal(hitBefore(member, victim).cancel, true, "another class: cancelled");
    equip(plain).setEquipment(EquipmentSlot.Head, new ItemStack(HELM, 1));
    H.runTicks(61);
    assert.equal(equip(plain).getEquipment(EquipmentSlot.Head), undefined, "helm off");
    assert.equal(count(plain, HELM), 1, "into the inventory");
    assert.ok(said(plain, "can wield") && said(plain, "can wear"), "told in chat");
    assert.equal(use(plain, STAFF).length, 0);
    assert.equal(use(member, STAFF).length, 0);
    assert.equal(cooldownLeft(plain, EMBER) + cooldownLeft(member, EMBER), 0, "no cast");
    clean();
});

test("a tester in a class casts with their own weapon as usual (with the ability event)", () => {
    const admin = join("OwnAdmin", { tags: ["rank:Admin"], classId: "ironroot" });
    const own = use(admin, HAMMER);
    assert.equal(own.length, 1, "their own class: the event (quest credit) as usual");
    assert.equal(own[0].data?.id, "ironroot_holdfast");
    const other = use(admin, STAFF);
    assert.equal(other.length, 0, "another class's staff: no event");
    assert.ok(cooldownLeft(admin, EMBER) > 0, "but it casts Emberline");
    clean();
});

await run();
