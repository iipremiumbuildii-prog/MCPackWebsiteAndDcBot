// Classes, CHOOSE part (BOSSES_CONTRACT.md): choosing a class from My Class ("Choose a Class", the
// class page, the Join confirm) and Switch Class with the shrines' cost and rules (classes/menu.js,
// classes/shrines.js), paid classes only with their classes:<id> unlock, the one-time shrine bonus per
// class (class XP at your own class's shrine, Upgrade Dust at any other) and its /reset
// (classes/reset.js), and the class tag in chat, combined with chat ranks, nicknames and the title
// (the chat part of classes/index.js).
// Boots the whole pack - real QUESTS, ABILITIES, gear - so a join from the menu is checked against a
// join at a shrine. Run from ROOT:
//   node harness/runall.mjs scenario.classes_choose
// NOT covered: the Upgrade Dust item itself (FORGE's test), how the class colours look in real chat.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const shrines = await import(`${S}classes/shrines.js`);
const cmenu = await import(`${S}classes/menu.js`);
const cindex = await import(`${S}classes/index.js`);
const { SIGIL_ID } = await import(`${S}classes/items.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { resetPlayer } = await import(`${S}core/reset.js`);
const { fmtMoney, getMoney, setMoney } = await import(`${S}core/money.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { buttonText } = await import(`${S}core/ui.js`);
const cr = await import(`${S}social/chatranks.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const FREE = CLASSES.filter((c) => !c.paid);
const PAID = CLASSES.filter((c) => c.paid);
const [A, B] = FREE;
const P = PAID[0];
const DUST = (c) => `sg:dust_${c.id}`;

// --- helpers --------------------------------------------------------------------------------------
// The mock's effects are stubs; model them per player (as scenario.classes_core does).
function withEffects(p) {
    const fx = new Map();
    const key = (id) => String(id).replace(/^minecraft:/, "");
    p.fx = fx;
    p.getEffect = (id) => fx.get(key(id));
    p.getEffects = () => [...fx.values()];
    p.addEffect = (id, duration, opts = {}) => {
        const e = { typeId: key(id), duration, amplifier: opts.amplifier ?? 0, showParticles: opts.showParticles };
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
const plain = (s) => String(s ?? "").replace(/§./g, "");
const inv = (p) => p.getComponent("minecraft:inventory").container;
const count = (p, id) => Array.from({ length: 36 }, (_, i) => inv(p).getItem(i)).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);
const said = (p, part) => p.messages.some((m) => m.includes(part));
const pick = (p, text) => ui.pick(p, buttonText(text));
/** The next form `open()` shows this player (auto-cancelled): its title, body and buttons. */
async function formOf(p, open) {
    let shown;
    const seen = ui.discover(p).then((f) => (shown = f));
    const done = Promise.resolve().then(open); // a throw before any form fails the test instead of hanging it
    await Promise.race([seen, done]);
    await settle();
    if (!shown) throw new Error(`no form was shown to ${p.name}`);
    return shown;
}
const btn = (form, part) => form.buttons.map((b) => b.text).find((t) => plain(t).includes(part));
const occurrences = (text, part) => text.split(part).length - 1;

const dim = H.dimension();
function shrineBlock(x, c) {
    const pos = { x, y: 64, z: 40 };
    H.setBlock("minecraft:overworld", pos, "minecraft:lodestone");
    shrines.placeShrine("minecraft:overworld", pos, c.id, "minecraft:lodestone");
    return dim.getBlock(pos);
}
function tap(player, blk) {
    return H.fireBefore("playerInteractWithBlock", { player, block: blk, blockFace: "Up", faceLocation: blk.location, isFirstEvent: true });
}
/** Use a shrine block; the page is closed unless answers are queued. Returns the page. */
async function visit(player, blk, answers = []) {
    if (!answers.length) return formOf(player, () => tap(player, blk));
    for (const a of answers) typeof a === "string" ? pick(player, a) : ui.respond(player, a);
    tap(player, blk);
    await settle();
    return undefined;
}
/** Walk My Class > Choose a Class > <c> > Join > confirm; My Class then opens (closed here). */
async function joinFromMenu(p, c, confirmAnswer = { selection: 1 }) {
    const home = await formOf(p, () => cmenu.openMyClass(p, undefined));
    ui.pick(p, btn(home, c.name));
    pick(p, `§l§aJoin ${c.name}`);
    ui.respond(p, confirmAnswer);
    ui.respond(p, { canceled: true }); // My Class after joining, or the page again after a cancel
    await cmenu.openMyClass(p, undefined);
    await settle();
}
const withoutJoined = (st) => ({ ...st, progress: undefined });

const admin = join("Boss", true);
const blkA = shrineBlock(0, A);
const blkB = shrineBlock(4, B);
const blkA2 = shrineBlock(8, A); // a second shrine of the same class
const dustIds = CLASSES.map(DUST);
const hadDust = dustIds.filter((id) => H.knownItemIds.has(id)); // FORGE's items, once they exist
function dustExists(on) {
    for (const id of dustIds) on ? H.knownItemIds.add(id) : H.knownItemIds.delete(id);
}
function restoreDust() {
    dustExists(false);
    for (const id of hadDust) H.knownItemIds.add(id);
}

// -------------------------------------------------------------------------------------------------
test("Choose a Class: a classless player's My Class lists all seven, the paid ones marked", async () => {
    const newbie = join("Newbie");
    const f = await formOf(newbie, () => cmenu.openMyClass(newbie, undefined));
    assert.equal(plain(f.title), "Choose a Class");
    assert.equal(CLASSES.length, 7);
    for (const c of CLASSES) {
        const t = btn(f, c.name);
        assert.ok(t, `a button for ${c.name}`);
        assert.equal(plain(t).includes("(paid)"), !!c.paid, `${c.name}: marked paid only when paid`);
    }
    assert.ok(plain(f.body).includes("Find a shrine to choose your class"), "the shrines are still pointed at");
    for (const c of CLASSES) if (c.shrine?.hint) assert.ok(plain(f.body).includes(plain(c.shrine.hint)), `hint of ${c.id}`);
    assert.ok(!f.buttons.some((b) => plain(b.text).includes("Switch Class")), "nothing to switch from");
    // the class page: the shrine's page, with a Join button
    const page = await formOf(newbie, () => cmenu.openClassChoice(newbie, A, undefined));
    assert.ok(plain(page.body).includes(plain(shrines.classPage(A))), "the same page the shrine shows");
    assert.ok(page.buttons.some((b) => plain(b.text) === `Join ${A.name}`));
    clean();
});

test("Join from the menu: a confirm, then exactly what a shrine join does (state, sigil, stats, quests)", async () => {
    const viaMenu = join("MenuJoiner");
    const viaShrine = join("ShrineJoiner");
    setMoney(viaMenu, 1000);
    // Cancel on the confirm: still classless, nothing charged.
    await joinFromMenu(viaMenu, A, { selection: 0 });
    assert.equal(state.getClassId(viaMenu), undefined);
    H.clearWorldMessages();
    await joinFromMenu(viaMenu, A);
    assert.equal(state.getClassId(viaMenu), A.id);
    assert.equal(getMoney(viaMenu), 1000, "the first class is free");
    await visit(viaShrine, blkA, ["§l§aSwear the Oath"]);
    assert.equal(state.getClassId(viaShrine), A.id, "joining at a shrine keeps working");
    assert.deepEqual(withoutJoined(state.getClassState(viaMenu)), withoutJoined(state.getClassState(viaShrine)));
    for (const p of [viaMenu, viaShrine]) {
        assert.equal(count(p, SIGIL_ID), 1, `${p.name}: the Oath Sigil`);
        for (const s of A.stats) assert.equal(p.fx.get(String(s.effect).replace(/^minecraft:/, ""))?.amplifier, s.amplifier, `${p.name}: ${s.effect}`);
        assert.ok(said(p, "Your story begins"), `${p.name}: QUESTS starts the story`);
        assert.ok(H.worldMessages().some((m) => m.includes(`${p.name}§7 swore the oath of the ${A.color}${A.name}`)), `${p.name}: announced`);
    }
    clean();
});

test("paid classes: no Join without the classes:<id> unlock; with it they join like any class", async () => {
    const fan = join("Fan");
    const locked = await formOf(fan, () => cmenu.openClassChoice(fan, P, undefined));
    assert.ok(!locked.buttons.some((b) => plain(b.text).includes("Join")), "no Join button");
    assert.ok(locked.body.includes(shrines.classCfg().paidText.replace(/\{class\}/g, P.name)), "the paid text");
    const res = shrines.swearOath(fan, P.id);
    assert.equal(res.ok, false, "and the oath itself refuses");
    fan.addTag(`classes:${P.id}`);
    await joinFromMenu(fan, P);
    assert.equal(state.getClassId(fan), P.id);
    clean();
});

test("Switch Class: the shrines' cost and rules - too poor, cancel, charged, progress kept", async () => {
    const sw = join("Switcher");
    await joinFromMenu(sw, A);
    state.addClassXp(sw, 450);
    shrines.setClassCfg("switchCost", 10000);
    setMoney(sw, 5000);
    const home = await formOf(sw, () => cmenu.openMyClass(sw, undefined));
    const sText = btn(home, "Switch Class");
    assert.ok(sText, "members get Switch Class");
    assert.ok(plain(sText).includes(plain(fmtMoney(10000))), `the cost is on the button: ${plain(sText)}`);
    assert.ok(!home.buttons.some((b) => plain(b.text).includes("Join")));
    // the list: every other class, never the current one
    const list = await formOf(sw, () => cmenu.openSwitchClass(sw, undefined));
    for (const c of CLASSES) assert.equal(!!btn(list, c.name), c.id !== A.id, `${c.name} listed`);
    const toB = async (answer) => {
        const page = await formOf(sw, () => cmenu.openClassChoice(sw, B, undefined));
        assert.ok(page.buttons.some((b) => plain(b.text) === `Switch to ${B.name}`));
        pick(sw, `§l§aSwitch to ${B.name}`);
        if (answer) ui.respond(sw, answer);
        ui.respond(sw, { canceled: true }); // the page again, or My Class after the switch
        await cmenu.openClassChoice(sw, B, undefined);
        await settle();
    };
    await toB(undefined); // cannot afford: refused before any confirm
    assert.equal(state.getClassId(sw), A.id);
    assert.ok(said(sw, "Switching class costs"));
    setMoney(sw, 15000);
    await toB({ selection: 0 }); // Cancel
    assert.equal(state.getClassId(sw), A.id);
    assert.equal(getMoney(sw), 15000, "a cancelled switch costs nothing");
    await toB({ selection: 1 });
    assert.equal(state.getClassId(sw), B.id);
    assert.equal(getMoney(sw), 5000, "$10,000 charged, as at a shrine");
    // back to A through the switch list, at a changed cost: the old level returns
    shrines.setClassCfg("switchCost", 2500);
    const home2 = await formOf(sw, () => cmenu.openMyClass(sw, undefined));
    const list2 = await formOf(sw, () => cmenu.openSwitchClass(sw, undefined));
    ui.pick(sw, btn(home2, "Switch Class"));
    ui.pick(sw, btn(list2, A.name));
    pick(sw, `§l§aSwitch to ${A.name}`);
    ui.respond(sw, { selection: 1 });
    ui.respond(sw, { canceled: true });
    await cmenu.openMyClass(sw, undefined);
    await settle();
    assert.equal(state.getClassId(sw), A.id);
    assert.equal(state.getClassState(sw).xp, 450, "the old progress is back");
    assert.equal(getMoney(sw), 2500);
    // a paid class without the unlock shows in the list, but its page has no Switch button
    const locked = await formOf(sw, () => cmenu.openClassChoice(sw, P, undefined));
    assert.ok(!locked.buttons.some((b) => plain(b.text).includes("Switch to")));
    shrines.setClassCfg("switchCost", 10000);
    clean();
});

test("shrine bonus: once per class - XP at your own class's shrine, Upgrade Dust elsewhere; /reset clears it", async () => {
    const hunter = join("Hunter");
    await joinFromMenu(hunter, A);
    // Before FORGE's dust item exists nothing is handed out, and the bonus waits.
    dustExists(false);
    let page = await visit(hunter, blkB);
    assert.equal(count(hunter, DUST(B)), 0);
    assert.ok(!plain(page.body).includes("First find"), "no bonus line while the dust cannot be made");
    dustExists(true);
    page = await visit(hunter, blkB);
    assert.equal(count(hunter, DUST(B)), 2, "2 of that class's Upgrade Dust");
    assert.ok(plain(page.body).includes("First find"), plain(page.body));
    assert.ok(said(hunter, `${B.name} Dust`));
    await visit(hunter, blkB);
    assert.equal(count(hunter, DUST(B)), 2, "only once");
    // own class: class XP, once - a second shrine of the same class gives nothing more
    const xp = state.getClassState(hunter).xp;
    page = await visit(hunter, blkA);
    assert.equal(state.getClassState(hunter).xp, xp + 200, "200 class XP");
    assert.ok(plain(page.body).includes("200 class XP"));
    await visit(hunter, blkA);
    await visit(hunter, blkA2);
    assert.equal(state.getClassState(hunter).xp, xp + 200, "once per class, whichever shrine");
    assert.equal(count(hunter, DUST(A)), 0, "and no dust for it");
    // per player: somebody else still gets theirs; a classless finder gets dust
    const drifter = join("Drifter");
    await visit(drifter, blkA);
    assert.equal(count(drifter, DUST(A)), 2, "classless: that class's dust");
    // swearing the oath right after still works; the bonus is not given twice
    await visit(drifter, blkA, ["§l§aSwear the Oath"]);
    assert.equal(state.getClassId(drifter), A.id);
    assert.equal(state.getClassState(drifter).xp, 0);
    assert.equal(count(drifter, DUST(A)), 2);
    // /reset (the classes part) forgets the finds
    const out = resetPlayer({ id: hunter.id, name: hunter.name, player: hunter }, ["classes"]);
    assert.deepEqual(out.failed, []);
    await visit(hunter, blkB);
    assert.equal(count(hunter, DUST(B)), 4, "found again after a reset");
    restoreDust();
    clean();
});

test("chat: [Class] in the class colour for every member, with chat ranks, nicknames and the title; never twice", async () => {
    const say = async (p, text) => {
        H.clearWorldMessages();
        H.chat(p, text);
        await settle(1);
        const lines = H.worldMessages().filter((m) => m.includes(text));
        assert.equal(lines.length, 1, H.worldMessages().join(" | "));
        return lines[0];
    };
    const talker = join("Talker");
    const tagOf = (c) => `${c.color}[${c.name}]§r`;
    let line = await say(talker, "classless hi");
    for (const c of CLASSES) assert.ok(!line.includes(`[${c.name}]`), `classless: no tag (${line})`);
    await joinFromMenu(talker, A);
    line = await say(talker, "hello there");
    assert.equal(occurrences(line, tagOf(A)), 1, line);
    assert.ok(line.indexOf(tagOf(A)) < line.indexOf("Talker"), "in front of the name");
    assert.equal(occurrences(talker.nameTag, tagOf(A)), 1, `name tag: ${talker.nameTag}`);
    // a chat rank and a nickname: all three, each once
    assert.ok(cr.giveChatRank(talker, "Media", admin).ok);
    H.runTicks(3);
    H.runCommand(talker, "nick Buddy_1");
    H.runTicks(2);
    line = await say(talker, "with rank");
    assert.equal(occurrences(line, "[Media]"), 1, line);
    assert.equal(occurrences(line, tagOf(A)), 1, line);
    assert.ok(line.includes("§fBuddy_1§r") && !line.includes("~"), line);
    assert.ok(line.indexOf("[Media]") < line.indexOf(tagOf(A)), "the chat rank still leads the line");
    // the title (after Act III) joins it, the class tag stays once
    state.unlock(talker, "title");
    line = await say(talker, "titled");
    const title = `${A.color}[${A.title.charAt(0).toUpperCase()}${A.title.slice(1)}]§r`;
    assert.equal(occurrences(line, tagOf(A)), 1, line);
    assert.equal(occurrences(line, title), 1, line);
    assert.equal(occurrences(talker.nameTag, tagOf(A)), 1, talker.nameTag);
    // switch: the new class's tag replaces the old one
    shrines.setClassCfg("switchCost", 0);
    assert.equal(shrines.swearOath(talker, B.id).ok, true);
    line = await say(talker, "switched");
    assert.equal(occurrences(line, tagOf(B)), 1, line);
    assert.ok(!line.includes(`[${A.name}]`), line);
    assert.ok(!talker.nameTag.includes(`[${A.name}]`), talker.nameTag);
    shrines.setClassCfg("switchCost", 10000);
    // /reset: classless again, no tag anywhere
    resetPlayer({ id: talker.id, name: talker.name, player: talker }, ["classes"]);
    line = await say(talker, "reset done");
    for (const c of CLASSES) assert.ok(!line.includes(`[${c.name}]`) && !talker.nameTag.includes(`[${c.name}]`), line);
    assert.equal(cindex.classTag(talker), undefined);
    clean();
});

await run();
