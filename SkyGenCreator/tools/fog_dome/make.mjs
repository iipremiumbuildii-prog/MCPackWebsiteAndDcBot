// tools/fog_dome/make.mjs - writes every pack file of the Fog Dome (sg:fog_dome) and its wand
// (sg:fog_dome_wand). Idempotent; shared files (item_texture.json, en_US.lang, entity.material) get
// only their own entry added or updated, everything else in them is left exactly as it was.
//   node tools/fog_dome/make.mjs            everything
//   node tools/fog_dome/make.mjs --atlas    only the fog texture (while tuning fog.mjs)
//
// HOW THE SHELL IS DRAWN
//  - Model: a hollow UV sphere of 24 x 12 flat facets (shape.mjs), zero-depth planes only - there is
//    nothing inside it. Built at radius 16 blocks; the client scales the root bone by sg:radius / 16.
//  - Texture: the Demon King's smoke puff layered onto the sphere (fog.mjs): alpha = thickness, RGB =
//    the smoke's own shading (thick dark, wisps light, billows lit from above). 24 x 12 regions, one
//    per facet, so the fog never repeats round the dome.
//  - Colour: the render controller's overlay tint at palette.js TINT strength from sg:r/g/b - the
//    palette colour with the smoke's light and dark still in it; ignore_lighting like the boss's own
//    smoke particles.
//  - Material sg_fog_dome = vanilla entity_alphablend (soft alpha, no alpha test, the overlay tint)
//    plus DisableCulling and DisableDepthWrite (the same +states vanilla's breeze_wind uses), so the
//    shell reads from inside and outside and far walls blend through near ones. Every facet ALSO
//    carries both faces (inner + outer). With the material as written the two faces simply layer
//    (the fog is baked at the density two layers should give). FALLBACK, built in: if the game ever
//    ignored the extra states, culling would be back on and each side would still see exactly one
//    face (thinner fog, never an invisible dome), and the seam layout and draw order of shape.mjs
//    keep the seams closed with depth writes on too (one seam line at most, where the order wraps).
//    render.mjs draws that case as its last panel.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { blank, encodePNG, setPixel } from "../img.mjs";
import { setAtlasEntry } from "../merge_sorcery.mjs";
import { COLORS, DEFAULT_COLOR, DEFAULT_RADIUS, MAX_RADIUS, MIN_RADIUS, TINT } from "../../BP/scripts/fogdome/palette.js";
import { bakeAtlas } from "./fog.mjs";
import { R0_BLOCKS, geometry } from "./shape.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const BP = join(ROOT, "BP");
const RP = join(ROOT, "RP");

export const ENTITY_ID = "sg:fog_dome";
export const WAND_ID = "sg:fog_dome_wand";
export const MATERIAL = "sg_fog_dome";
export const TEXTURE = "textures/fog_dome/fog_dome";
export const ICON_KEY = "sg_fog_dome_wand";
export const ICON_PATH = "textures/items/fog_dome_wand";

function out(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    const text = typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + "\n";
    const same = existsSync(path) && Buffer.compare(readFileSync(path), Buffer.from(text)) === 0;
    if (!same) writeFileSync(path, text);
    console.log(`${same ? "same   " : "wrote  "} ${path.slice(ROOT.length + 1).replace(/\\/g, "/")}`);
}

// --- texture --------------------------------------------------------------------------------------
const { img, stats } = bakeAtlas(ROOT);
out(join(RP, "textures", "fog_dome", "fog_dome.png"), encodePNG(img));
console.log(`fog: gain ${stats.gain.toFixed(3)}, mean alpha per face ${stats.mean.toFixed(3)}, ${stats.puffs} puffs, alpha histogram % ${stats.histogram.join(" ")}, shade histogram (/32) % ${stats.shade.join(" ")}`);
if (process.argv.includes("--atlas")) process.exit(0);

// --- resource pack --------------------------------------------------------------------------------
// 576 generated cubes: written on one line (a quarter of the indented size; nobody edits it by hand).
out(join(RP, "models", "entity", "fog_dome.geo.json"), JSON.stringify(geometry()) + "\n");

const prop = (name) => `q.property('${name}')`;
out(join(RP, "entity", "fog_dome.entity.json"), {
    format_version: "1.10.0",
    "minecraft:client_entity": {
        description: {
            identifier: ENTITY_ID,
            materials: { default: MATERIAL },
            textures: { default: TEXTURE },
            geometry: { default: "geometry.sg_fog_dome" },
            animations: { shape: "animation.sg_fog_dome.shape" },
            scripts: { animate: ["shape"] },
            render_controllers: ["controller.render.sg_fog_dome"],
        },
    },
});

out(join(RP, "render_controllers", "fog_dome.render_controllers.json"), {
    format_version: "1.8.0",
    render_controllers: {
        "controller.render.sg_fog_dome": {
            geometry: "Geometry.default",
            materials: [{ "*": "Material.default" }],
            textures: ["Texture.default"],
            ignore_lighting: true,
            overlay_color: { r: `${prop("sg:r")} / 255`, g: `${prop("sg:g")} / 255`, b: `${prop("sg:b")} / 255`, a: String(TINT) },
            is_hurt_color: { r: 0, g: 0, b: 0, a: 0 },
            on_fire_color: { r: 0, g: 0, b: 0, a: 0 },
        },
    },
});

// The root bone: scaled to the dome's radius, and a slow turn (1.2 degrees a second, one turn every
// 6000 ticks) so the smoke drifts. The turn follows the level's own tick count (q.time_stamp, as
// vanilla's cod uses it), not the entity's age, so a dome that is reloaded does not jump back.
const TURN = "(math.mod(q.time_stamp, 6000) + q.frame_alpha) * 0.06";
out(join(RP, "animations", "fog_dome.animation.json"), {
    format_version: "1.8.0",
    animations: {
        "animation.sg_fog_dome.shape": {
            loop: true,
            bones: {
                root: {
                    scale: `math.clamp(${prop("sg:radius")}, ${MIN_RADIUS}, ${MAX_RADIUS}) / ${R0_BLOCKS}`,
                    rotation: [0, TURN, 0],
                },
            },
        },
    },
});

// Merge the material into the pack's entity.material, keeping every entry already there.
const materialFile = join(RP, "materials", "entity.material");
const materials = existsSync(materialFile) ? JSON.parse(readFileSync(materialFile, "utf8")) : { materials: { version: "1.0.0" } };
materials.materials[`${MATERIAL}:entity_alphablend`] = { "+states": ["DisableCulling", "DisableDepthWrite"] };
out(materialFile, JSON.stringify(materials, null, "\t") + "\n");

// --- behavior pack --------------------------------------------------------------------------------
const black = COLORS.find((c) => c.key === DEFAULT_COLOR).rgb;
const channel = (i) => ({ type: "int", range: [0, 255], default: black[i], client_sync: true });
out(join(BP, "entities", "fog_dome.json"), {
    format_version: "1.21.90",
    "minecraft:entity": {
        description: {
            identifier: ENTITY_ID,
            is_spawnable: false,
            is_summonable: true,
            is_experimental: false,
            properties: {
                "sg:radius": { type: "int", range: [MIN_RADIUS, MAX_RADIUS], default: DEFAULT_RADIUS, client_sync: true },
                "sg:r": channel(0),
                "sg:g": channel(1),
                "sg:b": channel(2),
            },
        },
        component_groups: { "sg:despawn": { "minecraft:instant_despawn": {} } },
        components: {
            "minecraft:type_family": { family: ["sg_fog_dome", "inanimate"] },
            "minecraft:collision_box": { width: 0.01, height: 0.01 },
            "minecraft:health": { value: 1, max: 1 },
            "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: "no" }] },
            "minecraft:fire_immune": {}, // never shows as burning (a dome centred in lava or fire)
            "minecraft:knockback_resistance": { value: 1 },
            "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
            "minecraft:physics": { has_gravity: false, has_collision: false },
            "minecraft:persistent": {},
        },
        events: { "sg:despawn": { add: { component_groups: ["sg:despawn"] } } },
    },
});

out(join(BP, "items", "fog_dome_wand.json"), {
    format_version: "1.21.40",
    "minecraft:item": {
        description: { identifier: WAND_ID, menu_category: { category: "items" } },
        components: {
            "minecraft:icon": { textures: { default: ICON_KEY } },
            "minecraft:display_name": { value: "§5Fog Dome Wand" },
            "minecraft:max_stack_size": 1,
            "minecraft:hand_equipped": true,
            "minecraft:can_destroy_in_creative": false,
        },
    },
});

// --- the wand's icon: a dark staff holding a ball of the boss's smoke -----------------------------
function icon() {
    const im = blank(16, 16);
    const put = (x, y, rgb, a = 255) => x >= 0 && y >= 0 && x < 16 && y < 16 && setPixel(im, x, y, [...rgb, a]);
    const staff = [46, 36, 58];
    const staffLit = [92, 74, 112];
    for (let i = 0; i < 8; i++) {
        put(2 + i, 14 - i, staffLit);
        put(3 + i, 14 - i, staff);
        put(3 + i, 15 - i, [24, 18, 30]);
    }
    // the smoke ball, drawn by hand: O outline, d dark smoke, m purple glow, w / L grey wisps
    const ball = [
        "...OOO...",
        "..OdwwO..",
        ".OdmdLwO.",
        "OdwwdmddO",
        "OdmLwdmdO",
        "OddmdwwdO",
        ".OddmddO.",
        "..OdddO..",
        "...OOO...",
    ];
    const ink = { O: [20, 12, 28], d: [36, 24, 48], m: [74, 44, 106], w: [138, 132, 150], L: [196, 192, 204] };
    ball.forEach((row, y) => [...row].forEach((ch, x) => ink[ch] && put(7 + x, y, ink[ch])));
    for (const [x, y, a] of [[6, 1, 120], [5, 3, 70], [15, 1, 110], [14, 9, 90]]) put(x, y, [149, 149, 156], a); // loose smoke
    return im;
}
out(join(RP, `${ICON_PATH}.png`), encodePNG(icon()));

const atlasFile = join(RP, "textures", "item_texture.json");
out(atlasFile, setAtlasEntry(readFileSync(atlasFile, "utf8"), ICON_KEY, ICON_PATH));

// en_US.lang: the entity's name, kept above the gen block section (tools/make_genblocks.mjs owns that).
function setLang(text, key, value) {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/);
    const i = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (i >= 0) {
        lines[i] = `${key}=${value}`;
        return lines.join(eol);
    }
    const at = lines.findIndex((l) => l.startsWith("## BEGIN genblocks"));
    lines.splice(at >= 0 ? at : lines.length, 0, `${key}=${value}`);
    return lines.join(eol);
}
const langFile = join(RP, "texts", "en_US.lang");
out(langFile, setLang(readFileSync(langFile, "utf8"), `entity.${ENTITY_ID}.name`, "Fog Dome"));
