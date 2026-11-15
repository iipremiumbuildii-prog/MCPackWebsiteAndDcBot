// Writes the Classes module's items from BP/scripts/classes/data.js, so the items always follow the data:
//   BP/items/class_<id>_weapon.json   one per class whose weapon.id is sg:class_*: weapon.id, weapon.name,
//                                      the vanilla look of weapon.base (no new art) and damage like it
//                                      (other ids are ported items with their own files: skipped)
//   BP/items/class_sigil.json          the Oath Sigil (casts class abilities)
//   BP/items/class_shrine_tool.json    the admin Shrine Tool
//   RP/textures/item_texture.json      the "sg_class_*" icon entries, pointing at vanilla textures
// Weapon files for classes no longer in data.js are deleted. Run from ROOT after data.js changes:
//   node tools/gen_class_weapons.mjs
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ITEMS = join(ROOT, "BP/items");
const ATLAS = join(ROOT, "RP/textures/item_texture.json");
const GAME = new Set(readFileSync(join(ROOT, "harness/data/vanilla_textures.txt"), "utf8").split(/\r?\n/).filter(Boolean));
const { CLASSES } = await import(pathToFileURL(join(ROOT, "BP/scripts/classes/data.js")).href);

// Bedrock attack damage of the vanilla item (hearts x 2, fist included). minecraft:damage is the
// damage ON TOP of the fist's 1, so the component gets this minus one.
const DAMAGE = {
    wooden_sword: 5, golden_sword: 5, stone_sword: 6, copper_sword: 6, iron_sword: 7, diamond_sword: 8, netherite_sword: 9,
    wooden_axe: 4, golden_axe: 4, stone_axe: 5, copper_axe: 5, iron_axe: 6, diamond_axe: 7, netherite_axe: 8,
    trident: 9, mace: 6, bow: 1, crossbow: 1,
};
const TEXTURE_NAME = { bow: "bow_standby", crossbow: "crossbow_standby" };

function textureOf(base) {
    const name = TEXTURE_NAME[base] ?? base.replace(/^wooden_/, "wood_").replace(/^golden_/, "gold_");
    return `textures/items/${name}`;
}

function slotOf(base) {
    if (base === "bow" || base === "crossbow") return base;
    if (base === "trident") return "spear";
    if (base.endsWith("_axe")) return "axe";
    return "sword";
}

function weaponComponents(base, icon, name) {
    const out = {
        "minecraft:icon": { textures: { default: icon } },
        "minecraft:display_name": { value: name },
        "minecraft:max_stack_size": 1,
        "minecraft:hand_equipped": true,
        "minecraft:glint": true,
        "minecraft:can_destroy_in_creative": false,
        "minecraft:damage": Math.max(0, (DAMAGE[base] ?? 5) - 1),
        "minecraft:enchantable": { slot: slotOf(base), value: 10 },
    };
    if (base.endsWith("_sword")) out["minecraft:tags"] = { tags: ["minecraft:is_sword"] };
    if (base === "bow" || base === "crossbow") {
        // Shoots vanilla arrows like the item it copies (the arrows it fires are ordinary ones).
        out["minecraft:shooter"] = {
            ammunition: [{ item: "minecraft:arrow", use_offhand: true, search_inventory: true, use_in_creative: true }],
            max_draw_duration: base === "bow" ? 1.0 : 1.25,
            scale_power_by_draw_duration: true,
            charge_on_draw: base === "crossbow",
        };
        out["minecraft:use_modifiers"] = { use_duration: 3600, movement_modifier: 0.35 };
        out["minecraft:use_animation"] = base;
    }
    return out;
}

function itemFile(identifier, category, components) {
    return { format_version: "1.21.40", "minecraft:item": { description: { identifier, menu_category: { category } }, components } };
}

function simpleItem(identifier, icon, name) {
    return itemFile(identifier, "items", {
        "minecraft:icon": { textures: { default: icon } },
        "minecraft:display_name": { value: name },
        "minecraft:max_stack_size": 1,
        "minecraft:hand_equipped": true,
        "minecraft:can_destroy_in_creative": false,
    });
}

const problems = [];
const files = new Map(); // file name -> json
const icons = new Map(); // atlas key -> texture path

files.set("class_sigil.json", simpleItem("sg:class_sigil", "sg_class_sigil", "§eOath Sigil"));
icons.set("sg_class_sigil", "textures/items/echo_shard");
files.set("class_shrine_tool.json", simpleItem("sg:class_shrine_tool", "sg_class_shrine_tool", "§dShrine Tool"));
icons.set("sg_class_shrine_tool", "textures/items/blaze_rod");

for (const c of CLASSES) {
    const w = c.weapon;
    if (!w?.id) {
        problems.push(`${c.id}: no weapon`);
        continue;
    }
    // A weapon that is not sg:class_* is a ported item with its own art (Ironroot's Crusader
    // warhammer): not generated here, and its old class_<id>_weapon.json is removed below.
    if (!w.id.startsWith("sg:class_")) {
        console.log(`skip ${c.id}: ${w.id} is not a generated class weapon`);
        continue;
    }
    if (w.id !== `sg:class_${c.id}_weapon`) problems.push(`${c.id}: weapon id ${w.id} should be sg:class_${c.id}_weapon`);
    const base = String(w.base ?? "").replace(/^minecraft:/, "");
    if (!(base in DAMAGE)) problems.push(`${c.id}: base "${w.base}" has no damage entry - using 4 (add it to DAMAGE)`);
    const texture = textureOf(base);
    if (!GAME.has(texture)) problems.push(`${c.id}: vanilla texture ${texture} does not exist`);
    const key = `sg_${w.id.slice(3)}`;
    icons.set(key, texture);
    files.set(`${w.id.slice(3)}.json`, itemFile(w.id, "equipment", weaponComponents(base, key, w.name ?? c.name)));
}

// Write the items; drop weapon files for classes that are gone.
for (const name of readdirSync(ITEMS)) {
    if (/^class_[a-z_]+_weapon\.json$/.test(name) && !files.has(name)) {
        unlinkSync(join(ITEMS, name));
        console.log(`removed BP/items/${name}`);
    }
}
for (const [name, json] of files) {
    const path = join(ITEMS, name);
    const text = `${JSON.stringify(json, null, 2)}\n`;
    if (existsSync(path) && readFileSync(path, "utf8") === text) continue;
    writeFileSync(path, text);
    console.log(`wrote BP/items/${name}`);
}

// Icon atlas: our sg_class_* keys replaced, every other entry untouched and in its place.
const atlas = JSON.parse(readFileSync(ATLAS, "utf8"));
for (const key of Object.keys(atlas.texture_data)) if (key.startsWith("sg_class_") && !icons.has(key)) delete atlas.texture_data[key];
for (const [key, textures] of icons) atlas.texture_data[key] = { textures };
const atlasText = `${JSON.stringify(atlas, null, 2)}\n`;
if (readFileSync(ATLAS, "utf8") !== atlasText) {
    writeFileSync(ATLAS, atlasText);
    console.log("updated RP/textures/item_texture.json");
}

for (const p of problems) console.log(`WARN ${p}`);
console.log(`${CLASSES.length} classes, ${files.size} item files, ${problems.length} warning(s).`);
