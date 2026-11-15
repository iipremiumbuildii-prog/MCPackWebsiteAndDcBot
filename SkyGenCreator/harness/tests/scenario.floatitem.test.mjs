// The Floating Text item (sg:floating_text): the vanilla name tag with the enchantment glint that
// opens the existing Floating Text screen - admins only. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.floatitem.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const flush = async (n = 3) => {
    for (let i = 0; i < n; i++) {
        __harness.runTicks(1);
        await new Promise((r) => setImmediate(r));
    }
};

test("the item is the name tag picture with the enchantment glint, one per stack", () => {
    const item = JSON.parse(readFileSync(`${ROOT}BP/items/floating_text.json`, "utf8"))["minecraft:item"];
    assert.equal(item.description.identifier, "sg:floating_text");
    assert.equal(item.components["minecraft:glint"], true);
    assert.equal(item.components["minecraft:max_stack_size"], 1);
    const key = item.components["minecraft:icon"].textures.default;
    const atlas = JSON.parse(readFileSync(`${ROOT}RP/textures/item_texture.json`, "utf8")).texture_data;
    assert.equal(atlas[key].textures, "textures/items/name_tag");
});

test("an admin using it (in the air or on a block) gets the Floating Text screen", async () => {
    const admin = __harness.addPlayer({ name: "FloatAdmin", op: true });
    await flush();
    ui.clear();
    let seen = ui.discover(admin);
    __harness.fireAfter("itemUse", { source: admin, itemStack: new ItemStack("sg:floating_text", 1) });
    await flush();
    assert.equal((await seen).title, "Floating Text & Boards");
    ui.clear();

    __harness.runTicks(20); // past the double-fire guard
    seen = ui.discover(admin);
    const stack = new ItemStack("sg:floating_text", 1);
    __harness.fireAfter("playerInteractWithBlock", { player: admin, block: __harness.dimension().getBlock({ x: 0, y: 64, z: 0 }), beforeItemStack: stack, itemStack: stack });
    await flush();
    assert.equal((await seen).title, "Floating Text & Boards");
    ui.clear();
});

test("a non-admin is refused and gets no screen", async () => {
    const p = __harness.addPlayer({ name: "FloatPlain", op: false });
    await flush();
    ui.clear();
    let opened = null;
    ui.discover(p).then((f) => (opened = f));
    __harness.fireAfter("itemUse", { source: p, itemStack: new ItemStack("sg:floating_text", 1) });
    await flush(5);
    assert.equal(opened, null);
    assert.ok(p.messages.some((m) => /Only admins can use the Floating Text item/.test(m)), p.messages.join(" | "));
    ui.clear();
});

test("admins can pick it up from the tools list", () => {
    assert.match(readFileSync(`${ROOT}BP/scripts/menus_admin.js`, "utf8"), /id: "sg:floating_text", name: "Floating Text"/);
});

await run();
