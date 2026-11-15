// tools/verify_genblocks.mjs - checks what tools/make_genblocks.mjs wrote against the gen roster and the
// vanilla textures, and draws the review sheet (every gen block in 3D, labelled by gen id).
//
//   node tools/verify_genblocks.mjs
//
// The look: every gen block wears its vanilla block's own textures. Checks, for every gen type in
// BP/scripts/gens/defaults.js:
//   - BP/blocks/genblocks/<id>.json exists, is valid, identifier sg:genblock_<id>, geometry full_block, in
//     the creative Generators group when sold (hidden when legacy), the hardness of its product, no
//     explosion damage, the empty loot table, the product block's tool tags, its map colour
//   - material_instances names all six faces (and "*"); every face key is in terrain_texture.json, its
//     PNG exists, decodes and is 16x16, is not the magenta missing texture, and is pixel-equal to the
//     vanilla face: readTerrain of the block's facesOf name (FACE_OVERRIDE / VARIANT / TINT applied), made 16x16 -
//     or, for an item-icon gen, readItem of its icon; every face (and "*") has the SAME render_method, the most
//     permissive its faces' alpha needs (blend over alpha_test over opaque); a crop shows its last stage
//   - RP/blocks.json textures describe the same faces as material_instances, and its sound is the rule's
//     (SOUND, else vanilla's blocks.json, else stone; never "metal" unless vanilla says so)
//   - its light is GEN_LIGHT[id] ?? LIGHT[block]; its "<Full Name> Generator" lang line is between the
//     genblocks markers; BP/scripts/gens/genblocks.js maps it to its block
// and that nothing is left over (block files, sg_gen_* keys or files no gen uses, map entries).
// Writes tools/review/vanilla_sheet*.png: sold gens in ladder order, then the legacy ones.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_GEN_TYPES } from "../BP/scripts/gens/defaults.js";
import { toolFor } from "../BP/scripts/gens/tools.js";
import { decodePNG, encodePNG, filled, over, setPixel } from "./img.mjs";
import { blockRenderMethod, isClear, isoCube, magentaCount, readItem, readTerrain, renderMethodOf, samePixels, tinted, to16, vanillaSound } from "./genblock_lib.mjs";
import { CREATIVE_GROUP, CROPS, GEN_ITEM, VARIANT, GEN_LIGHT, inCreative, ITEM_LOOK, TINT } from "./genblock_rules.mjs";
import { blocksJsonTextures, faceNamesOf, FACES, initLook, langNameOf, lightOf, lookOf, MAGENTA_LIMIT, mapColorOf, soundOf } from "./make_genblocks.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let problems = 0;
const fail = (msg) => {
    problems++;
    if (problems <= 60) console.log(`FAIL  ${msg}`);
};
const readJSON = (file) => {
    try {
        return JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
        fail(`${file.replace(ROOT, "")}: ${e.message}`);
        return undefined;
    }
};

const terrain = readJSON(ROOT + "RP/textures/terrain_texture.json")?.texture_data ?? {};
const sounds = readJSON(ROOT + "RP/blocks.json") ?? {};
const lang = readFileSync(ROOT + "RP/texts/en_US.lang", "utf8").replace(/\r\n/g, "\n");
const BEGIN = "## BEGIN genblocks (tools/make_genblocks.mjs)";
const END = "## END genblocks";
const langSection = lang.slice(lang.indexOf(BEGIN), lang.indexOf(END));
if (lang.indexOf(BEGIN) < 0 || lang.indexOf(END) < lang.indexOf(BEGIN)) fail("RP/texts/en_US.lang: genblocks markers missing");
const langLines = new Set(langSection.split("\n"));
const { GEN_BLOCKS } = await import(pathToFileURL(ROOT + "BP/scripts/gens/genblocks.js").href);
if (!existsSync(ROOT + "BP/loot_tables/empty.json")) fail("BP/loot_tables/empty.json missing");
else if (JSON.stringify(readJSON(ROOT + "BP/loot_tables/empty.json")) !== JSON.stringify({ pools: [] })) fail("BP/loot_tables/empty.json is not an empty loot table");

// a terrain key -> its decoded 16x16 image (checked once), undefined when broken
const images = new Map();
const usedFiles = new Set();
function textureOf(key, who) {
    if (images.has(key)) return images.get(key);
    let img;
    const e = terrain[key];
    const path = typeof e?.textures === "string" ? e.textures : undefined;
    if (!e) fail(`${who}: texture key "${key}" is not in RP/textures/terrain_texture.json`);
    else if (!path || !path.startsWith("textures/blocks/sg_gen/")) fail(`${who}: "${key}" has no single sg_gen texture path (${JSON.stringify(e.textures)})`);
    else if (!existsSync(ROOT + "RP/" + path + ".png")) fail(`${who}: "${key}" -> ${path}.png does not exist`);
    else {
        usedFiles.add(path.slice("textures/blocks/sg_gen/".length) + ".png");
        try {
            img = decodePNG(readFileSync(ROOT + "RP/" + path + ".png"));
            if (img.w !== 16 || img.h !== 16) fail(`${who}: ${path}.png is ${img.w}x${img.h}, want 16x16`);
            else if (magentaCount(img) >= MAGENTA_LIMIT) fail(`${who}: ${path}.png is the magenta missing texture`);
        } catch (err) {
            fail(`${who}: ${path}.png does not decode: ${err.message}`);
            img = undefined;
        }
    }
    images.set(key, img);
    return img;
}

const TIER_TAG = { 2: "minecraft:stone_tier_destructible", 3: "minecraft:iron_tier_destructible", 4: "minecraft:diamond_tier_destructible" };
const v = initLook();
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");

// What each face must show, straight from the vanilla files: the block's facesOf texture (overrides and
// tints applied) - or, for a gen whose look is an item icon, that icon - made 16x16.
function wantedFaces(type) {
    const block = bare(type.block);
    const look = lookOf(type);
    if (look.item) {
        const forced = GEN_ITEM[type.id] ?? ITEM_LOOK[block];
        if (forced && look.item !== forced) fail(`${type.id}: its icon is "${look.item}", its rule says "${forced}"`);
        if (!forced && faceNamesOf(block)) {
            const f = faceNamesOf(block);
            if (FACES.every((face) => readTerrain(v, f[face]) && !isClear(to16(readTerrain(v, f[face]))))) fail(`${type.id}: shows an item icon, but ${block} has usable block textures`);
        }
        const icon = readItem(v, look.item);
        const img = icon && to16(icon);
        return { look, want: Object.fromEntries(FACES.map((face) => [face, img])) };
    }
    const f = faceNamesOf(block); // facesOf, FACE_OVERRIDE and VARIANT
    const want = {};
    for (const face of FACES) {
        const raw = readTerrain(v, f[face]);
        const tint = TINT[f[face].split("#")[0]];
        want[face] = raw && to16(tint ? tinted(raw, tint) : raw);
    }
    return { look, want };
}

const genIds = new Set(DEFAULT_GEN_TYPES.map((t) => t.id));
for (const [name, table] of [["GEN_ITEM", GEN_ITEM], ["GEN_LIGHT", GEN_LIGHT]]) for (const k of Object.keys(table)) if (!genIds.has(k)) fail(`genblock_rules ${name}: "${k}" is not a gen id`);

const ids = new Set();
const usedKeys = new Set();
const shown = new Map(); // gen id -> { up, north } images for the sheet
const renderCount = {};
for (const type of DEFAULT_GEN_TYPES) {
    const id = `sg:genblock_${type.id}`;
    const who = type.id;
    ids.add(type.id);
    const file = ROOT + `BP/blocks/genblocks/${type.id}.json`;
    if (!existsSync(file)) {
        fail(`${who}: BP/blocks/genblocks/${type.id}.json missing`);
        continue;
    }
    const json = readJSON(file);
    const blk = json?.["minecraft:block"];
    if (!blk) continue;
    if (json.format_version !== "1.21.60") fail(`${who}: format_version ${json.format_version}`);
    if (blk.description?.identifier !== id) fail(`${who}: identifier ${blk.description?.identifier}, want ${id}`);
    const menuCat = blk.description?.menu_category ?? {};
    if (inCreative(type)) {
        if (menuCat.category !== CREATIVE_GROUP.category || menuCat.group !== CREATIVE_GROUP.name) fail(`${who}: a sold gen, but its menu_category is ${JSON.stringify(menuCat)}`);
    } else if (menuCat.category !== "none") fail(`${who}: a legacy gen, but it shows in the creative menu`);
    const c = blk.components ?? {};
    const hardness = Number(type.hardness ?? 1.5);
    if (c["minecraft:destructible_by_mining"]?.seconds_to_destroy !== hardness) fail(`${who}: seconds_to_destroy ${c["minecraft:destructible_by_mining"]?.seconds_to_destroy}, want ${hardness}`);
    if (c["minecraft:destructible_by_explosion"] !== false) fail(`${who}: explosions can break it`);
    if (c["minecraft:loot"] !== "loot_tables/empty.json") fail(`${who}: loot ${c["minecraft:loot"]}`);
    // no geometry = the game ignores material_instances and draws missing_tile (seen in game 2026-09-25)
    if (c["minecraft:geometry"] !== "minecraft:geometry.full_block") fail(`${who}: geometry ${c["minecraft:geometry"]}, want minecraft:geometry.full_block`);

    // the six faces: on disk, equal to vanilla, drawn the way their alpha needs
    const mats = c["minecraft:material_instances"] ?? {};
    const { look, want } = wantedFaces(type);
    const keys = {};
    const got = {};
    for (const face of ["*", ...FACES]) {
        const m = mats[face];
        if (!m?.texture) {
            fail(`${who}: material_instances has no "${face}" texture`);
            continue;
        }
        usedKeys.add(m.texture);
        const img = textureOf(m.texture, `${who} ${face}`);
        if (face === "*") {
            if (!FACES.some((f) => mats[f]?.texture === m.texture)) fail(`${who}: "*" is ${m.texture}, which no face shows`);
            continue;
        }
        keys[face] = m.texture;
        got[face] = img;
        if (!img) continue;
        if (!want[face]) fail(`${who}: ${face} has no vanilla texture to compare with`);
        else if (!samePixels(img, want[face])) fail(`${who}: ${face} (${m.texture}) is not the vanilla "${look.faces[face].name}" texture${look.item ? " icon" : ""}`);
    }
    // one render_method on every instance: the most permissive the faces' alpha needs
    if (FACES.every((f) => got[f])) {
        const need = blockRenderMethod(FACES.map((f) => renderMethodOf(got[f])));
        for (const face of ["*", ...FACES]) if (mats[face] && mats[face].render_method !== need) fail(`${who}: ${face} render_method ${mats[face].render_method}, the block needs ${need} on every face`);
        renderCount[need] = (renderCount[need] ?? 0) + 1;
    }
    if (CROPS.includes(bare(type.block)) && VARIANT[bare(type.block)] !== "last") fail(`${who}: a crop not shown fully grown (genblock_rules VARIANT "last")`);
    if (FACES.every((f) => got[f])) {
        shown.set(type.id, { up: got.up, north: got.north });
        const lookOnDisk = { faces: Object.fromEntries(FACES.map((f) => [f, { img: got[f] }])) };
        if (c["minecraft:map_color"] !== mapColorOf(lookOnDisk)) fail(`${who}: map_color ${c["minecraft:map_color"]}, want ${mapColorOf(lookOnDisk)}`);
    }
    if (FACES.every((f) => keys[f]) && JSON.stringify(sounds[id]?.textures) !== JSON.stringify(blocksJsonTextures(keys))) fail(`${who}: RP/blocks.json textures ${JSON.stringify(sounds[id]?.textures)}, material_instances say ${JSON.stringify(blocksJsonTextures(keys))}`);

    const need = toolFor(type.block);
    if (need) {
        if (!c[`tag:minecraft:is_${need.kind}_item_destructible`]) fail(`${who}: missing the ${need.kind} tag`);
        if (TIER_TAG[need.tier] && !c[`tag:${TIER_TAG[need.tier]}`]) fail(`${who}: missing the tier tag ${TIER_TAG[need.tier]}`);
    }
    const light = c["minecraft:light_emission"] ?? 0;
    if (light !== lightOf(type)) fail(`${who}: light ${light}, want ${lightOf(type)}${GEN_LIGHT[type.id] !== undefined ? " (it ignores its per-gen override GEN_LIGHT)" : ""}`);
    const sound = sounds[id]?.sound;
    if (!sound) fail(`${who}: no sound in RP/blocks.json`);
    else if (sound !== soundOf(type)) fail(`${who}: sound "${sound}", the rules say "${soundOf(type)}"`);
    if (sound === "metal" && vanillaSound(v, bare(type.block)) !== "metal") fail(`${who}: sound "metal", but vanilla gives ${bare(type.block)} ${vanillaSound(v, bare(type.block)) ? `"${vanillaSound(v, bare(type.block))}"` : "no sound (the default, stone)"}`);
    const langName = `${type.fullName ?? type.name} Generator`;
    if (langName !== langNameOf(type)) fail(`${who}: make_genblocks names it "${langNameOf(type)}", want "${langName}"`);
    if (!langLines.has(`tile.${id}.name=${langName}`)) fail(`${who}: lang line "tile.${id}.name=${langName}" missing`);
    if (GEN_BLOCKS[type.id] !== id) fail(`${who}: genblocks.js maps it to ${GEN_BLOCKS[type.id]}`);
}

// nothing left over
for (const f of readdirSync(ROOT + "BP/blocks/genblocks")) if (!ids.has(f.replace(/\.json$/, ""))) fail(`BP/blocks/genblocks/${f}: no gen type has this id`);
const texFiles = readdirSync(ROOT + "RP/textures/blocks/sg_gen");
for (const f of texFiles) if (!usedFiles.has(f)) fail(`RP/textures/blocks/sg_gen/${f}: no gen block face uses it`);
for (const k of Object.keys(terrain)) if (k.startsWith("sg_gen_") && !usedKeys.has(k)) fail(`terrain_texture.json: "${k}" is not used`);
for (const k of Object.keys(GEN_BLOCKS)) if (!ids.has(k)) fail(`genblocks.js: "${k}" is not a gen type`);
for (const k of Object.keys(sounds)) if (k.startsWith("sg:genblock_") && !ids.has(k.slice(12))) fail(`RP/blocks.json: "${k}" is not a gen block`);
const langCount = [...langLines].filter((l) => l.startsWith("tile.sg:genblock_")).length;
if (langCount !== ids.size) fail(`en_US.lang: ${langCount} genblock lines for ${ids.size} gens`);

// the creative menu: exactly the sold gens, in roster (ladder) order, in the one Generators group
const catalog = readJSON(ROOT + "BP/item_catalog/crafting_item_catalog.json");
if (catalog?.format_version !== "1.21.60") fail(`crafting_item_catalog.json: format_version ${catalog?.format_version}`);
const ourGroups = (catalog?.["minecraft:crafting_items_catalog"]?.categories ?? []).flatMap((c) =>
    (c.groups ?? []).filter((g) => g.group_identifier?.name === CREATIVE_GROUP.name).map((g) => ({ ...g, category: c.category_name })),
);
const wantItems = DEFAULT_GEN_TYPES.filter(inCreative).map((t) => `sg:genblock_${t.id}`);
if (ourGroups.length !== 1) fail(`crafting_item_catalog.json: ${ourGroups.length} "${CREATIVE_GROUP.name}" groups, want 1`);
else {
    const g = ourGroups[0];
    if (g.category !== CREATIVE_GROUP.category) fail(`crafting_item_catalog.json: the group is in "${g.category}", want "${CREATIVE_GROUP.category}"`);
    if (JSON.stringify(g.items) !== JSON.stringify(wantItems)) fail(`crafting_item_catalog.json: ${g.items?.length} items, want the ${wantItems.length} sold gens in ladder order`);
    if (!wantItems.includes(g.group_identifier.icon)) fail(`crafting_item_catalog.json: group icon ${g.group_identifier.icon} is not a sold gen block`);
}
if (!langLines.has(`${CREATIVE_GROUP.name}=${CREATIVE_GROUP.label}`)) fail(`en_US.lang: no "${CREATIVE_GROUP.name}=${CREATIVE_GROUP.label}" line for the creative group`);

// --- the review sheet ----------------------------------------------------------------------------------
// 3x5 pixel font for the labels
const GLYPHS = {
    a: "010101111101101", b: "110101110101110", c: "011100100100011", d: "110101101101110", e: "111100110100111",
    f: "111100110100100", g: "011100101101011", h: "101101111101101", i: "111010010010111", j: "001001001101010",
    k: "101101110101101", l: "100100100100111", m: "101111111101101", n: "110101101101101", o: "010101101101010",
    p: "110101110100100", q: "010101101110011", r: "110101110101101", s: "011100010001110", t: "111010010010010",
    u: "101101101101111", v: "101101101101010", w: "101101111111101", x: "101101010101101", y: "101101010010010",
    z: "111001010100111", 0: "111101101101111", 1: "010110010010111", 2: "110001010100111", 3: "110001010001110",
    4: "101101111001001", 5: "111100110001110", 6: "011100111101111", 7: "111001010010010", 8: "111101111101111",
    9: "111101111001110", _: "000000000000111", "-": "000000111000000",
};
function text(img, str, x, y, col) {
    for (const ch of str.toLowerCase()) {
        const g = GLYPHS[ch];
        if (g) for (let i = 0; i < 15; i++) if (g[i] === "1") setPixel(img, x + (i % 3), y + Math.floor(i / 3), col);
        x += 4;
    }
}
const CW = 96;
const CH = 84;
function sheet(list, cols) {
    const img = filled(CW * cols, CH * Math.ceil(list.length / cols), [58, 60, 66, 255]);
    list.forEach((id, n) => {
        const x0 = (n % cols) * CW;
        const y0 = Math.floor(n / cols) * CH;
        const s = shown.get(id);
        if (s) over(img, isoCube(s.up, s.north, 2), x0 + 15, y0 + 2);
        const label = id.length > 44 ? id.slice(0, 43) + "-" : id;
        for (let r = 0; r * 22 < label.length; r++) text(img, label.slice(r * 22, r * 22 + 22), x0 + 3, y0 + 70 + r * 6, [235, 235, 235, 255]);
    });
    return img;
}
const order = [...DEFAULT_GEN_TYPES.filter(inCreative), ...DEFAULT_GEN_TYPES.filter((t) => !inCreative(t))].map((t) => t.id);
mkdirSync(ROOT + "tools/review", { recursive: true });
const PER = 130;
const pages = [];
for (let p = 0; p * PER < order.length; p++) {
    const name = `tools/review/vanilla_sheet${p ? `_${p + 1}` : ""}.png`;
    writeFileSync(ROOT + name, encodePNG(sheet(order.slice(p * PER, p * PER + PER), 13)));
    pages.push(name);
}

console.log(`\nverify_genblocks: ${DEFAULT_GEN_TYPES.length} gen types, ${texFiles.length} texture files, blocks ${Object.entries(renderCount).map(([k, n]) => `${n} ${k}`).join(", ")}, ${problems} problem(s). Sheet: ${pages.join(", ")}`);
process.exit(problems ? 1 : 0);
