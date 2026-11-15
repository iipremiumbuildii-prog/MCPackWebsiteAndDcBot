// Verify-only (prices_verify copy): the proposed wiring shows the prices in the real screens.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const prices = await import(`${S}classes/prices.js`);
const shrines = await import(`${S}classes/shrines.js`);
const cmenu = await import(`${S}classes/menu.js`);
const cindex = await import(`${S}classes/index.js`);
const state = await import(`${S}classes/state.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { visibleLength } = await import(`${S}core/ui.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const FREE = CLASSES.filter((c) => !c.paid);
const PAID = CLASSES.filter((c) => c.paid);
const [P, Q, R] = PAID;
const plain = (s) => String(s ?? "").replace(/§./g, "");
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
async function formOf(p, open) {
    let shown;
    const seen = ui.discover(p).then((f) => (shown = f));
    const done = Promise.resolve().then(open);
    await Promise.race([seen, done]);
    await settle();
    if (!shown) throw new Error(`no form was shown to ${p.name}`);
    return shown;
}
const btn = (form, part) => form.buttons.map((b) => b.text).find((t) => plain(t).includes(part));

test("Choose a Class: price on the paid buttons (longest price too), (paid) when unset, price in the hints", async () => {
    prices.setPrice(P.id, "$4.99");
    prices.setPrice(Q.id, "");
    prices.setPrice(R.id, "9999.99 USD/year");
    const p = join("Newbie");
    const f = await formOf(p, () => cmenu.openMyClass(p, undefined));
    for (const t of f.buttons.map((b) => b.text)) for (const l of t.split("\n")) assert.ok(visibleLength(l) <= 24, `"${plain(l)}"`);
    assert.equal(plain(btn(f, P.name)).split("\n")[0], `${P.name} $4.99`);
    assert.equal(plain(btn(f, Q.name)).split("\n")[0], `${Q.name} (paid)`);
    assert.ok(plain(btn(f, R.name)).split("\n")[0].endsWith("..."), plain(btn(f, R.name)));
    for (const c of FREE) assert.equal(plain(btn(f, c.name)).split("\n")[0], c.name);
    assert.ok(plain(f.body).includes(`${P.name} (supporter, $4.99 real money):`), plain(f.body));
    assert.ok(plain(f.body).includes(`${Q.name} (supporter):`), "unset: as today");
    console.log("  button:", JSON.stringify(btn(f, P.name)), "|", JSON.stringify(btn(f, R.name)));
    // the locked page: price line in front of the paid text
    const page = await formOf(p, () => cmenu.openClassChoice(p, P, undefined));
    assert.ok(plain(page.body).includes(`Price: $4.99 (real money) - ${shrines.classCfg().paidText.replace(/\{class\}/g, P.name)}`), plain(page.body));
    const pageQ = await formOf(p, () => cmenu.openClassChoice(p, Q, undefined));
    assert.ok(!plain(pageQ.body).includes("Price:"), "unset: no price");
    assert.ok(plain(pageQ.body).includes(shrines.classCfg().paidText.replace(/\{class\}/g, Q.name)));
    // once unlocked, the oath line replaces it
    p.addTag(shrines.PAID_TAG(P.id));
    const page2 = await formOf(p, () => cmenu.openClassChoice(p, P, undefined));
    assert.ok(!plain(page2.body).includes("Price:"), "unlocked: no price line");
    clean();
});

test("Switch Class list of a member shows it too", async () => {
    const m = join("Member");
    state.joinClass(m, FREE[0].id);
    const f = await formOf(m, () => cmenu.openSwitchClass(m, undefined));
    for (const t of f.buttons.map((b) => b.text)) for (const l of t.split("\n")) assert.ok(visibleLength(l) <= 24, `"${plain(l)}"`);
    assert.equal(plain(btn(f, P.name)).split("\n")[0], `${P.name} $4.99`);
    clean();
});

test("admin Classes menu has Paid Class Prices, and it opens the prices form", async () => {
    const a = join("Boss", true);
    const f = await formOf(a, () => cindex.openClassAdmin(a, undefined));
    const b = btn(f, "Paid Class Prices");
    assert.ok(b, f.buttons.map((x) => plain(x.text)).join(" | "));
    ui.pick(a, b); // answers the admin menu, which then opens the prices modal
    ui.respond(a, { canceled: true }); // the admin menu again, after the (spied, closed) modal
    let second;
    const p = cindex.openClassAdmin(a, undefined);
    const seen = ui.discover(a).then((x) => (second = x));
    await Promise.race([seen, p]);
    await settle();
    assert.ok(second, "a second form");
    assert.equal(plain(second.title), "Paid Class Prices");
    assert.equal(second.fields.length, 3);
    assert.equal(second.fields[0].placeholder, "e.g. 4.99 USD");
    clean();
});

await run();
