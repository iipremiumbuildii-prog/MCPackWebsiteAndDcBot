// Classes, PRICES (classes/prices.js): the real-money price of each PAID class, typed by the owner
// (the pack sells nothing, so it cannot know it). Stored in the world (core/db.js Store
// "class_prices"), read back by priceOf; priceTag gives the short coloured tag for a class button
// (only paid classes, only when set, always fitting the 24-character line with the class name);
// priceLine puts the price in front of shrines.js classCfg().paidText (just the paid text while no
// price is set, "" for a free class). The admin modal has one field per paid class, saves them
// (empty hides one, over 16 characters saves nothing), logs the change in the staff action log and
// refuses non-admins. Boots the whole pack. Run from ROOT:
//   node harness/runall.mjs scenario.classes_prices
// NOT covered: where menu.js / shrines.js / index.js show these (wired by the lead; their own tests).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const prices = await import(`${S}classes/prices.js`);
const shrines = await import(`${S}classes/shrines.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { flushAll, loadJSON } = await import(`${S}core/db.js`);
const { buttonText, visibleLength } = await import(`${S}core/ui.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { readLog } = await import(`${S}staff/logs.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const FREE = CLASSES.filter((c) => !c.paid);
const PAID = CLASSES.filter((c) => c.paid);
const [P, Q, R] = PAID;
const plain = (s) => String(s ?? "").replace(/§./g, "");
const paidText = (c) => shrines.classCfg().paidText.replace(/\{class\}/g, c.name);

function join(name, op = false) {
    const p = H.addPlayer({ name, op, location: { x: 0, y: 65, z: 0 } });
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
function clearAll() {
    for (const c of PAID) assert.equal(prices.setPrice(c.id, "").ok, true);
}
/** The next form `open()` shows this player (auto-cancelled). */
async function formOf(p, open) {
    let shown;
    const seen = ui.discover(p).then((f) => (shown = f));
    const done = Promise.resolve().then(open);
    await Promise.race([seen, done]);
    await settle();
    if (!shown) throw new Error(`no form was shown to ${p.name}`);
    return shown;
}

// -------------------------------------------------------------------------------------------------
test("the data: three paid classes, four free", () => {
    assert.deepEqual(PAID.map((c) => c.id), ["hollowborn", "galeborn", "starwright"]);
    assert.equal(FREE.length, 4);
    assert.deepEqual(prices.paidClasses().map((c) => c.id), PAID.map((c) => c.id));
    clean();
});

test("set/get: a paid class's price is kept in the world and read back; free and unknown classes have none", () => {
    clearAll();
    for (const c of CLASSES) assert.equal(prices.priceOf(c.id), "", `${c.id}: nothing set yet`);
    assert.deepEqual(prices.setPrice(P.id, "  $4.99  "), { ok: true, price: "$4.99" }, "trimmed");
    assert.equal(prices.priceOf(P.id), "$4.99");
    assert.equal(prices.priceOf(P), "$4.99", "a class object works too");
    assert.equal(prices.setPrice(Q.id, "§a9.99\n USD").price, "9.99 USD", "colour codes and line breaks dropped");
    assert.equal(prices.priceOf(Q.id), "9.99 USD");
    for (const c of FREE) {
        const r = prices.setPrice(c.id, "$1");
        assert.equal(r.ok, false, `${c.id}: a free class has no price`);
        assert.ok(r.error.includes("not a paid class"));
        assert.equal(prices.priceOf(c.id), "");
    }
    assert.equal(prices.setPrice("nobody", "$1").ok, false, "an unknown class");
    assert.equal(prices.priceOf("nobody"), "");
    assert.equal(prices.priceOf(undefined), "");
    // saved to the world (a world setting, not per player)
    flushAll();
    assert.deepEqual(loadJSON("class_prices", null), { [P.id]: "$4.99", [Q.id]: "9.99 USD" });
    clean();
});

test("length limit: up to 16 characters; longer is refused and the old price stays", () => {
    clearAll();
    assert.equal(prices.PRICE_MAX, 16);
    assert.equal(prices.setPrice(P.id, "$4.99").ok, true);
    const r = prices.setPrice(P.id, "x".repeat(17));
    assert.equal(r.ok, false);
    assert.ok(r.error.includes("16"));
    assert.equal(prices.priceOf(P.id), "$4.99", "unchanged");
    assert.equal(prices.setPrice(P.id, "y".repeat(16)).ok, true, "exactly 16 is fine");
    assert.equal(prices.priceOf(P.id), "y".repeat(16));
    assert.equal(prices.setPrice(P.id, `§c${"z".repeat(16)}§r`).ok, true, "colour codes do not count");
    clean();
});

test("tags only for paid classes with a price, always fitting the button line with the name", () => {
    clearAll();
    for (const c of CLASSES) assert.equal(prices.priceTag(c), "", `${c.id}: no tag before a price is set`);
    prices.setPrice(P.id, "$4.99");
    assert.equal(prices.priceTag(P), "§6$4.99");
    assert.equal(prices.priceTag(P.id), "§6$4.99", "an id works too");
    assert.equal(prices.priceTag(Q), "", "only the classes that have one");
    for (const c of FREE) assert.equal(prices.priceTag(c), "", `${c.id}: free, no tag`);
    // the longest allowed price next to every paid class's name still fits 24 visible characters
    for (const c of PAID) {
        prices.setPrice(c.id, "9999.99 USD/year");
        const tag = prices.priceTag(c);
        assert.ok(tag.startsWith("§6"), `${c.id}: coloured`);
        const line = `${c.color}${c.name} ${tag}`;
        assert.ok(visibleLength(line) <= 24, `${c.id}: "${plain(line)}" is ${visibleLength(line)} characters`);
        assert.equal(buttonText(line), line, "no colour the dark forms swap, nothing cut by the safety net");
        if (visibleLength(`${c.name} 9999.99 USD/year`) > 24) assert.ok(plain(tag).endsWith("..."), `${c.id}: cut with "..."`);
    }
    prices.setPrice(R.id, "$4.99");
    assert.equal(prices.priceTag(R), "§6$4.99", "a short price is never cut");
    assert.equal(prices.priceTag(R, 24), "§6$4.99", "room can be given (a line of its own)");
    prices.setPrice(R.id, "1234567890");
    assert.equal(plain(prices.priceTag(R, 6)), "123...", "a price that does not fit the room is cut");
    assert.equal(prices.priceTag(R, 3), "", "no room at all: no tag");
    clean();
});

test("empty hides it: priceLine is the paid text alone, the price in front once set; free classes get nothing", () => {
    clearAll();
    for (const c of FREE) assert.equal(prices.priceLine(c), "", `${c.id}: free`);
    assert.equal(prices.priceLine(P), `§d${paidText(P)}`, "no price: exactly the paid-text line the page shows today");
    assert.ok(!prices.priceLine(P).includes("{class}"), "{class} is filled in");
    prices.setPrice(P.id, "$4.99");
    const line = prices.priceLine(P);
    assert.ok(line.startsWith("§6Price: §f$4.99"), line);
    assert.ok(line.includes("real money"), "not to be read as in-game $");
    assert.ok(line.endsWith(`§d${paidText(P)}`), "the admin's paid text still says where to buy it");
    assert.ok(!line.includes("\n"), "one line");
    assert.ok(!/§[08]/.test(line), "no colour the dark forms cannot show");
    // the admin's paid text is used as it is
    const before = shrines.classCfg().paidText;
    shrines.setClassCfg("paidText", "Buy the {class} at store.example.net");
    assert.equal(prices.priceLine(P), `§6Price: §f$4.99§6 (real money) - §dBuy the ${P.name} at store.example.net`);
    shrines.setClassCfg("paidText", before);
    // clearing hides it again
    prices.setPrice(P.id, "");
    assert.equal(prices.priceOf(P.id), "");
    assert.equal(prices.priceTag(P), "");
    assert.equal(prices.priceLine(P), `§d${paidText(P)}`);
    flushAll();
    assert.equal(P.id in loadJSON("class_prices", {}), false, "an empty price is removed, not stored as \"\"");
    clean();
});

test("the admin modal: one field per paid class with the current price; saves, hides empty ones, logs it", async () => {
    clearAll();
    prices.setPrice(Q.id, "$2");
    const admin = join("Boss", true);
    const form = await formOf(admin, () => prices.openPaidPricesAdmin(admin, undefined));
    assert.equal(plain(form.title), "Paid Class Prices");
    assert.equal(form.fields.length, PAID.length, "one field per paid class, none for free ones");
    PAID.forEach((c, i) => {
        assert.equal(form.fields[i].kind, "text");
        assert.ok(plain(form.fields[i].label).includes(c.name), `field ${i} is ${c.name}`);
        assert.equal(form.fields[i].defaultValue, prices.priceOf(c.id), `${c.name}: the current price is filled in`);
        assert.ok(/USD/.test(form.fields[i].placeholder), "the example names the currency (in-game money is \"$\" too)");
    });
    for (const f of form.fields) for (const l of plain(f.label).split("\n")) assert.ok(l.length <= 100, `label line "${l}"`);
    let backs = 0;
    const back = () => backs++;
    admin.messages.length = 0;
    ui.respond(admin, { formValues: ["  $4.99 ", "", "§a9.99 USD"] });
    await prices.openPaidPricesAdmin(admin, back);
    await settle();
    assert.equal(prices.priceOf(P.id), "$4.99");
    assert.equal(prices.priceOf(Q.id), "", "emptied: hidden");
    assert.equal(prices.priceOf(R.id), "9.99 USD");
    assert.equal(backs, 1, "back to the admin menu");
    assert.ok(admin.messages.some((m) => m.includes("Paid class prices saved")), admin.messages.join(" | "));
    const log = readLog("mod", "Boss").find((e) => e.x.startsWith("set paid class prices"));
    assert.ok(log, "in the staff action log");
    assert.equal(log.x, `set paid class prices: ${P.name} $4.99, ${Q.name} (hidden), ${R.name} 9.99 USD`);
    // the same values again: nothing changed, nothing logged
    const logged = readLog("mod").length;
    ui.respond(admin, { formValues: ["$4.99", "", "9.99 USD"] });
    await prices.openPaidPricesAdmin(admin, back);
    await settle();
    assert.equal(readLog("mod").length, logged, "no change, no log line");
    assert.ok(admin.messages.some((m) => m.includes("No price changed")));
    clean();
});

test("the admin modal: a price over 16 characters saves nothing; closing it changes nothing", async () => {
    clearAll();
    prices.setPrice(P.id, "$4.99");
    const admin = join("Boss2", true);
    let backs = 0;
    ui.respond(admin, { formValues: ["$1", "x".repeat(17), "$3"] });
    await prices.openPaidPricesAdmin(admin, () => backs++);
    await settle();
    assert.equal(prices.priceOf(P.id), "$4.99", "nothing saved, not even the valid ones");
    assert.equal(prices.priceOf(Q.id), "");
    assert.equal(prices.priceOf(R.id), "");
    assert.ok(admin.messages.some((m) => m.includes("too long") && m.includes(Q.name)), admin.messages.join(" | "));
    assert.equal(backs, 1);
    ui.respond(admin, { canceled: true });
    await prices.openPaidPricesAdmin(admin, () => backs++);
    await settle();
    assert.equal(prices.priceOf(P.id), "$4.99");
    assert.equal(backs, 2, "closed: back");
    clean();
});

test("the admin modal refuses a non-admin, before and after the form", async () => {
    clearAll();
    const pleb = join("Pleb");
    const res = await prices.openPaidPricesAdmin(pleb, () => assert.fail("no back for a non-admin"));
    assert.equal(res, undefined);
    assert.ok(pleb.messages.some((m) => m.includes("admin action")), "told why");
    // an admin demoted while the form is open: the answer is thrown away
    const demoted = join("Demoted", true);
    ui.respond(demoted, { formValues: ["$99", "$99", "$99"] });
    const pending = prices.openPaidPricesAdmin(demoted, () => assert.fail("no back after the demotion"));
    demoted.playerPermissionLevel = pleb.playerPermissionLevel; // a plain member now
    await pending;
    await settle();
    for (const c of PAID) assert.equal(prices.priceOf(c.id), "", `${c.id}: not saved`);
    clean();
});

await run();
