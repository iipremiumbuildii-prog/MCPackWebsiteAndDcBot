// Classes, the CLASS FORGE (classes/forge.js, forge_data.js) and the Upgrade Dust items (BP/items/
// class_dust_*.json, tools/gen_class_dust.mjs): the cost table and its "many boss fights" rule, every
// forgeable piece's enchantment checked against its item JSON's enchantable slot, forging weapons
// (Sharpness), bows (Power) and worn armour (Protection, stops at IV), dust spent exactly (across
// stacks), the refusals (too little dust, fully forged, classless, a piece that cannot take the
// enchantment), non-class and other-class items ignored, the lore ("Forged +N", class lock last) and
// the menu + confirm flow. Runs the real data.js, state.js, items.js, gear.js; QUESTS' files are
// stubbed. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_forge.test.mjs
// NOT covered: real enchantment compatibility (the mock's canAddEnchantment always says yes - the
// JSON slot test stands in for it), the dust icons' look (tools/gen_class_dust.mjs --preview).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { register } from "node:module";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import { decodePNG } from "../../tools/img.mjs";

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

// Mock gaps (harness/mock/server.js belongs to the harness, so they are bridged here, for this file):
//  - ItemStack.clone() drops enchantments and Container.setItem stores a clone, so an enchanted stack
//    put back into a slot lost them. The real clone keeps them.
//  - Every sg: item is 1-stack in the mock; the dust stacks to 64 (its JSON's max_stack_size).
//  - A piece that cannot take an enchantment: `noEnchant` ids have no enchantable component, `refuse`
//    ids answer canAddEnchantment with false (the mock always says true).
const clone0 = ItemStack.prototype.clone;
ItemStack.prototype.clone = function () {
    const c = clone0.call(this);
    if (this._ench) c._ench = new Map([...this._ench].map(([k, v]) => [k, { ...v }]));
    return c;
};
const noEnchant = new Set();
const refuse = new Set();
const getComponent0 = ItemStack.prototype.getComponent;
ItemStack.prototype.getComponent = function (id) {
    if (id === "minecraft:enchantable" && noEnchant.has(this.typeId)) return undefined;
    const comp = getComponent0.call(this, id);
    if (comp && id === "minecraft:enchantable" && refuse.has(this.typeId)) return { ...comp, canAddEnchantment: () => false };
    return comp;
};

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const forge = await import(`${S}classes/forge.js`);
const fd = await import(`${S}classes/forge_data.js`);
const { CLASSES, classById } = await import(`${S}classes/data.js`);
const { makeWeapon } = await import(`${S}classes/items.js`);
const { buttonText, visibleLength } = await import(`${S}core/ui.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
for (const c of CLASSES) H.setMaxStack(fd.DUST_ID(c.id), 64);

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const { SHARPNESS, POWER, PROTECTION } = fd;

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
const equip = (p) => p.getComponent("minecraft:equippable");
const dust = (p, classId) => slots(p).reduce((n, s) => n + (s?.typeId === fd.DUST_ID(classId) ? s.amount : 0), 0);
const giveDust = (p, classId, n) => {
    while (n > 0) {
        const put = Math.min(64, n);
        assert.equal(inv(p).addItem(new ItemStack(fd.DUST_ID(classId), put)), undefined, "dust fits");
        n -= put;
    }
};
const level = (stack, ench) => stack?.getComponent("minecraft:enchantable")?.getEnchantment(ench)?.level ?? 0;
const said = (p, part) => p.messages.some((m) => m.includes(part));
const lastSaid = (p) => p.messages.at(-1) ?? "";
const stackOf = (classId, id) => {
    const c = classById(classId);
    if (id === c.weapon.id) return makeWeapon(c);
    const s = new ItemStack(id, 1);
    s.setLore([`${c.color}${c.name} only`]);
    return s;
};
const entryAt = (p, at) => forge.forgeList(p).find((e) => e.at === at);

// -------------------------------------------------------------------------------------------------
test("data: DUST_ID, the cost table and the enchantments' caps", () => {
    assert.equal(fd.DUST_ID("ironroot"), "sg:dust_ironroot");
    assert.equal(forge.DUST_ID("starwright"), "sg:dust_starwright", "forge.js exports DUST_ID too");
    assert.deepEqual(fd.FORGE_COSTS, [4, 8, 16, 32, 64]);
    assert.equal(fd.forgeCostRange(0, 5), 124, "a weapon from nothing to +5");
    assert.equal(fd.forgeCostRange(0, 4), 60, "an armour piece from nothing to +4");
    assert.equal(fd.forgeCostRange(2, 4), 48);
    assert.deepEqual([fd.forgeMax(SHARPNESS), fd.forgeMax(POWER), fd.forgeMax(PROTECTION)], [5, 5, 4]);
    assert.equal(fd.forgeMax(PROTECTION, 3), 3, "the game's maxLevel wins when lower");
    assert.equal(fd.forgeMax("minecraft:mending"), 0, "an enchantment the forge does not raise");
});

test("design: a max-level piece takes many boss fights, never one (at the assumed payout)", () => {
    const kill = fd.ASSUMED_KILL_DUST;
    assert.ok(fd.FORGE_COSTS[0] <= kill, "the first kill buys at least +1");
    assert.ok(fd.FORGE_COSTS.at(-1) >= 5 * kill, "the +5 step alone is 5+ solo kills");
    assert.ok(fd.forgeCostRange(0, 5) >= 10 * kill, "a weapon to +5 is 10+ solo kills");
    assert.ok(fd.forgeCostRange(0, 4) >= 5 * kill, "an armour piece to +4 is 5+ solo kills");
    for (let i = 1; i < fd.FORGE_COSTS.length; i++) assert.ok(fd.FORGE_COSTS[i] > fd.FORGE_COSTS[i - 1], "every level costs more");
});

test("every forgeable piece's enchantment fits its item JSON's enchantable slot", () => {
    const FITS = {
        sword: [SHARPNESS],
        axe: [SHARPNESS],
        bow: [POWER],
        armor_head: [PROTECTION],
        armor_torso: [PROTECTION],
        armor_legs: [PROTECTION],
        armor_feet: [PROTECTION],
    };
    const byId = new Map();
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const p = pathJoin(dir, name);
            if (statSync(p).isDirectory()) walk(p);
            else if (name.endsWith(".json")) {
                const item = JSON.parse(readFileSync(p, "utf8"))["minecraft:item"];
                if (item?.description?.identifier) byId.set(item.description.identifier, item);
            }
        }
    };
    walk(pathJoin(ROOT, "BP/items"));
    const bad = [];
    let n = 0;
    for (const c of CLASSES) {
        for (const p of fd.forgePieces(c).values()) {
            n++;
            const slot = byId.get(p.id)?.components?.["minecraft:enchantable"]?.slot;
            if (!byId.has(p.id)) bad.push(`${c.id}: ${p.id} has no item JSON`);
            else if (!slot) bad.push(`${c.id}: ${p.id} has no minecraft:enchantable`);
            else if (!(FITS[slot] ?? []).includes(p.enchant)) bad.push(`${c.id}: ${p.id} is "${slot}" but the forge raises ${p.enchant}`);
        }
    }
    assert.deepEqual(bad, []);
    assert.ok(n >= 15, `every class's pieces were checked (${n})`);
    assert.equal(fd.forgePieces(classById("gapwalker")).get("sg:sorc_bow").enchant, POWER, "the bow gets Power");
    assert.equal(fd.forgePieces(classById("galeborn")).get("sg:sorc_axe").enchant, SHARPNESS, "the axe gets Sharpness");
    assert.equal(fd.forgePieces(classById("ironroot")).get("sg:crusader_chestplate").kind, "armor");
    assert.equal(fd.forgePieces(classById("ironroot")).size, 9, "Ironroot: the weapon (in its gear once) + 8 more");
});

test("the dust items: 7 files, id, class-coloured name, stack 64, items tab, a 16x16 icon in the atlas", () => {
    const atlas = JSON.parse(readFileSync(pathJoin(ROOT, "RP/textures/item_texture.json"), "utf8")).texture_data;
    const files = readdirSync(pathJoin(ROOT, "BP/items")).filter((f) => /^class_dust_/.test(f));
    assert.deepEqual(files.sort(), CLASSES.map((c) => `class_dust_${c.id}.json`).sort());
    for (const c of CLASSES) {
        const json = JSON.parse(readFileSync(pathJoin(ROOT, `BP/items/class_dust_${c.id}.json`), "utf8"));
        assert.equal(json.format_version, "1.21.60");
        const item = json["minecraft:item"];
        assert.equal(item.description.identifier, fd.DUST_ID(c.id));
        assert.equal(item.description.menu_category.category, "items");
        assert.equal(item.components["minecraft:display_name"].value, `${c.color}${c.name} Dust`);
        assert.equal(item.components["minecraft:max_stack_size"], 64);
        const key = item.components["minecraft:icon"].textures.default;
        assert.equal(key, `sg_dust_${c.id}`);
        const path = atlas[key]?.textures;
        assert.ok(path, `atlas key ${key}`);
        const file = pathJoin(ROOT, "RP", `${path}.png`);
        assert.ok(existsSync(file), file);
        const img = decodePNG(readFileSync(file));
        assert.deepEqual([img.w, img.h], [16, 16]);
        let opaque = 0;
        for (let i = 3; i < img.px.length; i += 4) if (img.px[i] === 255) opaque++;
        assert.ok(opaque >= 30 && opaque <= 200, `${c.id}: a small pile, not an empty or full square (${opaque} px)`);
    }
    assert.ok(atlas.sg_crusader_helm && atlas.sg_pulse_dust, "other atlas keys untouched");
});

test("forging the class weapon: Sharpness +1 then +2, dust spent exactly, lore and name kept", () => {
    const iron = join("Smith", "ironroot");
    const hammer = stackOf("ironroot", "sg:crusader_warhammer");
    hammer.nameTag = "Bonk";
    inv(iron).setItem(3, hammer);
    giveDust(iron, "ironroot", 30);
    const e = entryAt(iron, "inv:3");
    assert.ok(e, "listed");
    assert.deepEqual([e.typeId, e.enchant, e.level, e.next, e.cost, e.max], ["sg:crusader_warhammer", SHARPNESS, 0, 1, 4, 5]);
    const r1 = forge.forgePiece(iron, "inv:3");
    assert.equal(r1.ok, true, r1.error);
    assert.equal(dust(iron, "ironroot"), 26, "4 dust for +1");
    let s = inv(iron).getItem(3);
    assert.equal(s.typeId, "sg:crusader_warhammer", "the same item");
    assert.equal(s.nameTag, "Bonk", "a renamed piece keeps its name");
    assert.equal(level(s, SHARPNESS), 1);
    assert.ok(s.getLore().some((l) => l.includes("Forged +1")), "Forged +1 in the lore");
    assert.ok(s.getLore().at(-1).includes("Ironroot only"), "the class lock stays the last line");
    assert.deepEqual(s.getLore().slice(0, 2), makeWeapon(classById("ironroot")).getLore().slice(0, 2), "the weapon's own lore kept");
    const r2 = forge.forgePiece(iron, "inv:3");
    assert.equal(r2.ok, true, r2.error);
    assert.equal(dust(iron, "ironroot"), 18, "8 more for +2");
    s = inv(iron).getItem(3);
    assert.equal(level(s, SHARPNESS), 2);
    assert.equal(s.getLore().filter((l) => l.includes("Forged +")).length, 1, "one Forged line");
    assert.ok(s.getLore().some((l) => l.includes("Forged +2")));
    assert.equal(entryAt(iron, "inv:3").cost, 16, "+3 costs 16");
    clean();
});

test("worn armour gets Protection and stops at IV (60 dust in all); fully forged spends nothing", () => {
    const iron = join("Plate", "ironroot");
    equip(iron).setEquipment(EquipmentSlot.Head, stackOf("ironroot", "sg:crusader_helm"));
    giveDust(iron, "ironroot", 60);
    const e = entryAt(iron, "equip:Head");
    assert.ok(e?.worn, "listed as worn");
    assert.deepEqual([e.enchant, e.max], [PROTECTION, 4]);
    for (let i = 1; i <= 4; i++) assert.equal(forge.forgePiece(iron, "equip:Head").ok, true, `+${i}`);
    assert.equal(dust(iron, "ironroot"), 0, "4 + 8 + 16 + 32 = 60, all of it");
    const helm = equip(iron).getEquipment(EquipmentSlot.Head);
    assert.equal(helm.typeId, "sg:crusader_helm", "still worn, the same item");
    assert.equal(level(helm, PROTECTION), 4);
    assert.ok(helm.getLore().some((l) => l.includes("Forged +4") && l.includes("Protection IV")));
    giveDust(iron, "ironroot", 64);
    const r = forge.forgePiece(iron, "equip:Head");
    assert.equal(r.ok, false);
    assert.match(r.error, /fully forged/);
    assert.equal(dust(iron, "ironroot"), 64, "nothing spent");
    assert.equal(entryAt(iron, "equip:Head").full, true);
    // the off hand counts too
    equip(iron).setEquipment(EquipmentSlot.Offhand, stackOf("ironroot", "sg:crusader_sword"));
    assert.match(entryAt(iron, "equip:Offhand").button, /\(offhand\)$/);
    assert.equal(forge.forgePiece(iron, "equip:Offhand").ok, true);
    assert.equal(level(equip(iron).getEquipment(EquipmentSlot.Offhand), SHARPNESS), 1);
    assert.equal(dust(iron, "ironroot"), 60);
    clean();
});

test("every class's buttons fit 24 characters a line, worn or not, at every level", () => {
    for (const c of CLASSES) {
        const p = join(`Fit_${c.id}`, c.id);
        const ids = [...fd.forgePieces(c).keys()];
        ids.forEach((id, i) => inv(p).setItem(i, stackOf(c.id, id)));
        equip(p).setEquipment(EquipmentSlot.Offhand, stackOf(c.id, ids[0]));
        for (const e of forge.forgeList(p)) {
            for (const line of e.button.split("\n")) assert.ok(visibleLength(line) <= 24, `${c.id} ${e.typeId}: "${line}"`);
            const lvl4 = e.button.replace(/\+0\n/, "+4\n").replace(/to \+1: 4/, "to +5: 64");
            for (const line of lvl4.split("\n")) assert.ok(visibleLength(line) <= 24, `${c.id} ${e.typeId} at +4: "${line}"`);
        }
    }
    clean();
});

test("the bow gets Power; paid classes pay exactly what free ones pay", () => {
    const gap = join("Archer", "gapwalker");
    inv(gap).setItem(2, stackOf("gapwalker", "sg:sorc_bow"));
    giveDust(gap, "gapwalker", 4);
    assert.equal(forge.forgePiece(gap, "inv:2").ok, true);
    assert.equal(level(inv(gap).getItem(2), POWER), 1);
    assert.equal(level(inv(gap).getItem(2), SHARPNESS), 0);
    assert.equal(dust(gap, "gapwalker"), 0);
    const star = join("Lamp", "starwright");
    inv(star).setItem(2, stackOf("starwright", "sg:sorc_staff"));
    const iron = join("Hammer", "ironroot");
    inv(iron).setItem(2, stackOf("ironroot", "sg:crusader_warhammer"));
    const e1 = entryAt(star, "inv:2");
    const e2 = entryAt(iron, "inv:2");
    assert.deepEqual([e1.cost, e1.max], [e2.cost, e2.max], "the same numbers, paid or free");
    clean();
});

test("refusals: too little dust, another class's dust, classless - nothing spent, nothing changed", async () => {
    const iron = join("Poor", "ironroot");
    inv(iron).setItem(1, stackOf("ironroot", "sg:crusader_sword"));
    giveDust(iron, "ironroot", 3);
    giveDust(iron, "hushblade", 100);
    const r = forge.forgePiece(iron, "inv:1");
    assert.equal(r.ok, false);
    assert.match(r.error, /4 Ironroot Dust/);
    assert.match(r.error, /you have 3/);
    assert.equal(dust(iron, "ironroot"), 3);
    assert.equal(dust(iron, "hushblade"), 100, "other classes' dust is never spent");
    assert.equal(level(inv(iron).getItem(1), SHARPNESS), 0);
    // the menu says so too, without a confirm
    ui.pick(iron, buttonText(entryAt(iron, "inv:1").button));
    ui.respond(iron, { canceled: true }); // the forge again
    await forge.openForge(iron, undefined);
    await settle();
    assert.match(lastSaid(iron), /you have 3/);
    // classless
    const none = join("Drifter");
    inv(none).setItem(1, new ItemStack("sg:crusader_sword", 1));
    giveDust(none, "ironroot", 64);
    assert.deepEqual(forge.forgeList(none), []);
    assert.equal(forge.forgePiece(none, "inv:1").ok, false);
    await forge.openForge(none, undefined);
    await settle();
    assert.ok(said(none, "class"), "told to join a class");
    assert.equal(dust(none, "ironroot"), 64);
    clean();
});

test("non-class and other classes' items are ignored", () => {
    const iron = join("Picky", "ironroot");
    inv(iron).setItem(0, new ItemStack("minecraft:diamond_sword", 1));
    inv(iron).setItem(1, stackOf("hushblade", "sg:sorc_blade"));
    inv(iron).setItem(2, stackOf("cinderscribe", "sg:km_staff"));
    equip(iron).setEquipment(EquipmentSlot.Chest, new ItemStack("minecraft:iron_chestplate", 1));
    inv(iron).setItem(3, stackOf("ironroot", "sg:crusader_spear"));
    giveDust(iron, "ironroot", 64);
    assert.deepEqual(forge.forgeList(iron).map((e) => e.typeId), ["sg:crusader_spear"], "only Ironroot gear");
    for (const at of ["inv:0", "inv:1", "inv:2", "equip:Chest", "inv:30"]) {
        const r = forge.forgePiece(iron, at);
        assert.equal(r.ok, false, at);
    }
    assert.equal(dust(iron, "ironroot"), 64);
    assert.equal(level(inv(iron).getItem(0), SHARPNESS), 0);
    assert.equal(level(inv(iron).getItem(1), SHARPNESS), 0);
    clean();
});

test("a piece that cannot take the enchantment is skipped with a clear message", async () => {
    noEnchant.add("sg:crusader_battleaxe");
    refuse.add("sg:crusader_mace");
    try {
        const iron = join("Skip", "ironroot");
        inv(iron).setItem(4, stackOf("ironroot", "sg:crusader_battleaxe"));
        inv(iron).setItem(5, stackOf("ironroot", "sg:crusader_mace"));
        giveDust(iron, "ironroot", 64);
        const [axe, mace] = [entryAt(iron, "inv:4"), entryAt(iron, "inv:5")];
        assert.match(axe.blocked, /enchant/);
        assert.match(mace.blocked, /Sharpness/);
        const r1 = forge.forgePiece(iron, "inv:4");
        const r2 = forge.forgePiece(iron, "inv:5");
        assert.equal(r1.ok || r2.ok, false);
        assert.match(r1.error, /Crusader Battleaxe.*skip/);
        assert.match(r2.error, /Crusader Mace.*skip/);
        assert.equal(dust(iron, "ironroot"), 64, "nothing spent");
        assert.equal(level(inv(iron).getItem(5), SHARPNESS), 0);
        // in the forge: listed in the text as skipped, no button to spend on
        const seen = ui.discover(iron);
        forge.openForge(iron, undefined);
        const form = await seen;
        await settle();
        assert.match(form.body, /Crusader Battleaxe/);
        assert.match(form.body, /skipped/);
        assert.equal(form.buttons.some((b) => /Battleaxe|Mace/.test(b.text ?? "")), false);
    } finally {
        noEnchant.clear();
        refuse.clear();
    }
    clean();
});

test("dust is spent exactly across several stacks; no empty stacks left behind", () => {
    const iron = join("Stacks", "ironroot");
    inv(iron).setItem(0, stackOf("ironroot", "sg:crusader_warhammer"));
    for (const i of [10, 20, 30]) inv(iron).setItem(i, new ItemStack(fd.DUST_ID("ironroot"), 3));
    assert.equal(forge.forgePiece(iron, "inv:0").ok, true);
    assert.equal(dust(iron, "ironroot"), 5);
    assert.equal(slots(iron).some((s) => s && s.amount <= 0), false);
    assert.equal(forge.forgePiece(iron, "inv:0").ok, false, "+2 needs 8, 5 left");
    assert.equal(dust(iron, "ironroot"), 5);
    clean();
});

test("a piece already enchanted elsewhere (an anvil) forges on from its level", () => {
    const iron = join("Anvil", "ironroot");
    const sword = stackOf("ironroot", "sg:crusader_sword");
    sword.getComponent("minecraft:enchantable").addEnchantment({ type: { id: SHARPNESS, maxLevel: 5 }, level: 3 });
    inv(iron).setItem(6, sword);
    giveDust(iron, "ironroot", 40);
    const e = entryAt(iron, "inv:6");
    assert.deepEqual([e.level, e.next, e.cost], [3, 4, 32]);
    assert.equal(forge.forgePiece(iron, "inv:6").ok, true);
    assert.equal(level(inv(iron).getItem(6), SHARPNESS), 4);
    assert.ok(inv(iron).getItem(6).getLore().some((l) => l.includes("Forged +4")));
    assert.equal(dust(iron, "ironroot"), 8);
    assert.equal(forge.forgePiece(iron, "inv:6", 3).ok, false, "a stale level (the form was old) is refused");
    clean();
});

test("the menu: pick a piece, confirm, it is forged; a cancelled confirm spends nothing", async () => {
    const iron = join("Menu", "ironroot");
    inv(iron).setItem(0, stackOf("ironroot", "sg:crusader_warhammer"));
    giveDust(iron, "ironroot", 20);
    const btn = entryAt(iron, "inv:0").button;
    assert.equal(btn, "Brannoch's Warhammer +0\n§7to +1: 4 dust");
    ui.pick(iron, buttonText(btn));
    ui.respond(iron, { selection: 0 }); // confirm: Cancel
    ui.respond(iron, { canceled: true }); // the forge again
    await forge.openForge(iron, undefined);
    await settle();
    assert.equal(dust(iron, "ironroot"), 20, "cancelled: nothing spent");
    assert.equal(level(inv(iron).getItem(0), SHARPNESS), 0);
    const seen = ui.discover(iron);
    forge.openForge(iron, undefined);
    const form = await seen;
    assert.match(form.body, /Ironroot Dust: §f20/);
    ui.pick(iron, buttonText(btn));
    ui.respond(iron, { selection: 1 }); // confirm: Forge
    ui.respond(iron, { canceled: true });
    await forge.openForge(iron, undefined);
    await settle();
    assert.equal(level(inv(iron).getItem(0), SHARPNESS), 1);
    assert.equal(dust(iron, "ironroot"), 16);
    assert.ok(said(iron, "forged to +1"));
    // Back returns to the caller
    let back = 0;
    ui.respond(iron, { selection: forge.forgeList(iron).length }); // the Back button
    await forge.openForge(iron, () => back++);
    await settle();
    assert.equal(back, 1);
    clean();
});

test("forgeText: one line, the same for every class but the class's name", () => {
    const texts = CLASSES.map((c) => fd.forgeText(c));
    for (const [i, t] of texts.entries()) {
        assert.equal(t.includes("\n"), false);
        assert.ok(t.includes(`${CLASSES[i].name} Dust`));
        assert.ok(t.includes("4/8/16/32/64"));
    }
    const generic = texts.map((t, i) => t.split(CLASSES[i].name).join("X").replace(/§./g, ""));
    assert.equal(new Set(generic).size, 1);
    assert.equal(forge.forgeText, fd.forgeText, "forge.js exports forgeText");
    const stack = forge.dustStack("hollowborn", 5);
    assert.deepEqual([stack.typeId, stack.amount], ["sg:dust_hollowborn", 5]);
    assert.deepEqual(stack.getLore(), ["§7Class Forge upgrades", "§dHollowborn only"]);
});

await run();
