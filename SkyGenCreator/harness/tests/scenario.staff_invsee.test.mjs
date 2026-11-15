// The admin inventory viewer (staff/inv.js) drawn as a chest: the casino's grid9 layout, 27 tiles a
// form (3 rows of 9) on two pages - page 1 the hotbar over inventory row 1, page 2 rows 2 and 3 -
// with the same bottom row on both: armour, offhand, the other page, Clear all, Wipe ender chest
// (admins), Back / Close. Item tiles show the item's icon and the stack size when over one; a tap
// opens the per-stack take / copy / clear screen (scenario.staff covers those actions in depth).
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff_invsee.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, ItemTypes, system, __harness as H } from "../mock/server.js";
import { ActionFormData, __uiHarness as ui } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
await import("../../BP/scripts/staff/index.js");
const { openStaffMenu } = await import("../../BP/scripts/staff/menu.js");
const inv = await import("../../BP/scripts/staff/inv.js");
const { LAYOUTS } = await import("../../BP/scripts/casino/look.js");
const { CUSTOM_ICONS, EMPTY_SLOT_ICON, GEN_EGG_ICON, GRID_TILES, INV_TILES, ITEM_ICONS, openInventory, tileIcon } = inv;

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("staff").init();

const game = new Set(readFileSync(new URL("../data/vanilla_textures.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean));

// --- forms: remember the last one per player, and every chest grid shown in this file ----------
const lastForm = new Map();
const grids = [];
const baseShow = ActionFormData.prototype.show;
ActionFormData.prototype.show = function (p) {
    lastForm.set(p.id, this);
    if (String(this._title).startsWith(LAYOUTS.grid9)) grids.push({ title: this._title, count: this._buttons.length });
    return baseShow.call(this, p);
};
const textOf = (b) => (typeof b?.text === "string" ? b.text : "");
function pick(p, part) {
    ui.respond(p, {
        get text() {
            const form = lastForm.get(p.id);
            const hit = form?._buttons?.find((b) => textOf(b).includes(part));
            if (!hit) throw new Error(`no button containing "${part}" on ${JSON.stringify(form?._title)}: ${form?._buttons?.map(textOf).join(" | ")}`);
            return hit.text;
        },
    });
}
// Tap tile `i` of the grid on screen; `before` runs while it is still on screen.
function tap(p, i, before) {
    ui.respond(p, {
        get selection() {
            before?.();
            before = undefined; // the mock reads the answer twice
            return i;
        },
    });
}
const close = (p) => ui.respond(p, { canceled: true });
const yes = (p) => ui.respond(p, { selection: 1 });
const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const said = (p, part) => p.messages.some((m) => m.includes(part));
function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}
const grid = (p) => lastForm.get(p.id);
const tile = (p, i) => ({ text: textOf(grid(p)._buttons[i]), icon: grid(p)._buttons[i].icon });

// /replaceitem (the ender chest wipe) is recorded and accepted here; the mock runs nothing.
const replaced = [];
const overworld = H.dimension("minecraft:overworld");
const baseRun = overworld.runCommand;
overworld.runCommand = function (text) {
    if (!String(text).startsWith("replaceitem")) return baseRun.call(this, text);
    replaced.push(text);
    return { successCount: 1 };
};

// --- players --------------------------------------------------------------------------------------
function mk(name, { op = false, mod = false } = {}) {
    const p = H.addPlayer({ name, op, location: { x: 10, y: 70, z: 10 } });
    if (mod) p.addTag("sgmod");
    H.fireAfter("playerJoin", { playerId: p.id, playerName: p.name });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    return p;
}
const owner = mk("Owner", { op: true });
const mod = mk("ModA", { mod: true });
const plain = mk("Plain");
const victim = mk("Victim");
const vInv = victim.getComponent("minecraft:inventory").container;
const vEq = victim.getComponent("minecraft:equippable");

function fill() {
    vInv.clearAll();
    vInv.setItem(0, new ItemStack("minecraft:diamond", 5));
    vInv.setItem(8, new ItemStack("minecraft:diamond_sword", 1));
    vInv.setItem(9, new ItemStack("minecraft:cobblestone", 64));
    vInv.setItem(20, new ItemStack("minecraft:iron_ingot", 32));
    vInv.setItem(35, new ItemStack("sg:genblock_cobblestone", 2));
    for (const s of [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand]) vEq.setEquipment(s, undefined);
    vEq.setEquipment(EquipmentSlot.Head, new ItemStack("minecraft:netherite_helmet", 1));
    vEq.setEquipment(EquipmentSlot.Offhand, new ItemStack("minecraft:totem_of_undying", 1));
}

// The form grid is "/invsee <player> list" now; plain /invsee opens the chest (scenario.staff_invsee_chest).
async function invsee(p, name) {
    const res = H.runCommand(p, `invsee ${name} list`);
    H.runTicks(1);
    await settle();
    return res;
}

// -------------------------------------------------------------------------------------------------

test("tile icons: tiered gear, gen loot, gen eggs, the starter items, else the category - all real", () => {
    const icon = (id) => tileIcon(new ItemStack(id, 1));
    assert.equal(icon("minecraft:diamond_pickaxe"), "textures/items/diamond_pickaxe");
    assert.equal(icon("minecraft:golden_sword"), "textures/items/gold_sword");
    assert.equal(icon("minecraft:netherite_boots"), "textures/items/netherite_boots");
    assert.equal(icon("minecraft:chainmail_chestplate"), "textures/items/chainmail_chestplate");
    assert.equal(icon("minecraft:wooden_pickaxe"), "textures/items/wood_pickaxe", "kit_rules.js");
    assert.equal(icon("minecraft:iron_helmet"), "textures/items/iron_helmet", "kit_rules.js");
    assert.equal(icon("minecraft:lapis_lazuli"), "textures/items/dye_powder_blue");
    assert.equal(icon("sg:genblock_cobblestone"), GEN_EGG_ICON, "a gen block egg");
    assert.equal(icon("sg:gen_coal"), "textures/items/gen_coal", "a legacy egg has its own icon");
    assert.equal(icon("sg:menu"), "textures/items/menu", "the menu item every player carries");
    assert.equal(icon("sg:crusader_sword"), "textures/items/crusader/crusader_sword");
    // every tiered tool and armour piece the game has, by id
    const ids = [];
    for (const m of ["wooden", "stone", "copper", "iron", "golden", "diamond", "netherite"]) for (const k of ["pickaxe", "axe", "shovel", "hoe", "sword"]) ids.push(`minecraft:${m}_${k}`);
    for (const m of ["leather", "chainmail", "copper", "iron", "golden", "diamond", "netherite"]) for (const k of ["helmet", "chestplate", "leggings", "boots"]) ids.push(`minecraft:${m}_${k}`);
    for (const id of [...ids, ...Object.keys(ITEM_ICONS), "minecraft:compass", "minecraft:oak_stairs", "minecraft:string", "minecraft:cobblestone"]) {
        assert.ok(ItemTypes.get(id), `${id} is not an item of this game version (vanilla-data)`);
        const path = icon(id);
        assert.ok(game.has(path), `${id} -> ${path} is not a game texture`);
        if (ids.includes(id)) assert.ok(path.endsWith(id.split("_").pop()), `${id} -> ${path}`);
    }
    for (const p of [EMPTY_SLOT_ICON, "textures/ui/empty_armor_slot_helmet", "textures/ui/empty_armor_slot_shield", GEN_EGG_ICON]) assert.ok(game.has(p), p);
});

test("the pack's own items: each CUSTOM_ICONS entry is a BP item with exactly its in-game icon", () => {
    const root = new URL("../../", import.meta.url);
    const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8").trimStart()); // trimStart drops a BOM too
    const atlas = read("RP/textures/item_texture.json").texture_data;
    const icons = new Map(); // item id -> its icon's texture path
    const walk = (dir) => {
        for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
            if (e.isDirectory()) walk(`${dir}${e.name}/`);
            else if (e.name.endsWith(".json")) {
                const item = read(`${dir}${e.name}`)["minecraft:item"];
                const short = item?.components?.["minecraft:icon"]?.textures?.default ?? item?.components?.["minecraft:icon"];
                const tex = atlas[short]?.textures;
                icons.set(item?.description?.identifier, Array.isArray(tex) ? tex[0] : tex);
            }
        }
    };
    walk("BP/items/");
    const ours = (p) => [".png", ".tga"].some((ext) => existsSync(new URL(`RP/${p}${ext}`, root)));
    for (const [id, path] of Object.entries(CUSTOM_ICONS)) {
        assert.ok(icons.has(id), `${id} is not an item in BP/items`);
        assert.equal(path, icons.get(id), `${id}: the inventory shows ${icons.get(id)}`);
        assert.ok(game.has(path) || ours(path), `${id} -> ${path} exists nowhere`);
    }
    for (const id of ["sg:menu", "sg:sell_wand", "sg:crusader_sword", "sg:dust_galeborn"]) assert.ok(CUSTOM_ICONS[id], id);
});

test("/invsee <player>: a 27-tile chest grid - hotbar, inventory row 1, then armour, offhand and the controls", async () => {
    ui.clear();
    fill();
    close(owner);
    const res = await invsee(owner, "Victim");
    assert.equal(res.status, 0, JSON.stringify(res));
    clean();
    const form = grid(owner);
    assert.ok(form._title.startsWith(LAYOUTS.grid9), "drawn with the chest-grid layout");
    assert.match(form._title, /Victim's Inventory 1\/2/);
    assert.equal(form._buttons.length, GRID_TILES);
    assert.equal(GRID_TILES, 27);
    assert.match(form._body, /7 stack\(s\) in all/); // 5 inventory slots + helmet + offhand
    assert.match(form._body, /ender chest wipe, close\./);
    assert.deepEqual(tile(owner, 0), { text: "5", icon: "textures/items/diamond" }, "hotbar 1: icon + count");
    assert.deepEqual(tile(owner, 8), { text: "", icon: "textures/items/diamond_sword" }, "a lone item has no number");
    assert.deepEqual(tile(owner, 9), { text: "64", icon: "textures/blocks/cobblestone" }, "inventory row 1 starts at tile 9");
    assert.deepEqual(tile(owner, 1), { text: "", icon: EMPTY_SLOT_ICON }, "an empty slot looks like one");
    assert.deepEqual(tile(owner, 18), { text: "", icon: "textures/items/netherite_helmet" });
    assert.deepEqual(tile(owner, 19), { text: "", icon: "textures/ui/empty_armor_slot_chestplate" });
    assert.deepEqual(tile(owner, 22), { text: "", icon: "textures/items/totem" }, "the offhand");
    assert.equal(tile(owner, 23).text, INV_TILES.page(2));
    assert.equal(tile(owner, 24).text, INV_TILES.clear);
    assert.equal(tile(owner, 25).text, INV_TILES.wipe, "admins get the ender chest wipe");
    assert.equal(tile(owner, 26).text, INV_TILES.close, "from /invsee there is nothing to go back to");
    for (let i = 0; i < 27; i++) assert.ok(game.has(tile(owner, i).icon), `tile ${i}: ${tile(owner, i).icon}`);
});

test("page 2 holds inventory rows 2 and 3; the page arrows go back and forth; a tap keeps the page", async () => {
    ui.clear();
    fill();
    tap(owner, 23); // Page 2
    tap(owner, 23); // Page 1 again
    tap(owner, 23); // Page 2
    tap(owner, 2); // slot 20: the iron
    pick(owner, "Take this stack");
    close(owner); // the grid again - on page 2
    const titles = [];
    const seen = ActionFormData.prototype.show;
    ActionFormData.prototype.show = function (p) {
        if (p === owner) titles.push(this._title);
        return seen.call(this, p);
    };
    try {
        await invsee(owner, "Victim");
    } finally {
        ActionFormData.prototype.show = seen;
    }
    clean();
    const pages = titles.filter((t) => t.startsWith(LAYOUTS.grid9)).map((t) => /(\d)\/2/.exec(t)[1]);
    assert.deepEqual(pages, ["1", "2", "1", "2", "2"], "after the take the grid comes back on page 2");
    assert.equal(vInv.getItem(20), undefined, "taken");
    assert.ok(owner.getComponent("minecraft:inventory").container.__slots.some((s) => s?.typeId === "minecraft:iron_ingot" && s.amount === 32));
    const form = grid(owner);
    assert.equal(form._buttons.length, 27);
    assert.equal(tile(owner, 2).icon, EMPTY_SLOT_ICON, "slot 20 is empty now");
    assert.deepEqual(tile(owner, 17), { text: "2", icon: GEN_EGG_ICON }, "slot 35 (a gen egg) = the last tile of row 3");
    assert.equal(tile(owner, 23).text, INV_TILES.page(1));
    assert.equal(tile(owner, 23).icon, "textures/ui/arrow_left");
    assert.equal(tile(owner, 18).icon, "textures/items/netherite_helmet", "the bottom row is the same on both pages");
});

test("the per-stack screen is unchanged: copy (admins), clear with confirm; Clear all and the ender wipe", async () => {
    ui.clear();
    fill();
    tap(owner, 8); // the sword
    pick(owner, "Copy to me");
    tap(owner, 18); // the helmet
    pick(owner, "Clear it");
    yes(owner);
    close(owner);
    await invsee(owner, "Victim");
    clean();
    assert.equal(vInv.getItem(8)?.typeId, "minecraft:diamond_sword", "they keep theirs");
    assert.equal(vEq.getEquipment(EquipmentSlot.Head), undefined, "helmet deleted");
    assert.equal(tile(owner, 18).icon, "textures/ui/empty_armor_slot_helmet");

    tap(owner, 25); // wipe ender chest
    yes(owner);
    tap(owner, 24); // clear all
    yes(owner);
    close(owner);
    replaced.length = 0;
    await invsee(owner, "Victim");
    clean();
    assert.equal(replaced.length, 27, "27 ender chest slots overwritten");
    assert.match(replaced[0], /^replaceitem entity "Victim" slot\.enderchest 0 air$/);
    assert.ok(vInv.__slots.every((s) => !s), "inventory empty");
    assert.equal(vEq.getEquipment(EquipmentSlot.Offhand), undefined, "offhand empty");
    assert.equal(grid(owner)._buttons.length, 27);
    assert.deepEqual(tile(owner, 24), { text: "", icon: undefined }, "nothing left to clear: a hidden cell");
    assert.ok(said(owner, "Victim's inventory, armour and offhand are empty."));
});

test("a stale grid: the slot changed before the tap - told so, and the grid is drawn again", async () => {
    ui.clear();
    fill();
    tap(owner, 0, () => vInv.setItem(0, new ItemStack("minecraft:diamond", 4)));
    close(owner);
    await invsee(owner, "Victim");
    clean();
    assert.ok(said(owner, "That slot changed since the grid was drawn"));
    assert.deepEqual(tile(owner, 0), { text: "4", icon: "textures/items/diamond" }, "the fresh grid");
});

test("the player leaves while the grid or an item screen is open: told once, nothing is touched", async () => {
    ui.clear();
    const gone = mk("Leaver");
    const gInv = gone.getComponent("minecraft:inventory").container;
    gInv.setItem(0, new ItemStack("minecraft:emerald", 3));
    const told = () => owner.messages.filter((m) => m.includes("Leaver is offline")).length;
    tap(owner, 0, () => H.removePlayer(gone)); // a tile tapped after they left
    await invsee(owner, "Leaver");
    clean("tile: ");
    assert.equal(told(), 1, "one message, not one from the item screen and another from the grid");

    H.rejoinPlayer(gone);
    tap(owner, 0);
    ui.respond(owner, {
        get text() {
            H.removePlayer(gone); // gone while the item screen is up
            return lastForm.get(owner.id)._buttons.find((b) => textOf(b).includes("Take this stack")).text;
        },
    });
    await invsee(owner, "Leaver");
    clean("take: ");
    assert.equal(told(), 2, "once more for the Take, still one message");
    assert.equal(gInv.getItem(0)?.amount, 3, "nothing taken");
    assert.ok(!owner.getComponent("minecraft:inventory").container.__slots.some((s) => s?.typeId === "minecraft:emerald"));
});

test("a moderator (Staff panel): no ender wipe tile, Back returns to the card, cannot take from staff", async () => {
    ui.clear();
    fill();
    pick(mod, "Online Players");
    pick(mod, "Victim");
    pick(mod, "Inventory");
    tap(mod, 26); // Back
    close(mod); // the player card
    await openStaffMenu(mod);
    clean();
    assert.ok(!grids.some((g) => g.count !== 27));
    const card = lastForm.get(mod.id);
    assert.ok(card._buttons.some((b) => textOf(b) === "Inventory"), "Back led to the player card");

    // the grid the moderator saw (opened again, closed)
    pick(mod, "Online Players");
    pick(mod, "Victim");
    pick(mod, "Inventory");
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.deepEqual(tile(mod, 25), { text: "", icon: undefined }, "the wipe is admins only: a hidden cell");
    assert.equal(tile(mod, 26).text, INV_TILES.back);
    assert.doesNotMatch(grid(mod)._body, /ender chest/, "the body does not offer a moderator the wipe either");

    // a staff member's things are look-only for a moderator
    owner.getComponent("minecraft:inventory").container.setItem(0, new ItemStack("minecraft:emerald", 3));
    tap(mod, 0);
    pick(mod, "Take this stack");
    close(mod); // the grid again
    await openInventory(mod, { id: owner.id, name: owner.name }, undefined);
    clean();
    assert.equal(owner.getComponent("minecraft:inventory").container.getItem(0)?.amount, 3, "nothing taken");
    assert.ok(said(mod, "Only an admin can do that to a staff member."));
});

test("non-admins are refused: /invsee for a player or a moderator; the viewer itself for non-staff", async () => {
    ui.clear();
    for (const p of [plain, mod]) assert.notEqual(H.runCommand(p, "invsee Victim").status, 0, `${p.name}: /invsee must be refused`);
    H.runTicks(1);
    await settle();
    assert.equal(await openInventory(plain, { id: victim.id, name: victim.name }, undefined), undefined);
    clean("no form for a plain player: ");
    assert.ok(said(plain, "not staff"));

    // demoted while the grid is open: the tap does nothing
    const m2 = mk("Mod2", { mod: true });
    tap(m2, 0, () => m2.removeTag("sgmod"));
    await openInventory(m2, { id: victim.id, name: victim.name }, undefined);
    clean("stale grid after demotion: ");
    assert.equal(vInv.getItem(0)?.typeId, "minecraft:diamond", "nothing touched");
});

test("every chest grid shown above had exactly 27 tiles", () => {
    assert.ok(grids.length >= 10, `${grids.length} grids`);
    assert.deepEqual(grids.filter((g) => g.count !== 27), []);
});

test("nothing above logged a [SkyGen] failure", () => {
    const bad = H.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception|threw)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();
