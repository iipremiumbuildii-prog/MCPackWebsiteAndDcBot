// tools/make_genblocks.mjs - the gen blocks: ONE custom block per gen TYPE, sg:genblock_<gen id>.
// Every gen block looks exactly like the vanilla block it is a generator of: the Dirt Generator is dirt,
// the Furnace Generator a furnace. Its six faces are that block's own vanilla textures (blocks.json via
// genblock_lib facesOf, read with readTerrain so grass and leaves come out coloured), made 16x16. A block
// that is not a cube (slab, stairs, door, flower, torch, rail...) is simply a full cube wearing its own
// textures, see-through where they are (one render_method per block: alpha_test / blend when a face needs it). A block with
// no usable block texture (air, a stand-in: genblock_rules GEN_ITEM / ITEM_LOOK) wears its vanilla ITEM
// icon on all six faces. The texture files are copies of the vanilla ones, one per distinct picture
// (gens share them), named after the vanilla texture. The gen block's own item IS the gen's egg
// (gens/eggs.js); the script places it (gens/place.js - vanilla never does, a bare gen block would have
// no gen record). The sold gens' blocks are in the creative menu, in one "Generators" group in ladder
// order (genblock_rules.mjs CREATIVE_GROUP); the legacy gens' blocks stay hidden. Mining is
// vanilla-like: the product block's hardness and tool tags; the drops come from the script
// (gens/genloot.js + gens/drops.js), so the block's own loot is empty.
//
//   node tools/make_genblocks.mjs [merged vanilla dir]
//   (the merged dir comes from scratchpad vanilla/layer.mjs + vanilla/layer_items.mjs)
//   then: node tools/verify_genblocks.mjs
//
// Writes (all GENERATED - rerun instead of editing):
//   BP/blocks/genblocks/<gen id>.json     one custom block per gen type
//   BP/loot_tables/empty.json             the "drops nothing" loot table
//   RP/textures/blocks/sg_gen/<name>.png  each distinct vanilla face picture, once
//   RP/textures/terrain_texture.json      sg_gen_<name> per file (other entries are kept)
//   RP/blocks.json                        sounds + the same face textures (other entries are kept)
//   RP/texts/en_US.lang                   "<Name> Generator" + the group name (between the genblocks markers)
//   BP/item_catalog/crafting_item_catalog.json  the "Generators" creative group (other groups are kept)
//   BP/scripts/gens/genblocks.js          gen type id -> gen block id, for the scripts
//   tools/genblocks_art.json              where each gen's faces came from (and which needed its item icon)
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_GEN_TYPES } from "../BP/scripts/gens/defaults.js";
import { toolFor } from "../BP/scripts/gens/tools.js";
import { encodePNG } from "./img.mjs";
import { blockRenderMethod, facesOf, hexOf, isClear, loadVanilla, magentaCount, pathOf, readItem, readTerrain, renderMethodOf, signatureColor, tinted, to16, vanillaSound } from "./genblock_lib.mjs";
import { CREATIVE_GROUP, DEFAULT_SOUND, FACE_OVERRIDE, GEN_ITEM, GEN_LIGHT, iconOf, inCreative, ITEM_LOOK, LIGHT, SOUND, TINT, VARIANT } from "./genblock_rules.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRATCH = "C:/Users/Jordan/AppData/Local/Temp/claude/C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang/ef4fe26d-9b3e-4894-93d5-a952e35e34b6/scratchpad/";
const TIER_TAG = { 2: "minecraft:stone_tier_destructible", 3: "minecraft:iron_tier_destructible", 4: "minecraft:diamond_tier_destructible" };
export const FACES = ["up", "down", "north", "south", "east", "west"];
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");
// A face with this many near-pure magenta pixels is the game's missing texture: the build fails.
export const MAGENTA_LIMIT = 16;
let v;

/** Loads the vanilla view (the merged packs); returns it. */
export function initLook(vanillaDir = SCRATCH + "vanilla/merged") {
    v = loadVanilla(vanillaDir);
    return v;
}

// --- what a gen block looks like ----------------------------------------------------------------------

/** The six vanilla terrain names of a block's faces, FACE_OVERRIDE and VARIANT applied (undefined: none). */
export function faceNamesOf(block) {
    const f = facesOf(v, block);
    if (!f) return undefined;
    const names = { ...f, ...(FACE_OVERRIDE[block] ?? {}) };
    for (const face of FACES) {
        if (VARIANT[block] === undefined) break;
        const name = names[face].split("#")[0];
        const count = Array.isArray(v.terrain[name]?.textures) ? v.terrain[name].textures.length : 1;
        names[face] = `${name}#${VARIANT[block] === "last" ? count - 1 : VARIANT[block]}`;
    }
    return names;
}

/** A vanilla terrain texture as a gen block face: coloured as the atlas says (and TINT), 16x16. */
export function terrainFace(name) {
    const img = readTerrain(v, name);
    const tint = TINT[name.split("#")[0]];
    return img && to16(tint ? tinted(img, tint) : img);
}

/** A vanilla item icon as a gen block face, 16x16. */
export function itemFace(name) {
    const img = readItem(v, name);
    return img && to16(img);
}

/**
 * A gen type's look: { faces: { up: { img, name }, ... }, source, item?, why? }. `name` is the vanilla
 * terrain name (or item atlas name when `item` is set). Throws when no vanilla texture fits.
 */
export function lookOf(type) {
    const block = bare(type.block);
    const product = bare(type.product);
    const forced = GEN_ITEM[type.id] ?? ITEM_LOOK[block];
    let why = GEN_ITEM[type.id] ? "a stand-in block (GEN_ITEM)" : forced ? "its block texture is only a particle stand-in (ITEM_LOOK)" : undefined;
    if (!forced) {
        const names = faceNamesOf(block);
        if (!names) why = `no vanilla block texture for ${block}`;
        else {
            const faces = {};
            for (const face of FACES) {
                const img = terrainFace(names[face]);
                if (!img) why = `its ${face} texture "${names[face]}" does not resolve`;
                else if (isClear(img)) why = `its ${face} texture "${names[face]}" is fully see-through`;
                if (why) break;
                faces[face] = { img, name: names[face] };
            }
            if (!why) return { faces, source: `block:${block}` };
        }
    }
    for (const n of [forced, iconOf(block), iconOf(product)]) {
        if (!n) continue;
        const img = itemFace(n);
        if (img && !isClear(img)) return { faces: Object.fromEntries(FACES.map((f) => [f, { img, name: n }])), source: `item:${n}`, item: n, why };
    }
    throw new Error(`${type.id}: no vanilla block or item texture for ${block} / ${product} (${why})`);
}

/** The file base name a face picture is copied under: the vanilla texture file's own name. */
export function fileBaseOf(face, item) {
    const path = item ? pathOf(v, face.name, v.items) : pathOf(v, face.name);
    return clean(basename(path ?? face.name));
}
const clean = (s) => String(s).toLowerCase().replace(/[^a-z0-9_]/g, "_");

// --- the block definition ------------------------------------------------------------------------------

/** The light a gen block gives off: by gen id (a stand-in block), else its block's own (0 = none). */
export const lightOf = (type) => GEN_LIGHT[type.id] ?? LIGHT[bare(type.block)] ?? 0;

/** The gen block's sound: a rule, else vanilla's blocks.json sound of its block, else the game's default. */
export const soundOf = (type) => SOUND[bare(type.block)] ?? vanillaSound(v, bare(type.block)) ?? DEFAULT_SOUND;

/** The hover name: the full vanilla name when the (24-character) `name` had to be shortened. */
export const langNameOf = (type) => `${type.fullName ?? type.name} Generator`;

/** The map colour: the signature colour of the gen block's distinct face pictures. */
export function mapColorOf(look) {
    const distinct = new Map(FACES.map((f) => [Buffer.from(look.faces[f].img.px).toString("base64"), look.faces[f].img]));
    return hexOf(signatureColor([...distinct.values()]));
}

/** The texture key the most faces use (ties: the first face's), for material_instances "*". */
export function commonKey(keys) {
    const n = {};
    for (const f of FACES) n[keys[f]] = (n[keys[f]] ?? 0) + 1;
    return FACES.map((f) => keys[f]).reduce((best, k) => (n[k] > n[best] ? k : best));
}

/** RP/blocks.json `textures` of a block with these face keys: up/down/side when the four sides match. */
export function blocksJsonTextures(keys) {
    const { up, down, north, south, east, west } = keys;
    return north === south && north === east && north === west ? { up, down, side: north } : { up, down, north, south, east, west };
}

/** The render_method of every face of a gen block: the most permissive its faces' alpha needs. */
export const renderOf = (look) => blockRenderMethod(FACES.map((f) => renderMethodOf(look.faces[f].img)));

function blockJson(type, look, keys) {
    const hardness = Number(type.hardness ?? 1.5);
    const rm = renderOf(look); // one method for every face
    const materials = { "*": { texture: commonKey(keys), render_method: rm } };
    for (const f of FACES) materials[f] = { texture: keys[f], render_method: rm };
    const components = {
        "minecraft:destructible_by_mining": { seconds_to_destroy: Number.isFinite(hardness) && hardness >= 0 ? hardness : 1.5 },
        "minecraft:destructible_by_explosion": false,
        "minecraft:loot": "loot_tables/empty.json",
        "minecraft:map_color": mapColorOf(look),
        // Without a geometry the game ignores the material textures and uses RP/blocks.json's, so every
        // face was the brown missing_tile in game (2026-09-25). Both are set: this, and the same textures in RP/blocks.json.
        "minecraft:geometry": "minecraft:geometry.full_block",
        "minecraft:material_instances": materials,
    };
    if (lightOf(type)) components["minecraft:light_emission"] = lightOf(type);
    const need = toolFor(type.block);
    if (need) {
        components[`tag:minecraft:is_${need.kind}_item_destructible`] = {};
        if (TIER_TAG[need.tier]) components[`tag:${TIER_TAG[need.tier]}`] = {};
    }
    return {
        format_version: "1.21.60",
        "minecraft:block": {
            description: { identifier: `sg:genblock_${type.id}`, menu_category: menuCategoryOf(type) },
            components,
        },
    };
}

/** A sold gen's block: in the Generators group (the same as the catalog says); a legacy one: hidden. */
export function menuCategoryOf(type) {
    return inCreative(type) ? { category: CREATIVE_GROUP.category, group: CREATIVE_GROUP.name } : { category: "none" };
}

/**
 * The crafting item catalog with our Generators group: every sold gen's block in DEFAULT_GEN_TYPES order
 * (the USG ladder, cheapest first). Whatever else the file holds (another module's groups) is kept.
 */
export function catalogWith(existing, types) {
    const items = types.filter(inCreative).map((t) => `sg:genblock_${t.id}`);
    const iconType = types.find((t) => t.id === CREATIVE_GROUP.icon && inCreative(t)) ?? types.find(inCreative);
    const group = { group_identifier: { icon: `sg:genblock_${iconType.id}`, name: CREATIVE_GROUP.name }, items };
    const body = existing?.["minecraft:crafting_items_catalog"];
    const categories = (Array.isArray(body?.categories) ? body.categories : [])
        .map((c) => ({ ...c, groups: (c.groups ?? []).filter((g) => g?.group_identifier?.name !== CREATIVE_GROUP.name) }))
        .filter((c) => c.groups.length || c.category_name === CREATIVE_GROUP.category);
    let mine = categories.find((c) => c.category_name === CREATIVE_GROUP.category);
    if (!mine) categories.push((mine = { category_name: CREATIVE_GROUP.category, groups: [] }));
    mine.groups.push(group);
    return { format_version: "1.21.60", "minecraft:crafting_items_catalog": { categories } };
}

function readJSON(file, fallback) {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch {
        return fallback;
    }
}

// --- write everything ---------------------------------------------------------------------------------

function main() {
    initLook(process.argv[2]);
    const blocksDir = ROOT + "BP/blocks/genblocks/";
    const texDir = ROOT + "RP/textures/blocks/sg_gen/";
    // every look first: nothing is written when one gen has no vanilla texture or shows the missing one
    const looks = DEFAULT_GEN_TYPES.map((type) => {
        if (!/^[a-z0-9_]+$/.test(type.id)) throw new Error(`gen id "${type.id}" is not a valid block id part`);
        const look = lookOf(type);
        for (const f of FACES) {
            if (magentaCount(look.faces[f].img) >= MAGENTA_LIMIT) throw new Error(`${type.id}: its ${f} face "${look.faces[f].name}" is the magenta missing texture`);
        }
        return look;
    });
    rmSync(blocksDir, { recursive: true, force: true });
    rmSync(texDir, { recursive: true, force: true });
    mkdirSync(blocksDir, { recursive: true });
    mkdirSync(texDir, { recursive: true });
    mkdirSync(ROOT + "BP/loot_tables", { recursive: true });
    writeFileSync(ROOT + "BP/loot_tables/empty.json", JSON.stringify({ pools: [] }, null, 2) + "\n");

    // one file per distinct picture (by content), named after the vanilla texture
    const byContent = new Map(); // pixels -> file name
    const taken = new Set();
    const fileOf = (face, item) => {
        const k = Buffer.from(face.img.px).toString("base64");
        if (byContent.has(k)) return byContent.get(k);
        const base = fileBaseOf(face, item);
        let name = taken.has(base) ? clean(item ? `${base}_item` : face.name) : base;
        for (let i = 2; taken.has(name); i++) name = `${base}_${i}`;
        taken.add(name);
        byContent.set(k, name);
        writeFileSync(`${texDir}${name}.png`, encodePNG(face.img));
        return name;
    };

    const terrain = {};
    const sounds = {};
    const lang = [];
    const map = {};
    const report = {};
    DEFAULT_GEN_TYPES.forEach((type, n) => {
        if (map[type.id]) throw new Error(`gen id "${type.id}" is listed twice`);
        const look = looks[n];
        const keys = {};
        for (const f of FACES) {
            const name = fileOf(look.faces[f], look.item);
            keys[f] = `sg_gen_${name}`;
            terrain[keys[f]] = { textures: `textures/blocks/sg_gen/${name}` };
        }
        const id = `sg:genblock_${type.id}`;
        writeFileSync(`${blocksDir}${type.id}.json`, JSON.stringify(blockJson(type, look, keys), null, 2) + "\n");
        sounds[id] = { sound: soundOf(type), textures: blocksJsonTextures(keys) };
        lang.push(`tile.${id}.name=${langNameOf(type)}`);
        map[type.id] = id;
        const render = renderOf(look);
        report[type.id] = { block: type.block, product: type.product, source: look.source, why: look.why, render, faces: Object.fromEntries(FACES.map((f) => [f, look.faces[f].name])), light: lightOf(type) || undefined, sound: soundOf(type) };
    });

    // RP JSON files: our entries replace the old sg_gen ones, anything else in them is kept.
    const terrainFile = ROOT + "RP/textures/terrain_texture.json";
    const keptTerrain = Object.entries(readJSON(terrainFile, {}).texture_data ?? {}).filter(([k]) => !k.startsWith("sg_gen_"));
    const atlas = { resource_pack_name: "SkyGenCreator", texture_name: "atlas.terrain", padding: 8, num_mip_levels: 4, texture_data: { ...Object.fromEntries(keptTerrain), ...terrain } };
    writeFileSync(terrainFile, JSON.stringify(atlas, null, 2) + "\n");
    const blocksFile = ROOT + "RP/blocks.json";
    const keptBlocks = Object.entries(readJSON(blocksFile, {})).filter(([k]) => k !== "format_version" && !k.startsWith("sg:genblock_"));
    writeFileSync(blocksFile, JSON.stringify({ format_version: [1, 1, 0], ...Object.fromEntries(keptBlocks), ...sounds }, null, 2) + "\n");

    // the creative menu: the Generators group, in ladder order (other groups in the file are kept)
    const catalogFile = ROOT + "BP/item_catalog/crafting_item_catalog.json";
    mkdirSync(ROOT + "BP/item_catalog", { recursive: true });
    writeFileSync(catalogFile, JSON.stringify(catalogWith(readJSON(catalogFile, undefined), DEFAULT_GEN_TYPES), null, 2) + "\n");

    // the lang file: the section between the markers is replaced in place, everything else is kept
    const langFile = ROOT + "RP/texts/en_US.lang";
    const BEGIN = "## BEGIN genblocks (tools/make_genblocks.mjs)";
    const END = "## END genblocks";
    const section = [BEGIN, `${CREATIVE_GROUP.name}=${CREATIVE_GROUP.label}`, ...lang, END].join("\n");
    let text = existsSync(langFile) ? readFileSync(langFile, "utf8").replace(/\r\n/g, "\n") : "";
    const a = text.indexOf(BEGIN);
    const b = text.indexOf(END);
    if (a >= 0 && b > a) text = text.slice(0, a) + section + text.slice(b + END.length);
    else text = text.replace(/\s*$/, "\n") + section + "\n";
    writeFileSync(langFile, text.replace(/\s*$/, "\n"));

    // genblocks.js: several entries per line (guard.mjs caps a script at 500 lines)
    const lines = [];
    let line = "";
    for (const [typeId, id] of Object.entries(map)) {
        const entry = `${JSON.stringify(typeId)}: ${JSON.stringify(id)},`;
        if (line && line.length + entry.length + 1 > 116) {
            lines.push(line);
            line = "";
        }
        line += (line ? " " : "    ") + entry;
    }
    if (line) lines.push(line);
    const header = [
        "// GENERATED by tools/make_genblocks.mjs - do not edit. Gen type id -> the gen block a gen of that type",
        "// stands as: a block that looks exactly like its vanilla block (sg:genblock_<gen id>). A type missing",
        "// here (an admin-made gen) is simply placed as its vanilla block.",
    ];
    writeFileSync(ROOT + "BP/scripts/gens/genblocks.js", `${header.join("\n")}\nexport const GEN_BLOCKS = {\n${lines.join("\n")}\n};\n`);
    writeFileSync(ROOT + "tools/genblocks_art.json", JSON.stringify(report, null, 1) + "\n");

    const renders = {};
    for (const r of Object.values(report)) renders[r.render] = (renders[r.render] ?? 0) + 1;
    console.log(`${Object.keys(map).length} gen blocks written, ${byContent.size} distinct texture files (render: ${Object.entries(renders).map(([k, n]) => `${n} ${k}`).join(", ")})`);
    console.log(`${DEFAULT_GEN_TYPES.filter(inCreative).length} in the creative menu (${CREATIVE_GROUP.category} > ${CREATIVE_GROUP.label}), the rest hidden`);
    for (const [id, r] of Object.entries(report)) if (r.source.startsWith("item:")) console.log(`  item icon ${id}: ${r.source} (${r.why})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
