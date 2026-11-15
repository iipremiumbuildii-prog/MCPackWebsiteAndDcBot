// EVERY default gen, part 4 of 4: the Gen Shop (eco/genshop.js), walked through its REAL forms the way
// a player taps through them: the first screen's rarity sections, every button in every section (and
// any page a section opens), every gen page. Every gen page's "Buy 1" is then pressed: exactly its
// price (cents allowed) is taken and exactly one egg arrives whose eggTypeOf() is a gen id. From those
// purchases: every sold gen is listed exactly once, in the section of its own rarity; the shop sells
// exactly the non-legacy (USG) gens and no legacy one. Failures collected per check (allgens_lib Fails).
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.allgens.shop.test.mjs
// How forms are seen: ActionFormData.prototype.show is wrapped IN THIS FILE ONLY to log each declared
// form before the mock answers it (the mock's behaviour is untouched), so a tap path can be replayed.
// NOT covered: "Buy more..." (the slider) per gen - scenario.genshop covers it on a few gens.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { ActionFormData, __uiHarness as ui } from "../mock/server-ui.js";
import { Fails } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { roundMoney } = await import("../../BP/scripts/core/util.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { RARITIES, rarityOf } = await import("../../BP/scripts/gens/rarity.js");
const shop = await import("../../BP/scripts/eco/genshop.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

const log = [];
const realShow = ActionFormData.prototype.show;
ActionFormData.prototype.show = function (player) {
    log.push({ title: String(this._title ?? ""), buttons: this._buttons.map((b) => String(b.text ?? "")) });
    return realShow.call(this, player);
};

const RICH = 1_000_000_000_000; // enough for any egg, so every gen page shows its Buy button
const p = __harness.addPlayer({ name: "AllGensShopper", op: false });
const inv = p.getComponent("minecraft:inventory").container;
const plain = (s) => String(s).replace(/§./g, "");
const isExit = (text) => /Back|^Close$/.test(plain(text));
const isGenPage = (form) => form.buttons.some((b) => /^Buy 1/.test(plain(b))) || /Generator$/.test(plain(form.title).trim());

/** Taps `path` (button indices) from the first screen, cancels the form after it; -> every form shown. */
async function walk(path, extra = []) {
    ui.clear();
    log.length = 0;
    for (const i of path) ui.respond(p, { selection: i });
    for (const a of extra) ui.respond(p, a);
    ui.respond(p, { canceled: true });
    await shop.openGenShop(p);
    const unanswered = ui.takeUnansweredFailure();
    ui.clear();
    return { forms: [...log], unanswered };
}

const genPages = []; // { path, title, section }
const sections = []; // { index, text, rarity }

test("shop: the first screen has one section per rarity, and every button in every section opens a gen page or a page of gens", async () => {
    const f = new Fails("shop walk");
    setMoney(p, RICH);
    const first = (await walk([])).forms[0];
    assert.ok(first, "the Gen Shop showed no form");
    first.buttons.forEach((text, index) => {
        if (isExit(text)) return;
        const rarity = RARITIES.find((r) => plain(text).split("\n")[0].trim() === r.name);
        if (!rarity) f.add(plain(text).split("\n")[0], "first-screen button is not a rarity section");
        sections.push({ index, text, rarity });
    });
    // Pages chain (Next / Previous), so a list form is explored once however it was reached; a budget
    // on list forms stops a runaway (a page that opens a new page forever).
    const seen = new Set();
    let budget = 400;
    async function explore(path, section) {
        const { forms, unanswered } = await walk(path);
        const form = forms[path.length];
        if (unanswered) f.add(path.join(">"), "a tap opened more forms than expected", unanswered);
        if (!form) return f.add(path.join(">"), "the tap opened nothing");
        const key = `${form.title}|${form.buttons.join("|")}`;
        if (seen.has(key)) return;
        seen.add(key);
        if (--budget < 0) return f.add(plain(form.title), "more list pages than any shop should have (runaway paging?)");
        for (let j = 0; j < form.buttons.length; j++) {
            if (isExit(form.buttons[j])) continue;
            const next = [...path, j];
            const sub = (await walk(next)).forms[next.length];
            if (!sub) f.add(`${plain(form.title)} #${j}`, "button opens nothing", plain(form.buttons[j]));
            else if (isGenPage(sub)) genPages.push({ path: next, title: plain(sub.title), section, buttons: sub.buttons, label: form.buttons[j] });
            else await explore(next, section);
        }
    }
    for (const s of sections) await explore([s.index], s);
    console.log(`# shop walk: ${sections.length} sections, ${genPages.length} gen pages`);
    // core/ui.js cuts a button line over 32 characters with "..."; the gen page title keeps the full
    // name. Listed as a note for the Gen Shop's owner (eco/genshop.js is outside the form-text rules).
    const cut = genPages.filter((g) => plain(g.label).split("\n")[0].endsWith("...")).map((g) => g.title);
    if (cut.length) f.note(`${cut.length} gen button(s) show a cut name ("..."): ${cut.slice(0, 8).join(", ")}${cut.length > 8 ? ", ..." : ""}`);
    f.assert();
});

const bought = new Map(); // gen id -> [section rarity ids]

test("shop: every gen page's Buy 1 takes exactly its price (cents allowed) and gives one egg of that gen", async () => {
    const f = new Fails("shop buy");
    for (const page of genPages) {
        const buy = page.buttons.findIndex((b) => /^Buy 1/.test(plain(b)));
        if (buy < 0) {
            f.add(page.title, "gen page has no Buy 1 button (a rich player should see one)");
            continue;
        }
        inv.clearAll();
        setMoney(p, RICH);
        const { unanswered } = await walk([...page.path, buy]);
        if (unanswered) f.add(page.title, "buying opened an unexpected form", unanswered);
        const stacks = [];
        for (let i = 0; i < inv.size; i++) if (inv.getItem(i)) stacks.push(inv.getItem(i));
        const id = stacks.length === 1 ? registry.eggTypeOf(stacks[0]) : undefined;
        if (!id) {
            f.add(page.title, "did not give exactly one egg", stacks.map((s) => `${s.amount}x ${s.typeId}`).join(", ") || "nothing");
            continue;
        }
        if (stacks[0].amount !== 1) f.add(id, "gave more than one egg", stacks[0].amount);
        const t = registry.getGenType(id);
        const paid = roundMoney(RICH - getMoney(p));
        if (paid !== t.price) f.add(id, "charged the wrong amount", `$${paid}, price $${t.price}`);
        if (plain(page.title).trim() !== `${t.name} Generator`) f.add(id, "gen page title is not its name", plain(page.title));
        if (!bought.has(id)) bought.set(id, []);
        bought.get(id).push(page.section.rarity?.id);
    }
    inv.clearAll();
    f.assert();
});

test("shop: every enabled gen is listed exactly once, in its own rarity's section; the shop sells exactly the USG gens", () => {
    const f = new Fails("shop listing");
    const forSale = shop.genShopTypes().map((t) => t.id);
    for (const id of forSale) {
        const where = bought.get(id) ?? [];
        if (!where.length) f.add(id, "for sale but not listed in any section");
        else if (where.length > 1) f.add(id, "listed more than once", where.join(", "));
        else if (where[0] !== rarityOf(registry.getGenType(id))) f.add(id, "listed under another rarity", `${where[0]}, is ${rarityOf(registry.getGenType(id))}`);
    }
    for (const id of bought.keys()) if (!forSale.includes(id)) f.add(id, "listed but not for sale (disabled or unpriced)");
    for (const g of DEFAULT_GEN_TYPES) {
        const sold = bought.has(g.id);
        if (g.legacy === true && sold) f.add(g.id, "legacy gen is sold");
        if (g.legacy !== true && !sold) f.add(g.id, "USG gen is not in the shop");
    }
    console.log(`# shop listing: ${bought.size} gens bought through the forms, ${forSale.length} for sale, ${DEFAULT_GEN_TYPES.filter((g) => g.legacy !== true).length} non-legacy in the roster`);
    f.assert();
});

test("shop: nothing threw", () => {
    ActionFormData.prototype.show = realShow;
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();
