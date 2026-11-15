// Quick validation of the ported Crusader Set (sg:crusader_*). Run from anywhere: node tools/check_crusader.mjs
// Every id needs: a BP item, an attachable (with existing texture, geometry and animations), an icon key
// that exists in item_texture.json and points at a real file, and a lang line. Exit code 1 on any problem.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BP = path.join(ROOT, "BP");
const RP = path.join(ROOT, "RP");
const IDS = ["helm", "chestplate", "leggings", "boots", "sword", "spear", "battleaxe", "mace", "warhammer"].map((n) => `sg:crusader_${n}`);
const WEAPONS = new Set(["sg:crusader_sword", "sg:crusader_spear", "sg:crusader_battleaxe", "sg:crusader_mace", "sg:crusader_warhammer"]);
const ARMOUR_SLOT = { "sg:crusader_helm": "slot.armor.head", "sg:crusader_chestplate": "slot.armor.chest", "sg:crusader_leggings": "slot.armor.legs", "sg:crusader_boots": "slot.armor.feet" };

const problems = [];
const bad = (m) => problems.push(m);
const walk = (dir, pred, out = []) => {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, pred, out);
        else if (pred(p)) out.push(p);
    }
    return out;
};
const readJson = (p) => {
    try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { bad(`${path.relative(ROOT, p)}: invalid JSON (${e.message})`); return null; }
};
const texExists = (rel) => [".png", ".tga", ""].some((ext) => fs.existsSync(path.join(RP, rel + ext)));

// index what the pack defines
const items = new Map();
for (const f of walk(path.join(BP, "items"), (p) => p.endsWith(".json"))) {
    const j = readJson(f); const id = j?.["minecraft:item"]?.description?.identifier;
    if (id) items.set(id, { file: f, json: j });
}
const attachables = new Map();
for (const f of walk(path.join(RP, "attachables"), (p) => p.endsWith(".json"))) {
    const j = readJson(f); const id = j?.["minecraft:attachable"]?.description?.identifier;
    if (id) attachables.set(id, j["minecraft:attachable"].description);
}
const geometries = new Set();
for (const f of walk(path.join(RP, "models"), (p) => p.endsWith(".json"))) {
    const j = readJson(f);
    for (const g of j?.["minecraft:geometry"] ?? []) if (g?.description?.identifier) geometries.add(g.description.identifier);
}
const animations = new Set();
for (const f of walk(path.join(RP, "animations"), (p) => p.endsWith(".json"))) {
    const j = readJson(f);
    for (const k of Object.keys(j?.animations ?? {})) animations.add(k);
}
const itemTex = readJson(path.join(RP, "textures", "item_texture.json"))?.texture_data ?? {};
const lang = fs.readFileSync(path.join(RP, "texts", "en_US.lang"), "utf8");

for (const id of IDS) {
    // BP item
    const it = items.get(id);
    if (!it) { bad(`${id}: no BP item`); continue; }
    const c = it.json["minecraft:item"].components ?? {};
    if (it.json["minecraft:item"].description.menu_category?.category !== "equipment") bad(`${id}: menu category is not "equipment"`);
    for (const k of ["minecraft:durability", "minecraft:enchantable", "minecraft:repairable"]) if (!c[k]) bad(`${id}: missing ${k}`);
    if (WEAPONS.has(id)) {
        if (!c["minecraft:damage"]) bad(`${id}: weapon without minecraft:damage`);
        if (c["minecraft:can_destroy_in_creative"] !== false) bad(`${id}: weapon needs can_destroy_in_creative false`);
    } else if (c["minecraft:wearable"]?.slot !== ARMOUR_SLOT[id]) bad(`${id}: wearable slot should be ${ARMOUR_SLOT[id]}`);
    // icon
    const icon = c["minecraft:icon"];
    const key = typeof icon === "string" ? icon : icon?.textures?.default ?? icon?.texture;
    if (!key) bad(`${id}: no icon`);
    else if (!itemTex[key]) bad(`${id}: icon key "${key}" not in item_texture.json`);
    else {
        const t = itemTex[key].textures;
        for (const p of Array.isArray(t) ? t : [t]) if (!texExists(p)) bad(`${id}: icon texture file missing (${p})`);
    }
    // attachable
    const a = attachables.get(id);
    if (!a) bad(`${id}: no attachable`);
    else {
        for (const [k, t] of Object.entries(a.textures ?? {})) if (!t.startsWith("textures/misc/") && !texExists(t)) bad(`${id}: attachable texture "${k}" missing (${t})`);
        for (const g of Object.values(a.geometry ?? {})) if (!geometries.has(g)) bad(`${id}: geometry ${g} not defined in RP/models`);
        for (const an of Object.values(a.animations ?? {})) if (!animations.has(an)) bad(`${id}: animation ${an} not defined in RP/animations`);
        if (!a.render_controllers?.length) bad(`${id}: attachable has no render controller`);
    }
    // lang
    if (!new RegExp(`^item\\.${id.replace(/[.:]/g, "\\$&")}\\.name=Crusader \\S`, "m").test(lang)) bad(`${id}: no lang line item.${id}.name=Crusader ...`);
}
// no craftable recipe, no leftover third-party namespace
for (const f of walk(path.join(BP, "recipes"), (p) => p.endsWith(".json"))) if (fs.readFileSync(f, "utf8").includes("sg:crusader_")) bad(`${path.relative(ROOT, f)}: crusader gear must not be craftable`);
for (const f of [...walk(BP, (p) => p.endsWith(".json")), ...walk(RP, (p) => /\.(json|lang)$/.test(p))]) if (fs.readFileSync(f, "utf8").includes("styxxreaver:")) bad(`${path.relative(ROOT, f)}: still uses the styxxreaver: namespace`);

if (problems.length) { for (const p of problems) console.log("FAIL " + p); console.log(`check_crusader: ${problems.length} problem(s)`); process.exit(1); }
console.log(`check_crusader: OK - ${IDS.length} ids, each with BP item, attachable, icon, textures and lang line`);
