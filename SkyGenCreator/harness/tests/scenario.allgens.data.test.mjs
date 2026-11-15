// EVERY default gen, part 1 of 3: the roster data, the art and the economy (no world play here - see
// scenario.allgens.play / .shop). Each check loops over every entry of DEFAULT_GEN_TYPES and fails
// ONCE with every failing gen id grouped by reason (allgens_lib.mjs Fails). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.allgens.data.test.mjs
// Inputs: gens/defaults.js (roster: `usg`, `legacy`, `rung`, `hardness`), gens/drops.js GEN_DROPS,
// tools/usg/catalog_*.json (the 425 USG gens), BP/blocks/genblocks/<id>.json, RP terrain_texture.json,
// RP/texts/en_US.lang, eco/prices.js, tools/out_ladder.json (roster's own ladder, cross-checked only).
// NOT covered: how a texture LOOKS (only that it resolves, decodes at 16x16 and is drawn the way its alpha
// needs; tools/verify_genblocks.mjs checks each face is its vanilla texture), RP/blocks.json sounds.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { decodePNG } from "../../tools/img.mjs";
import { Fails, ORE_MINERALS, PACK_BLOCKS, PACK_ITEMS, at, cents, isBlockId, isItemId, loadCatalog, loadDropRules, loadLadder, readJson, withNs } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { RARITIES } = await import("../../BP/scripts/gens/rarity.js");
const { dropRuleOf } = await import("../../BP/scripts/gens/genloot.js");
const { toolFor } = await import("../../BP/scripts/gens/tools.js");
const { getPrice } = await import("../../BP/scripts/eco/prices.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

const GENS = DEFAULT_GEN_TYPES;
const type = (id) => registry.getGenType(id);
const isLegacy = (g) => g.legacy === true;
const USG = GENS.filter((g) => !isLegacy(g));
const RULES = await loadDropRules();
const { files: CATALOG_FILES, entries: CATALOG } = loadCatalog();
console.log(`# roster: ${GENS.length} gens (${USG.length} non-legacy, ${GENS.length - USG.length} legacy); catalog files: ${CATALOG_FILES.join(", ") || "none yet"} (${CATALOG.length} entries); gens/drops.js: ${RULES ? `${Object.keys(RULES).length} rules` : "missing"}`);

// --- 1. data -------------------------------------------------------------------------------------------

test("data: every gen has a unique id, a name, a rarity, a real block and product, and an egg that knows it", () => {
    const f = new Fails("data");
    const seen = new Set();
    const soldNames = new Map();
    for (const g of GENS) {
        if (typeof g.id !== "string" || !/^[a-z0-9_]+$/.test(g.id)) f.add(g.id, "id is not a-z0-9_");
        else if (g.id.length > 47) f.add(g.id, "id too long for the egg's hidden lore line (47 max)");
        if (seen.has(g.id)) f.add(g.id, "duplicate id");
        seen.add(g.id);
        if (typeof g.name !== "string" || !g.name.trim()) f.add(g.id, "no name");
        if (!RARITIES.some((r) => r.id === g.rarity)) f.add(g.id, "unknown rarity", g.rarity);
        if (!isBlockId(g.block)) f.add(g.id, "block is not a vanilla or pack block", g.block);
        const t = type(g.id);
        if (!t) {
            f.add(g.id, "registry does not resolve it");
            continue;
        }
        if (!isItemId(t.product)) f.add(g.id, "product is not a vanilla or pack item", t.product);
        if (g.next && !GENS.some((x) => x.id === g.next)) f.add(g.id, "its next (the gen it is priced like) does not exist", g.next);
        try {
            const egg = registry.makeGenEgg(g.id, 1);
            if (registry.eggTypeOf(egg) !== g.id) f.add(g.id, "its egg reads back as another type", registry.eggTypeOf(egg));
        } catch (e) {
            f.add(g.id, "no egg can be made", e.message);
        }
        if (t.price > 0 && t.enabled) {
            if (soldNames.has(t.name)) f.add(g.id, "shares its shop name with another sold gen", `${t.name} = ${soldNames.get(t.name)}`);
            else soldNames.set(t.name, g.id);
        }
    }
    f.assert();
});

test("data: the 425 USG gens are ALL in the roster (by `usg`: sold, or hidden as unobtainable), none missing, none extra; legacy gens are flagged and not sold", () => {
    const f = new Fails("usg roster");
    assert.ok(CATALOG.length > 0, "tools/usg/catalog_*.json does not exist yet (usg-catalog-a / usg-catalog-b)");
    const catalog = new Map();
    for (const e of CATALOG) {
        if (typeof e.usg !== "string" || !e.usg.includes(":")) f.add(e.fn ?? "?", "catalog entry without a namespaced usg id", e.file);
        else if (catalog.has(e.usg)) f.add(e.usg, "listed twice in the catalog", `${catalog.get(e.usg).file} + ${e.file}`);
        else catalog.set(e.usg, e);
    }
    const byUsg = new Map();
    for (const g of GENS) {
        if (isLegacy(g)) {
            if (g.price > 0) f.add(g.id, "legacy gen is still for sale (price must be 0)", g.price);
            // a hidden pack gen (unobtainable in survival) keeps its usg id and counts as linked
            if (g.usg && g.unobtainable !== true) f.add(g.id, "legacy gen also carries a usg id", g.usg);
            else if (g.usg) byUsg.set(g.usg, g.id);
            continue;
        }
        if (!g.usg) {
            f.add(g.id, "neither `usg` nor `legacy: true` (an extra gen)");
            continue;
        }
        if (!catalog.has(g.usg)) f.add(g.id, "usg id not in the catalog", g.usg);
        if (byUsg.has(g.usg)) f.add(g.id, "two gens for one USG gen", `${g.usg} = ${byUsg.get(g.usg)}`);
        else byUsg.set(g.usg, g.id);
        if (!(g.price > 0)) f.add(g.id, "USG gen is not for sale (price 0)");
    }
    for (const usg of catalog.keys()) if (!byUsg.has(usg)) f.add(usg, "USG gen MISSING from the roster");
    // The catalog's own item: what the USG gen makes. A different product is allowed only with a reason
    // (the roster owns that choice), so it is listed as a note, not a failure.
    const differs = [];
    for (const g of USG) {
        const e = catalog.get(g.usg);
        if (e?.item && withNs(e.item) !== type(g.id)?.product) differs.push(`${g.id} (${e.item} -> ${type(g.id)?.product})`);
    }
    if (differs.length) f.note(`${differs.length} gen(s) make something other than the catalog's item: ${differs.join(", ")}`);
    console.log(`# catalog ${catalog.size} USG gens, roster links ${byUsg.size}`);
    if (catalog.size !== 425) f.add("catalog", "catalog does not hold 425 USG gens", catalog.size);
    f.assert();
});

test("data: every gen breaks into its OWN product (gens/drops.js): rule matches block and product, fortune only for ore minerals, no silk", () => {
    const f = new Fails("drops");
    assert.ok(RULES, "BP/scripts/gens/drops.js does not exist yet (roster)");
    const products = new Map();
    const ranges = [];
    for (const g of GENS) {
        const t = type(g.id);
        if (!t) continue;
        const rule = RULES[g.id];
        if (rule) {
            if (withNs(rule.block) !== t.block) f.add(g.id, "rule's block is not the gen's block (the game would ignore the rule)", `${rule.block} vs ${t.block}`);
            if (withNs(rule.item) !== t.product) f.add(g.id, "rule's item is not the gen's product (Auto Miner banks something else)", `${rule.item} vs ${t.product}`);
            if (!Number.isInteger(rule.min) || !Number.isInteger(rule.max) || rule.min < 1 || rule.max < rule.min) f.add(g.id, "bad count range", `${rule.min}..${rule.max}`);
            if ("silk" in rule) f.add(g.id, "silk-touch special case (not wanted)", rule.silk);
            if (rule.fortune && !(ORE_MINERALS.has(withNs(rule.item)) && /ore|debris/.test(t.block))) f.add(g.id, "Fortune on a product that is not an ore mineral", `${rule.fortune} on ${rule.item}`);
            if (!rule.fortune && rule.min !== rule.max) ranges.push(`${g.id} ${rule.min}..${rule.max}`);
            // genloot.js is what the game runs: it must actually read this table.
            const live = dropRuleOf(t);
            if (withNs(live?.item) !== withNs(rule.item) || live?.min !== rule.min || live?.max !== rule.max) {
                f.add(g.id, "genloot.js dropRuleOf() does not use gens/drops.js", `${live?.item} ${live?.min}..${live?.max}`);
            }
        }
        const product = rule ? withNs(rule.item) : t.product;
        if (!products.has(product)) products.set(product, []);
        products.get(product).push(g.id);
    }
    // The lead: a few USG gens can only give the same item as another (slab / double slab, daylight
    // sensor / inverted, dead bush / dead shrub, the two banners, still / flowing buckets). Shared items
    // are listed for review; a LEGACY gen sharing a USG gen's item is a failure (it is hidden anyway).
    const shared = [...products].filter(([, ids]) => ids.length > 1);
    if (shared.length) f.note(`items given by more than one gen (review against the lead's list): ${shared.map(([p, ids]) => `${p} <- ${ids.join("+")}`).join("; ")}`);
    // The one documented exception: the legacy Crying Obsidian gen keeps its own item, which is also
    // the (USG) Nether Portal gen's product - accepted by the lead (roster's note to QA).
    const ACCEPTED = new Set(["crying_obsidian"]);
    for (const [p, ids] of shared) {
        const legacy = ids.filter((id) => GENS.find((g) => g.id === id)?.legacy === true && GENS.find((g) => g.id === id)?.unobtainable !== true && !ACCEPTED.has(id));
        if (legacy.length && legacy.length < ids.length) for (const id of legacy) f.add(id, "legacy gen gives the same item as a USG gen", p);
    }
    if (ranges.length) f.note(`count ranges without Fortune (allowed, listed for review): ${ranges.join(", ")}`);
    f.assert();
});

// --- 2. art ----------------------------------------------------------------------------------------------

const TERRAIN = existsSync(at("RP", "textures", "terrain_texture.json")) ? readJson(at("RP", "textures", "terrain_texture.json")).texture_data ?? {} : {};
const GEOMETRIES = new Set();
for (const ent of existsSync(at("RP", "models")) ? readdirSync(at("RP", "models"), { withFileTypes: true, recursive: true }) : []) {
    if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
    try {
        for (const geo of readJson(path.join(ent.parentPath ?? ent.path, ent.name))["minecraft:geometry"] ?? []) GEOMETRIES.add(geo?.description?.identifier);
    } catch {
        // guard.mjs reports malformed JSON
    }
}
const pngCache = new Map();
// -> { problem?, see?: "clear" | "holes" | "partial" } for one texture path (without .png): "clear" = no
// pixel shows, "holes" = only fully clear or fully solid pixels (a door, a flower), "partial" = some pixels
// partly see-through (stained glass, ice)
function png(texPath) {
    if (pngCache.has(texPath)) return pngCache.get(texPath);
    const file = at("RP", `${texPath}.png`);
    const out = {};
    if (!existsSync(file)) out.problem = existsSync(at("RP", `${texPath}.tga`)) ? "only a .tga" : "no such PNG";
    else {
        try {
            const img = decodePNG(readFileSync(file));
            if (img.w !== 16 || img.h !== 16) out.problem = `${img.w}x${img.h}, not 16x16`;
            let clear = 0;
            let partial = 0;
            for (let i = 3; i < img.px.length; i += 4) {
                if (img.px[i] === 0) clear++;
                else if (img.px[i] < 255) partial++;
            }
            if (clear === img.w * img.h) out.see = "clear";
            else if (partial) out.see = "partial";
            else if (clear) out.see = "holes";
        } catch (e) {
            out.problem = `does not decode (${e.message})`;
        }
    }
    pngCache.set(texPath, out);
    return out;
}
function texturePaths(entry) {
    const t = entry?.textures;
    const list = Array.isArray(t) ? t : [t];
    return list.map((x) => (typeof x === "string" ? x : x?.path)).filter(Boolean);
}
function genBlockJson(id) {
    const file = at("BP", "blocks", "genblocks", `${id}.json`);
    if (!existsSync(file)) return { file };
    try {
        return { file, json: readJson(file)["minecraft:block"] };
    } catch (e) {
        return { file, error: e.message };
    }
}

test("art: every gen stands as its own block sg:genblock_<id>, defined in BP/blocks/genblocks/<id>.json with an empty loot table", () => {
    const f = new Fails("gen blocks");
    for (const g of GENS) {
        const want = `sg:genblock_${g.id}`;
        const placed = registry.placedBlockOf(type(g.id));
        if (placed !== want) f.add(g.id, "placedBlockOf() is not its gen block", placed);
        const { file, json, error } = genBlockJson(g.id);
        if (error) f.add(g.id, "block JSON does not parse", error);
        else if (!json) f.add(g.id, "no BP/blocks/genblocks/<id>.json");
        else {
            if (json.description?.identifier !== want) f.add(g.id, "block JSON identifier is wrong", json.description?.identifier);
            if (!PACK_BLOCKS.has(want)) f.add(g.id, "the game does not know the block (mock scan)", path.basename(file));
            // A custom block drops ITSELF unless told otherwise: that would be a second, free drop.
            const loot = json.components?.["minecraft:loot"];
            const lootFile = loot ? at("BP", loot) : undefined;
            if (!loot) f.add(g.id, "no minecraft:loot (the block would drop itself as well)");
            else if (!existsSync(lootFile)) f.add(g.id, "loot table file missing", loot);
            else if ((readJson(lootFile).pools ?? []).some((p) => (p.entries ?? []).some((e) => e.type === "item"))) f.add(g.id, "loot table is not empty", loot);
        }
    }
    f.assert();
});

test("art: every gen block's textures resolve in terrain_texture.json to a PNG that decodes at 16x16", () => {
    const f = new Fails("textures");
    const looks = new Map(); // gen id -> ["face:texture path"]
    assert.ok(Object.keys(TERRAIN).length, "RP/textures/terrain_texture.json has no texture_data");
    for (const g of GENS) {
        const { json } = genBlockJson(g.id);
        if (!json) {
            f.add(g.id, "no gen block JSON to read textures from");
            continue;
        }
        const inst = json.components?.["minecraft:material_instances"];
        if (!inst || !Object.keys(inst).length) {
            f.add(g.id, "no material_instances");
            continue;
        }
        if (!inst["*"]) f.add(g.id, 'no "*" material instance (faces without one render as missing)');
        // A custom model must exist in the RP, or the block renders as nothing.
        const geo = json.components?.["minecraft:geometry"];
        const geoId = typeof geo === "string" ? geo : geo?.identifier;
        if (geoId && !/^minecraft:geometry\.full_block$/.test(geoId) && !GEOMETRIES.has(geoId)) f.add(g.id, "geometry not in RP/models", geoId);
        const needs = [];
        for (const [face, value] of Object.entries(inst)) {
            if (typeof value === "string") {
                if (!inst[value]) f.add(g.id, "face points at an instance that does not exist", `${face} -> ${value}`);
                continue;
            }
            const key = value?.texture;
            if (!key) f.add(g.id, "material instance without a texture", face);
            else if (!TERRAIN[key]) f.add(g.id, "texture key not in terrain_texture.json", key);
            else {
                const paths = texturePaths(TERRAIN[key]);
                if (!paths.length) f.add(g.id, "terrain_texture entry has no path", key);
                for (const p of paths) {
                    const { problem, see } = png(p);
                    if (problem) f.add(g.id, `texture ${problem}`, `${key} -> ${p}`);
                    else if (see === "clear") f.add(g.id, "texture is fully transparent (the face shows nothing)", `${face}: ${p}`);
                    // what the face's alpha needs: partly see-through (ice, stained glass) blend, cut-out (doors,
                    // leaves, flowers) alpha_test, solid opaque
                    else needs.push(see === "partial" ? "blend" : see === "holes" ? "alpha_test" : "opaque");
                    looks.set(g.id, [...(looks.get(g.id) ?? []), `${face}:${p}`]);
                }
            }
        }
        // One render_method for the whole block (Bedrock may mis-render mixed ones): the most permissive its
        // faces need. An opaque method would draw see-through pixels with their raw colour (black / white).
        const need = ["blend", "alpha_test", "opaque"].find((m) => needs.includes(m)) ?? "opaque";
        const methods = [...new Set(Object.values(inst).filter((x) => typeof x === "object").map((x) => x.render_method ?? "opaque"))];
        if (methods.length > 1) f.add(g.id, "faces use different render_methods", methods.join(", "));
        else if (methods[0] !== need) f.add(g.id, `render_method ${methods[0]}, its faces need ${need}`);
    }
    const same = new Map();
    for (const [id, faces] of looks) {
        const sig = faces.sort().join("|");
        same.set(sig, [...(same.get(sig) ?? []), id]);
    }
    const twins = [...same.values()].filter((ids) => ids.length > 1);
    if (twins.length) f.note(`gens that look exactly alike (same textures on every face): ${twins.map((ids) => ids.join("=")).join(", ")}`);
    f.assert();
});

// Every gen's egg IS its own gen block's item (gens/eggs.js): in the hotbar it shows its vanilla block's
// look - the block's own textures, checked above. The gen block item also needs no lore to
// be an egg (the creative menu hands it out bare). Should an egg ever be a pack ITEM instead (the generic
// sg:gen_custom), that item's icon must resolve, or it shows as a purple-black square in the inventory.
test("art: every gen's egg is its own gen block item sg:genblock_<id>, which is an egg even with no lore", () => {
    const f = new Fails("egg icons");
    const itemTex = existsSync(at("RP", "textures", "item_texture.json")) ? readJson(at("RP", "textures", "item_texture.json")).texture_data ?? {} : {};
    const counts = {};
    for (const g of GENS) {
        let itemId;
        try {
            itemId = registry.makeGenEgg(g.id, 1).typeId;
        } catch {
            continue; // reported by the data check
        }
        const kind = PACK_BLOCKS.has(itemId) ? "gen block" : itemId.startsWith("sg:") ? itemId : "vanilla item";
        counts[kind] = (counts[kind] ?? 0) + 1;
        const own = `sg:genblock_${g.id}`;
        if (itemId !== own) f.add(g.id, "the egg is not the gen's own gen block item", itemId);
        if (registry.eggTypeOf(new ItemStack(own, 1)) !== g.id) f.add(g.id, "a bare gen block item (creative menu) is not read as an egg of it", registry.eggTypeOf(new ItemStack(own, 1)));
        if (PACK_BLOCKS.has(itemId) || !itemId.startsWith("sg:")) continue; // a block renders its own faces; a vanilla item has its icon
        const file = PACK_ITEMS.get(itemId);
        if (!file) {
            f.add(g.id, "egg item not defined in BP/items", itemId);
            continue;
        }
        const icon = readJson(file)["minecraft:item"]?.components?.["minecraft:icon"];
        const key = typeof icon === "string" ? icon : (icon?.textures?.default ?? icon?.texture);
        const paths = key && itemTex[key] ? texturePaths(itemTex[key]) : [];
        if (!paths.length) f.add(g.id, "egg item icon not in item_texture.json", `${itemId}: ${key}`);
        for (const p of paths) if (png(p).problem && png(p).problem.includes("PNG")) f.add(g.id, `egg icon ${png(p).problem}`, p);
    }
    console.log(`# egg items: ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ")}`);
    f.assert();
});

test("art: every gen block mines at its tool's speed (the block carries the tool's destructible tag)", () => {
    const f = new Fails("tool tags");
    for (const g of GENS) {
        const need = toolFor(g.block);
        const { json } = genBlockJson(g.id);
        if (!json || !need || need.kind === "shears") continue;
        const tag = `tag:minecraft:is_${need.kind}_item_destructible`;
        if (!json.components?.[tag]) f.add(g.id, `missing ${tag} (a ${need.kind} would mine it at hand speed)`);
        if (!(json.components?.["minecraft:destructible_by_mining"]?.seconds_to_destroy > 0)) f.add(g.id, "no destructible_by_mining time");
    }
    f.assert();
});

// The hover name is the FULL vanilla name (the roster's fullName) when `name` had to be shortened to 24 characters.
test('art: RP/texts/en_US.lang names every gen block "tile.sg:genblock_<id>.name=<Full Name> Generator"', () => {
    const f = new Fails("lang");
    const lang = new Map();
    for (const line of readFileSync(at("RP", "texts", "en_US.lang"), "utf8").split(/\r?\n/)) {
        const m = /^([^#=\s][^=]*)=(.*)$/.exec(line);
        if (!m) continue;
        const key = m[1].trim();
        const value = m[2].replace(/\t*#.*$/, "").trimEnd();
        if (lang.has(key) && key.includes("genblock")) f.add(key, "lang key written twice");
        lang.set(key, value);
    }
    for (const g of GENS) {
        const key = `tile.sg:genblock_${g.id}.name`;
        const want = `${type(g.id)?.fullName ?? type(g.id)?.name} Generator`;
        if (!lang.has(key)) f.add(g.id, "no lang line");
        else if (lang.get(key) !== want) f.add(g.id, "lang name differs", `"${lang.get(key)}" vs "${want}"`);
    }
    f.assert();
});

// --- 5. economy ----------------------------------------------------------------------------------------------

test("economy: every gen's product sells (price > 0, at most 2 decimals); every egg price has at most 2 decimals", () => {
    const f = new Fails("sell prices");
    for (const g of GENS) {
        const t = type(g.id);
        const p = getPrice(t.product);
        if (!(p > 0) && g.unobtainable === true) continue; // bedrock & co. do not sell (scenario.unobtainable)
        if (!(p > 0)) f.add(g.id, "product has no sell price (nothing to sell, Claim Storage pays items)", t.product);
        else if (!cents(p)) f.add(g.id, "sell price has more than 2 decimals", p);
        if (!cents(t.price)) f.add(g.id, "egg price has more than 2 decimals", t.price);
    }
    f.assert();
});

const byRung = () => [...USG].sort((a, b) => a.rung - b.rung);
// What one break of a gen is worth: the product's sell price x the drop count (the middle of a
// Fortune-free range; 1 for most gens). The roster exports the same number as `valuePerBreak`.
function perBreak(g) {
    const t = type(g.id);
    const rule = RULES?.[g.id];
    const E = rule ? (rule.min + rule.max) / 2 : Math.max(1, Math.floor(t.productAmount ?? 1));
    return getPrice(t.product) * E;
}

test("economy: along the USG ladder (rung order) value per break goes up STRICTLY from about $0.07; different items never share a sell price", () => {
    const f = new Fails("price ladder");
    const rungs = new Set();
    for (const g of USG) {
        if (!Number.isInteger(g.rung) || g.rung < 0) f.add(g.id, "no integer `rung`", g.rung);
        else if (rungs.has(g.rung)) f.add(g.id, "rung shared with another gen", g.rung);
        rungs.add(g.rung);
    }
    // the hidden (unobtainable) pack gens keep their rungs: sold + hidden = 0..N-1
    for (const g of GENS.filter((x) => x.unobtainable === true && Number.isInteger(x.rung))) rungs.add(g.rung);
    for (let r = 0; r < rungs.size; r++) if (!rungs.has(r)) f.add(`rung ${r}`, "gap in the rungs (0..N-1)");
    const ladder = byRung();
    let prev;
    for (const g of ladder) {
        const v = perBreak(g);
        if (typeof g.valuePerBreak !== "number") f.add(g.id, "no exported `valuePerBreak`");
        else if (Math.abs(g.valuePerBreak - v) > 1e-6) f.add(g.id, "exported valuePerBreak is not price x drop count", `${g.valuePerBreak} vs ${v}`);
        if (prev && !(v > prev.v + 1e-9)) f.add(g.id, "value per break not above the rung below", `$${v} <= ${prev.id} $${prev.v}`);
        prev = { id: g.id, v };
    }
    // Different items, different prices ("don't have a bunch of $1 and a bunch of $2"). The same item
    // given by two gens (the lead's list) is one price, not a clash.
    const byPrice = new Map();
    for (const g of USG) {
        const item = type(g.id).product;
        const p = getPrice(item);
        const other = byPrice.get(p);
        if (other && other.item !== item) f.add(g.id, "sell price equal to a different item's", `${item} $${p} = ${other.item} (${other.id})`);
        else if (!other) byPrice.set(p, { item, id: g.id });
    }
    const values = ladder.map(perBreak);
    console.log(`# value per break: ${values.slice(0, 12).map((p) => `$${+p.toFixed(4)}`).join(" ")} ... $${values.at(-1)} (${values.length} rungs)`);
    if (!(values[0] >= 0.05 && values[0] <= 0.09)) f.add(ladder[0]?.id ?? "rung 0", "first rung is not worth about $0.07 a break", values[0]);
    f.assert();
});

// The roster's model (its message to QA): v = price(product) x E, E = (min+max)/2 of GEN_DROPS[id] (1
// without a rule), hf = max(1, 0.11 x hardness), u = v / hf dollars per second of mining. For rung >= 1
// the egg costs B = price / u(rung below) seconds of mining: 600..1200 (10-20 minutes). v and u go up too.
test("economy: every egg costs 10-20 minutes of mining the gen one rung below; value per mining-second goes up", () => {
    const f = new Fails("egg ladder");
    const model = new Map();
    for (const g of USG) {
        if (!(typeof g.hardness === "number" && g.hardness >= 0)) f.add(g.id, "no numeric `hardness`", g.hardness);
        const hf = Math.max(1, 0.11 * (Number(g.hardness) || 0));
        const v = perBreak(g);
        model.set(g.id, { v, u: v / hf, price: type(g.id).price });
    }
    const ladder = byRung();
    for (let i = 1; i < ladder.length; i++) {
        const g = ladder[i];
        const below = model.get(ladder[i - 1].id);
        const me = model.get(g.id);
        const B = me.price / below.u;
        // over hidden (unobtainable) rungs the step is longer: at least 10 min, at most 25
        const hidden = g.rung - ladder[i - 1].rung > 1;
        if (!(B >= 600 - 1e-6 && B <= (hidden ? 1500 : 1200) + 1e-6)) f.add(g.id, "egg is not 10-20 min of mining the rung below", `${(B / 60).toFixed(1)} min: $${me.price} / $${below.u.toFixed(4)}/s`);
        if (!(me.u > below.u)) f.add(g.id, "value per mining-second not above the rung below", `${me.u.toFixed(4)} <= ${below.u.toFixed(4)}`);
    }
    // tools/out_ladder.json is the roster's own printout of the same model; a stale one is only noted.
    const out = loadLadder();
    if (out) {
        const stale = out.filter((row, i) => row.id !== ladder[i]?.id || Math.abs(row.price - (type(row.id)?.price ?? NaN)) > 1e-6);
        if (stale.length || out.length !== ladder.length) f.note(`tools/out_ladder.json differs from defaults.js in ${stale.length} row(s) (${out.length} rows vs ${ladder.length} rungs) - regenerate it`);
    } else f.note("tools/out_ladder.json not written yet");
    f.assert();
});

await run();
