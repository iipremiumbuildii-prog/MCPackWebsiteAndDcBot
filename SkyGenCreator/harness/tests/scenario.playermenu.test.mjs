// The player /menu tree after the re-sort (core/playermenu.js): a short front page in the designed
// order, every feature a module offers still reachable from it, no label twice, and old custom-menu
// categories still landing somewhere. (The admin panel's tree is scenario.menutree.) Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.playermenu.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness, ActionFormData } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModules } = await import("../../BP/scripts/core/modules.js");
const pm = await import("../../BP/scripts/core/playermenu.js");
const { openPlayerMenu, playerMenuEntries } = await import("../../BP/scripts/menus.js");

// Record every action form shown (title + button texts), the way the audit's walker does.
const shown = [];
const realShow = ActionFormData.prototype.show;
ActionFormData.prototype.show = function (player) {
    shown.push({ title: this._title, buttons: this._buttons.filter((b) => typeof b.text === "string").map((b) => b.text) });
    return realShow.call(this, player);
};

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();

const join = (name, op) => {
    const p = __harness.addPlayer({ name, op, location: { x: 0, y: 65, z: 0 } });
    for (let i = 0; i < 4; i++) __uiHarness.respond(p, { canceled: true }); // join screens, if any
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(40);
    __uiHarness.clear();
    return p;
};
const admin = join("TreeAdmin", true);
const plain = join("TreePlayer", false);

const strip = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");
const first = (t) => strip(t).split("\n")[0].trim();
const isBack = (t) => /Back$/.test(strip(t));
const tick = () => new Promise((r) => setImmediate(r));

// Open the menu, tap `path` (button indexes), close whatever comes next; returns the forms shown.
async function replay(player, path) {
    __uiHarness.clear();
    __harness.clearExceptions();
    shown.length = 0;
    for (const i of path) __uiHarness.respond(player, { selection: i });
    for (let i = 0; i < 3; i++) __uiHarness.respond(player, { canceled: true });
    await openPlayerMenu(player);
    for (let i = 0; i < 4; i++) {
        await tick();
        __harness.runTicks(2);
    }
    assert.deepEqual(__harness.getExceptions(), [], `path ${path} threw`);
    __uiHarness.clear();
    return [...shown];
}

// What an entry opens on its own (to compare with a one-entry category's button).
async function openAlone(player, entry) {
    __uiHarness.clear();
    shown.length = 0;
    __uiHarness.respond(player, { canceled: true });
    await entry.open(player, () => undefined);
    __uiHarness.clear();
    return shown[0];
}

const groupButton = (g) => `§l${g.text}§r\n§8${g.about}`;

test("front page: Sell All, then the 7 categories in use order (<= 8 for a player)", async () => {
    const [root] = await replay(plain, []);
    const texts = root.buttons.map(strip);
    assert.ok(texts.length <= 8, `a player sees ${texts.length} buttons: ${texts.join(" | ")}`);
    assert.equal(first(root.buttons[0]), "Sell All");
    assert.deepEqual(root.buttons.slice(1).map(first), pm.PLAYER_GROUPS.map((g) => g.text), "categories in the designed order");
    assert.ok(!texts.some((t) => t.startsWith("Commands")), "Commands moved into Warps & Info");
    const [adminRoot] = await replay(admin, []);
    assert.ok(adminRoot.buttons.length <= 10, "admins add WorldEdit and Admin Panel only");
    assert.deepEqual(adminRoot.buttons.slice(-2).map(first), ["WorldEdit", "Admin Panel"]);
});

// Every category screen as `player` sees it: group id -> { form, entries }.
async function walkCategories(player) {
    const [root] = await replay(player, []);
    const out = new Map();
    for (const g of pm.PLAYER_GROUPS) {
        const idx = root.buttons.findIndex((t) => strip(t) === strip(groupButton(g)));
        assert.ok(idx > 0, `category ${g.text} is on the front page`);
        const forms = await replay(player, [idx]);
        out.set(g.id, { form: forms[1], entries: playerMenuEntries(player).filter((e) => e.group === g.id) });
    }
    return out;
}

test("every module entry is reachable from the new root (or merged into a button that stays)", async () => {
    const cats = await walkCategories(admin);
    const reachable = new Set();
    for (const [id, { form, entries }] of cats) {
        assert.ok(form, `category ${id} opened a screen`);
        if (entries.length === 1) {
            // one entry: the category button opens it directly - the same screen the entry opens
            const alone = await openAlone(admin, entries[0]);
            assert.equal(strip(form.title), strip(alone?.title), `${id} opens ${entries[0].key} straight away`);
            reachable.add(entries[0].key);
            continue;
        }
        assert.equal(strip(form.title), pm.PLAYER_GROUPS.find((g) => g.id === id).text);
        const labels = new Set(form.buttons.map(strip));
        for (const e of entries) {
            assert.ok(labels.has(strip(e.text)), `${e.key} is listed in ${id}: ${[...labels].join(" | ")}`);
            reachable.add(e.key);
        }
    }
    const all = [];
    for (const mod of getModules()) {
        const e = mod.playerMenu;
        if (e) for (const item of Array.isArray(e) ? e : [e]) all.push([mod.id, item]);
    }
    all.push(["menus", { text: "Commands" }]);
    for (const [modId, item] of all) {
        const key = pm.placeKey(modId, item);
        if (pm.PLACE[key] === null) continue; // checked below
        assert.ok(reachable.has(key), `${key} is not reachable from the player menu`);
    }
    // The merged duplicates: Sell All is on the front page, Achievements inside Quests.
    const [root] = await replay(admin, []);
    assert.equal(first(root.buttons[0]), "Sell All");
    const quests = cats.get("rewards").entries.find((e) => e.key === "quests:Quests");
    const inside = await openAlone(admin, quests);
    assert.ok(inside.buttons.some((t) => strip(t).startsWith("Achievements")), "Quests still holds Achievements");
});

test("no label twice: not inside a category and not across the whole menu", async () => {
    const cats = await walkCategories(admin);
    const [root] = await replay(admin, []);
    const seen = new Map();
    const add = (where, t) => {
        if (isBack(t)) return;
        const k = first(t);
        assert.ok(!seen.has(k), `"${k}" is in ${seen.get(k)} and in ${where}`);
        seen.set(k, where);
    };
    for (const t of root.buttons) add("the front page", t);
    for (const [id, { form, entries }] of cats) if (entries.length > 1) for (const t of form.buttons) add(id, t);
    const largest = Math.max(...[...cats.values()].map((c) => c.entries.length));
    assert.ok(largest <= 8, `largest category has ${largest} entries`);
});

test("every PLACE key still matches a live module entry (a renamed entry would fall out of place)", () => {
    const live = new Set([pm.placeKey("menus", { text: "Commands" })]);
    for (const mod of getModules()) {
        const e = mod.playerMenu;
        if (e) for (const item of Array.isArray(e) ? e : [e]) live.add(pm.placeKey(mod.id, item));
    }
    const stale = Object.keys(pm.PLACE).filter((k) => !live.has(k));
    assert.deepEqual(stale, []);
});

test("staff-only and nickname entries are hidden from players who cannot use them", () => {
    const mine = (p) => playerMenuEntries(p).map((e) => e.key);
    assert.ok(!mine(plain).includes("staff:Staff (staff only)"));
    assert.ok(!mine(plain).includes("server:Nickname"));
    assert.ok(mine(admin).includes("staff:Staff (staff only)"));
    assert.ok(mine(admin).includes("server:Nickname"));
});

test("old custom-menu categories and custom titles land in a category that exists", () => {
    const at = (group, text = "X") => pm.placeEntry("server", { text, group, custom: true }).group;
    assert.equal(at("base"), "plot");
    assert.equal(at("pvp"), "social");
    assert.equal(at("travel"), "server");
    assert.equal(at("economy"), "economy");
    assert.equal(at("nonsense"), "server");
    assert.equal(at(undefined), "server");
    assert.equal(at("social", "Prestige"), "social", "a custom menu titled like a built-in keeps its own group");
});

test("a new or renamed entry from classes/plots/hud/bosses lands in its own category", () => {
    const at = (modId, group) => pm.placeEntry(modId, { text: "Something New", group }).group;
    assert.equal(at("classes", "pvp"), "class", "classes still registers the old 'pvp' group");
    assert.equal(at("plots", "base"), "plot");
    assert.equal(at("hud", undefined), "server");
    assert.equal(at("bosses", undefined), "social");
    assert.equal(at("bosses", "class"), "class", "a current category the module names wins");
    assert.equal(pm.placeEntry("classes", { text: "X", group: "pvp", custom: true }).group, "social", "custom menus ignore the module map");
});

await run();
