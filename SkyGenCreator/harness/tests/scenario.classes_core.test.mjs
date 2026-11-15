// Classes, CORE part (classes/state.js, shrines.js, items.js, menu.js, index.js, reset.js): shrine
// placement with the Shrine Tool, joining at a shrine, the switch cost and kept progress, the paid lock
// (classes:<id> tag, /classgive online/offline/console), the XP level formula, the unlock ladder, class
// stats applied and removed, Free Will build rules, the class weapon (give, re-give, class lock), the title
// in chat and on the name tag, /reset, and the My Class / admin screens through the form mock.
// Runs on the real classes/data.js (LORE); the tests pick free and paid classes from it, not by name.
// QUESTS' and ABILITIES' files are always stubbed here (they have their own tests), so this file tests
// CORE alone. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_core.test.mjs
// NOT covered: how the game draws the effects/items (vanilla textures, glint), real bow/crossbow
// shooting of the generated weapons, particles actually showing.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { CustomCommandSource, CustomCommandStatus, ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

// --- stubs ----------------------------------------------------------------------------------------------
// A module hook (registered below) answers classes/*'s "./quests.js" and "./abilities.js" with these
// stubs, which count their calls on globalThis.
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
const log = () => (globalThis.__classesStub ??= []);
const init = () => (globalThis.__classesInit ??= {});
export function initClassQuests() { init().quests = (init().quests ?? 0) + 1; }
export function openClassQuests(player, back) { log().push("quests"); return back?.(); }
export function openClassBounties(player, back) { log().push("bounties"); return back?.(); }`,
    abilities: `
export function initAbilities() { const i = (globalThis.__classesInit ??= {}); i.abilities = (i.abilities ?? 0) + 1; }`,
};

register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url, { data: { stubs: STUBS } });
globalThis.__classesStub = [];

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const shrines = await import(`${S}classes/shrines.js`);
const items = await import(`${S}classes/items.js`);
const cmenu = await import(`${S}classes/menu.js`);
const cindex = await import(`${S}classes/index.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { resetParts, resetPlayer } = await import(`${S}core/reset.js`);
const { getMoney, setMoney } = await import(`${S}core/money.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { getModule } = await import(`${S}core/modules.js`);
const { buttonText } = await import(`${S}core/ui.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
console.log(`# classes: ${CLASSES.map((c) => c.id).join(", ")}`);

const FREE = CLASSES.filter((c) => !c.paid);
const PAID = CLASSES.filter((c) => c.paid);
const [A, B] = FREE;
const P = PAID[0];
// A class whose weapon is in its gear ladder (the sorcery weapons) gets it back from the Class Armory.
const WEAPON_BUTTON = (P.gear ?? []).some((r) => r.items.includes(P.weapon.id)) ? "Class Armory\n§8get lost gear again" : "Class Weapon\n§8get it again";
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));

// The mock's effects are stubs; model them on each player (duration, amplifier, particles).
function withEffects(p) {
    const fx = new Map();
    const key = (id) => String(id).replace(/^minecraft:/, "");
    p.fx = fx;
    p.getEffect = (id) => fx.get(key(id));
    p.getEffects = () => [...fx.values()];
    p.addEffect = (id, duration, opts = {}) => {
        const cur = fx.get(key(id));
        const amplifier = opts.amplifier ?? 0;
        if (cur && cur.amplifier > amplifier) return undefined; // the game keeps the stronger one
        const e = { typeId: key(id), duration, amplifier, showParticles: opts.showParticles };
        fx.set(key(id), e);
        return e;
    };
    p.removeEffect = (id) => fx.delete(key(id));
    return p;
}
function join(name, op = false) {
    const p = withEffects(H.addPlayer({ name, op, location: { x: 0, y: 65, z: 0 } }));
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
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
const has = (p, id) => Array.from({ length: 36 }, (_, i) => inv(p).getItem(i)).some((s) => s?.typeId === id);
const said = (p, part) => p.messages.some((m) => m.includes(part));
const plain = (s) => String(s).replace(/§./g, "");
const pickText = (text) => buttonText(text);
const dim = H.dimension();
function block(x, z, id = "minecraft:lodestone") {
    const pos = { x, y: 64, z };
    H.setBlock("minecraft:overworld", pos, id);
    return dim.getBlock(pos);
}
function tap(player, blk, itemStack) {
    return H.fireBefore("playerInteractWithBlock", { player, block: blk, blockFace: "Up", faceLocation: blk.location, itemStack, isFirstEvent: true });
}
async function useShrine(player, blk, answers = []) {
    for (const a of answers) typeof a === "string" ? ui.pick(player, pickText(a)) : ui.respond(player, a);
    const ev = tap(player, blk);
    await settle();
    return ev;
}
async function seeShrine(player, blk) {
    const seen = ui.discover(player);
    tap(player, blk);
    await settle();
    return seen;
}

const admin = join("Boss", true);
const steve = join("Steve");
const blkA = block(10, 10);
const blkB = block(20, 10, "minecraft:chest");
const blkP = block(30, 10);

// -------------------------------------------------------------------------------------------------
test("data sanity: free and paid classes to test with, each with 2 actives + 1 passive and a weapon", () => {
    assert.ok(FREE.length >= 2 && PAID.length >= 1, "needs two free classes and a paid one");
    for (const c of CLASSES) {
        assert.equal(c.abilities.filter((a) => a.kind === "active").length, 2, c.id);
        assert.equal(c.abilities.filter((a) => a.kind === "passive").length, 1, c.id);
        // a generated sg:class_<id>_weapon, or one of the class's gear weapons (Ironroot's Crusader warhammer)
        const gearWeapon = (c.gear ?? []).some((r) => r.items.includes(c.weapon.id));
        assert.ok(c.weapon.id === `sg:class_${c.id}_weapon` || gearWeapon, `${c.id}: ${c.weapon.id}`);
    }
    assert.ok(P.freeWill, "paid classes are Free Will classes");
    clean();
});

test("shrine placement: the Shrine Tool (admins only) turns a tapped block into a class's shrine", async () => {
    items.giveShrineTool(admin);
    const tool = new ItemStack(items.SHRINE_TOOL_ID, 1);
    assert.ok(has(admin, items.SHRINE_TOOL_ID), "the admin menu's Get Shrine Tool gives it");
    for (const [blk, c] of [[blkA, A], [blkB, B], [blkP, P]]) {
        ui.respond(admin, { selection: CLASSES.indexOf(c) });
        const ev = tap(admin, blk, tool);
        assert.equal(ev.cancel, true, "the tap is the tool's, not the block's");
        await settle();
        assert.equal(shrines.shrineAt("minecraft:overworld", blk.location)?.id, c.id);
        assert.ok(said(admin, `${c.name}§a's Ancient Shrine`), "the admin is told");
    }
    assert.equal(shrines.listShrines().length, 3);
    // A player with the tool: nothing happens and no shrine moves. The block is within arm's reach of
    // Steve (0 65 0): a tap 40 blocks away is impossible in game and the anti-cheat's Block Reach
    // (rightly) cancels it.
    const ev = tap(steve, block(3, 2), tool);
    await settle();
    assert.equal(shrines.shrineAt("minecraft:overworld", { x: 3, y: 64, z: 2 }), undefined);
    assert.equal(ev.cancel, false);
    // A non-admin cannot break a shrine; the block stays.
    const br = H.fireBefore("playerBreakBlock", { player: steve, block: blkA, dimension: dim, itemStack: undefined });
    assert.equal(br.cancel, true);
    clean();
});

test("join at the shrine: the page shows lore, stats and abilities; the oath is free the first time", async () => {
    events.length = 0;
    const page = await seeShrine(steve, blkA);
    const body = plain(page.body);
    assert.ok(body.includes(plain(A.name)) && body.includes(plain(A.title)), "name and title");
    for (const para of A.lore) assert.ok(body.includes(plain(para)), "every lore paragraph");
    for (const a of A.abilities) assert.ok(body.includes(plain(a.name)), `ability ${a.name}`);
    for (const line of shrines.statLines(A)) assert.ok(body.includes(plain(line)), `stat ${line}`);
    assert.ok(events.some((e) => e.type === "visit_shrine" && e.data.id === A.id), "visit_shrine is emitted");
    const before = getMoney(steve);
    const ev = await useShrine(steve, blkA, ["§l§aSwear the Oath"]);
    assert.equal(ev.cancel, true);
    assert.equal(state.getClassId(steve), A.id);
    assert.equal(getMoney(steve), before, "the first oath costs nothing");
    assert.ok(has(steve, items.SIGIL_ID), "the Oath Sigil to cast with");
    assert.ok(H.worldMessages().some((m) => m.includes(`swore the oath of the ${A.color}${A.name}`)));
    const st = state.getClassState(steve);
    assert.deepEqual({ ...st, progress: undefined }, { id: A.id, xp: 0, level: 1, unlocked: { ability2: false, weapon: false, passive: false, title: false }, freeWill: undefined, progress: undefined });
    // Using the shrine again: My Class instead of the oath.
    const again = await seeShrine(steve, blkA);
    assert.ok(again.buttons.some((b) => b.text.includes("My Class")) && !again.buttons.some((b) => b.text.includes("Swear")));
    clean();
});

test("XP levels: level = 1 + floor(sqrt(xp / 100)), capped at 30", () => {
    const cases = [[0, 1], [99, 1], [100, 2], [399, 2], [400, 3], [2500, 6], [84099, 29], [84100, 30], [1e9, 30], [-5, 1], [NaN, 1]];
    for (const [xp, lvl] of cases) assert.equal(state.classLevel(xp), lvl, `xp ${xp}`);
    assert.equal(state.xpForLevel(3), 400);
    assert.equal(state.xpForLevel(30), 84100);
    assert.equal(state.addClassXp(steve, 450), 3);
    assert.ok(said(steve, "reached class level §f3"));
    assert.equal(state.addClassXp(steve, -10), undefined);
    assert.equal(state.addClassXp(steve, Infinity), undefined);
    assert.equal(state.getClassState(steve).xp, 450);
    assert.equal(state.addClassXp(admin, 100), undefined, "classless: nothing");
    assert.equal(cmenu.xpBar(450, 3).includes("50/500 XP"), true, cmenu.xpBar(450, 3));
    clean();
});

test("the unlock ladder: 1 active from the oath, then ability2, weapon + passive, title", () => {
    assert.deepEqual(state.activeAbilities(steve).map((a) => a.id), [A.abilities.filter((a) => a.kind === "active")[0].id]);
    assert.equal(state.passiveAbility(steve), undefined);
    events.length = 0;
    assert.equal(state.unlock(steve, "ability2"), true);
    assert.equal(state.unlock(steve, "ability2"), false, "only once");
    assert.equal(state.unlock(steve, "nonsense"), false);
    assert.deepEqual(state.activeAbilities(steve).map((a) => a.id), A.abilities.filter((a) => a.kind === "active").map((a) => a.id));
    assert.equal(state.unlock(steve, "passive"), true);
    assert.equal(state.passiveAbility(steve).id, A.abilities.find((a) => a.kind === "passive").id);
    assert.deepEqual(events.map((e) => `${e.type}:${e.data.what}`), ["unlock:ability2", "unlock:passive"]);
    assert.equal(state.unlock(admin, "title"), false, "classless: nothing");
    // saveProgress persists QUESTS' bag; the bag is live
    const bag = state.getClassState(steve).progress;
    bag.q = 3;
    assert.equal(state.saveProgress(steve, bag), true);
    assert.equal(state.getClassState(steve).progress, bag);
    state.forgetPlayer(steve.id); // re-read from the dynamic property
    assert.equal(state.getClassState(steve).progress.q, 3);
    assert.equal(state.saveProgress(admin, {}), false);
    clean();
});

test("stats: applied without particles, topped up after milk; effects from elsewhere are left alone", async () => {
    const want = A.stats.map((s) => String(s.effect).replace(/^minecraft:/, ""));
    for (const e of want) {
        const fx = steve.fx.get(e);
        assert.ok(fx, `${e} applied`);
        assert.equal(fx.showParticles, false);
        assert.ok(fx.duration > 1000000);
    }
    steve.fx.clear(); // milk
    H.runTicks(61);
    for (const e of want) assert.ok(steve.fx.get(e), `${e} back after the refresh`);
    const extra = cindex.STAT_EFFECTS.find((e) => !want.includes(e));
    steve.fx.set(extra, { typeId: extra, duration: 600, amplifier: 1 }); // a potion the class does not give
    H.runTicks(61);
    assert.ok(steve.fx.get(extra), "someone else's effect is never removed");
    steve.fx.delete(extra);
    clean();
});

test("switching: confirm, the switch cost, old progress kept and restored; stats follow the class", async () => {
    setMoney(steve, 5000);
    await useShrine(steve, blkB, ["§l§aSwear the Oath"]);
    assert.equal(state.getClassId(steve), A.id, "cannot afford $10,000");
    assert.ok(said(steve, "Switching class costs"));
    setMoney(steve, 15000);
    await useShrine(steve, blkB, ["§l§aSwear the Oath", { selection: 0 }]); // Cancel on the confirm
    assert.equal(state.getClassId(steve), A.id);
    assert.equal(getMoney(steve), 15000, "a cancelled switch costs nothing");
    await useShrine(steve, blkB, ["§l§aSwear the Oath", { selection: 1 }]);
    assert.equal(state.getClassId(steve), B.id);
    assert.equal(getMoney(steve), 5000, "$10,000 charged");
    const st = state.getClassState(steve);
    assert.equal(st.level, 1);
    assert.equal(st.unlocked.ability2, false);
    const aOnly = A.stats.map((s) => s.effect).filter((e) => !B.stats.some((s) => s.effect === e));
    for (const e of aOnly) assert.equal(steve.fx.get(e), undefined, `${e} came off with the old class`);
    for (const s of B.stats) assert.equal(steve.fx.get(s.effect)?.amplifier, s.amplifier, `${s.effect} from the new class`);
    // back to A: everything A had is still there
    shrines.setClassCfg("switchCost", 0);
    await useShrine(steve, blkA, ["§l§aSwear the Oath", { selection: 1 }]);
    const back = state.getClassState(steve);
    assert.equal(back.id, A.id);
    assert.equal(back.xp, 450);
    assert.equal(back.unlocked.passive, true);
    assert.equal(back.progress.q, 3);
    assert.ok(said(steve, `Your ${A.name} progress is back: level 3`));
    assert.equal(getMoney(steve), 5000, "a switch cost of 0 is free");
    shrines.setClassCfg("switchCost", 10000);
    clean();
});

test("paid class: locked without the tag; /classgive for admins, the console, and offline players", async () => {
    const page = await seeShrine(steve, blkP);
    assert.ok(page.body.includes(shrines.classCfg().paidText.replace("{class}", P.name)), "the paid text");
    assert.ok(!page.buttons.some((b) => String(b.text).includes("Swear")), "no oath button");
    assert.equal(shrines.swearOath(steve, P.id).ok, false);
    assert.equal(H.runCommand(steve, `classgive Steve ${P.id}`).status, CustomCommandStatus.Failure, "players cannot");
    H.runTicks(1);
    assert.equal(steve.hasTag(`classes:${P.id}`), false);
    H.runCommand(admin, `classgive Steve ${P.id.toUpperCase()}`);
    H.runTicks(1);
    assert.ok(steve.hasTag(`classes:${P.id}`), "tag added");
    H.runCommand(admin, "classgive Steve nosuchclass");
    H.runTicks(1);
    assert.ok(said(admin, 'No class "nosuchclass"'));
    // the console (a store plugin), for somebody offline: applied at their next join
    H.runCommand(undefined, `classgive Buyer ${P.id}`, { sourceType: CustomCommandSource.Server });
    H.runTicks(1);
    const buyer = join("Buyer");
    assert.ok(buyer.hasTag(`classes:${P.id}`), "the offline purchase arrives on join");
    assert.ok(said(buyer, `You unlocked the ${P.color}${P.name}`));
    // now the oath works (switch cost applies)
    setMoney(steve, 20000);
    await useShrine(steve, blkP, ["§l§aSwear the Oath", { selection: 1 }]);
    assert.equal(state.getClassId(steve), P.id);
    assert.equal(getMoney(steve), 10000);
    clean();
});

test("Free Will: 2 actives + 1 passive from every pool, gated by the unlocks", async () => {
    const pool = state.abilityPool();
    const foreign = pool.actives.filter((a) => !P.abilities.includes(a));
    const [x, y] = foreign;
    assert.equal(state.setFreeWill(steve, { actives: [x.id, y.id] }).ok, false, "slot 2 is locked before ability2");
    assert.equal(state.setFreeWill(steve, { actives: [x.id] }).ok, true);
    assert.deepEqual(state.activeAbilities(steve).map((a) => a.id), [x.id]);
    assert.equal(state.setFreeWill(steve, { actives: [x.id], passive: pool.passives[0].id }).ok, false, "passive locked");
    state.unlock(steve, "ability2");
    assert.equal(state.activeAbilities(steve).length, 2, "slot 2 shows the signature active until picked");
    assert.equal(state.activeAbilities(steve)[0].id, x.id);
    assert.equal(state.setFreeWill(steve, { actives: [x.id, x.id] }).ok, false, "two different ones");
    assert.equal(state.setFreeWill(steve, { actives: [x.id, pool.passives[0].id] }).ok, false, "a passive is not an active");
    assert.equal(state.setFreeWill(steve, { actives: [x.id, y.id, pool.actives[0].id] }).ok, false, "never 3");
    assert.equal(state.setFreeWill(steve, { actives: [x.id, y.id] }).ok, true);
    state.unlock(steve, "passive");
    const pass = pool.passives.find((a) => !P.abilities.includes(a));
    assert.equal(state.setFreeWill(steve, { actives: [x.id, y.id], passive: x.id }).ok, false, "an active is not a passive");
    // through the screen: pick slot 1 = y, slot 2 = x, passive = pass
    ui.respond(steve, { formValues: [pool.actives.indexOf(y), pool.actives.indexOf(x), pool.passives.indexOf(pass)] });
    await cmenu.openFreeWill(steve, undefined);
    assert.deepEqual(state.activeAbilities(steve).map((a) => a.id), [y.id, x.id]);
    assert.equal(state.passiveAbility(steve).id, pass.id);
    assert.deepEqual(state.getClassState(steve).freeWill, { actives: [y.id, x.id], passive: pass.id });
    // a free class has no Free Will
    const other = join("Other");
    state.joinClass(other, A.id);
    assert.equal(state.setFreeWill(other, { actives: [x.id] }).ok, false);
    assert.equal(state.getClassState(other).freeWill, undefined);
    clean();
});

test("weapon: given at the unlock, again from My Class once lost; useless in other hands", async () => {
    const w = P.weapon.id;
    assert.equal(items.giveWeapon(steve).ok, false, "locked before Act II");
    state.unlock(steve, "weapon");
    assert.ok(has(steve, w), "handed over at the unlock");
    assert.equal(items.giveWeapon(steve).ok, false, "not twice while carried");
    for (let i = 0; i < 36; i++) if (inv(steve).getItem(i)?.typeId === w) inv(steve).setItem(i, undefined);
    ui.pick(steve, pickText(WEAPON_BUTTON));
    ui.respond(steve, { canceled: true });
    await cmenu.openMyClass(steve, undefined);
    await settle();
    assert.ok(has(steve, w), "re-given from My Class");
    const stack = Array.from({ length: 36 }, (_, i) => inv(steve).getItem(i)).find((s) => s?.typeId === w);
    assert.ok(stack.getLore().at(-1).includes(`${P.name} only`));
    // someone else holding it
    const thief = join("Thief");
    inv(thief).setItem(0, stack.clone());
    thief.selectedSlotIndex = 0;
    H.runTicks(61);
    assert.ok(said(thief, `can wield`), "told in chat");
    const hurt = H.fireBefore("entityHurt", { hurtEntity: steve, damage: 5, damageSource: { cause: "entityAttack", damagingEntity: thief } });
    assert.equal(hurt.cancel, true, "their hit does nothing");
    assert.ok(inv(thief).getItem(0), "the item is not taken");
    const use = H.fireBefore("itemUse", { source: thief, itemStack: stack });
    assert.equal(use.cancel, true);
    inv(steve).setItem(0, stack.clone());
    steve.selectedSlotIndex = 0;
    const own = H.fireBefore("entityHurt", { hurtEntity: thief, damage: 5, damageSource: { cause: "entityAttack", damagingEntity: steve } });
    assert.equal(own.cancel, false, "its own class hits normally");
    clean();
});

test("title: shows in chat and on the name tag only after the title unlock", async () => {
    const tag = `${P.color}[${P.title.charAt(0).toUpperCase()}${P.title.slice(1)}]§r`;
    H.clearWorldMessages();
    H.chat(steve, "before");
    await settle(1);
    assert.ok(!H.worldMessages().some((m) => m.includes(tag)), H.worldMessages().join("|"));
    state.unlock(steve, "title");
    assert.ok(steve.nameTag.includes(tag), steve.nameTag);
    H.clearWorldMessages();
    H.chat(steve, "hello");
    await settle(1);
    assert.ok(H.worldMessages().some((m) => m.includes(tag) && m.includes("hello")), H.worldMessages().join("|"));
    clean();
});

test("menus: My Class for members and the classless, player menu entry, HUD values, admin screens", async () => {
    const newbie = join("Newbie");
    const cl = ui.discover(newbie);
    cmenu.openMyClass(newbie, undefined);
    const f = await cl;
    assert.ok(f.body.includes("Find a shrine to choose your class"));
    for (const c of CLASSES) if (c.shrine?.hint) assert.ok(plain(f.body).includes(plain(c.shrine.hint)), `hint of ${c.id}`);
    const mine = ui.discover(steve);
    cmenu.openMyClass(steve, undefined);
    const m = await mine;
    assert.ok(m.body.includes(`Level §f${state.getClassState(steve).level}`) && m.body.includes("XP"));
    for (const t of ["Class Quests", "Bounties", WEAPON_BUTTON.split("\n")[0], "Oath Sigil", "Free Will Build"]) assert.ok(m.buttons.some((b) => b.text.includes(t)), t);
    globalThis.__classesStub.length = 0;
    ui.pick(steve, pickText("Class Quests\n§8the story acts"));
    ui.respond(steve, { canceled: true });
    await cmenu.openMyClass(steve, undefined);
    ui.pick(steve, pickText("Bounties\n§8short jobs, perks"));
    ui.respond(steve, { canceled: true });
    await cmenu.openMyClass(steve, undefined);
    await settle();
    assert.deepEqual(globalThis.__classesStub, ["quests", "bounties"], "QUESTS' screens open from My Class");
    const mod = getModule("classes");
    assert.equal(mod.playerMenu.text, "My Class");
    assert.deepEqual(mod.hud(steve), { class: P.name, classlevel: state.getClassState(steve).level });
    assert.deepEqual(mod.hud(newbie), { class: "none", classlevel: "none" });
    // admin: settings, shrine list, remove
    ui.pick(admin, pickText("Settings\n§8cost, paid text"));
    ui.respond(admin, { formValues: ["2.5k", "Buy {class} at the store!", false] });
    ui.respond(admin, { canceled: true });
    await cindex.openClassAdmin(admin, undefined);
    await settle();
    assert.equal(shrines.classCfg().switchCost, 2500);
    assert.equal(shrines.classCfg().paidText, "Buy {class} at the store!");
    assert.equal(shrines.classCfg().particles, false);
    const s = shrines.listShrines().find((x) => x.id === B.id);
    ui.pick(admin, pickText("Shrines\n§8list, teleport, remove"));
    ui.pick(admin, pickText(`${B.color}${B.name}\n§8${s.x} ${s.y} ${s.z}`));
    ui.pick(admin, pickText("§cRemove shrine"));
    ui.respond(admin, { canceled: true });
    await cindex.openClassAdmin(admin, undefined);
    await settle();
    assert.equal(shrines.listShrines().some((x) => x.id === B.id), false, "removed");
    assert.deepEqual(globalThis.__classesStub.filter((x) => x.startsWith("init")), [], "(init ran at world load)");
    clean();
});

test("/reset: class and progress wiped (stats and title off), paid tags only when ticked", async () => {
    const parts = resetParts();
    assert.equal(parts.find((p) => p.id === "classes")?.on, true);
    assert.equal(parts.find((p) => p.id === "classtags")?.on, false, "paid unlocks are kept unless ticked");
    const tag = `${P.color}[`;
    const out = resetPlayer({ id: steve.id, name: steve.name, player: steve }, ["classes"]);
    assert.deepEqual(out.failed, []);
    assert.equal(state.getClassId(steve), undefined);
    assert.equal(state.knownClasses(steve).length, 0, "every class's progress is gone");
    state.forgetPlayer(steve.id);
    assert.equal(state.getClassState(steve), undefined, "also in storage");
    for (const s of P.stats) assert.equal(steve.fx.get(s.effect), undefined, `${s.effect} removed`);
    assert.ok(!steve.nameTag.includes(tag), steve.nameTag);
    assert.ok(steve.hasTag(`classes:${P.id}`), "the purchase survives a normal reset");
    resetPlayer({ id: steve.id, name: steve.name, player: steve }, ["classtags"]);
    assert.equal(steve.hasTag(`classes:${P.id}`), false);
    clean();
});

test("world load ran initAbilities and initClassQuests; nothing threw during the run", () => {
    assert.equal(globalThis.__classesInit?.abilities, 1);
    assert.equal(globalThis.__classesInit?.quests, 1);
    assert.deepEqual(H.getExceptions(), []);
});

await run();
