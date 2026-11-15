// Generates every data/resource file that is derived from the gen-type table, so ids can never
// drift: BP/items, the hologram entity (BP + RP), item textures, item_texture.json, lang files and
// pack icons. Idempotent: node tools/make_assets.mjs
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { DEFAULT_GEN_TYPES } from "../BP/scripts/gens/defaults.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BP = join(ROOT, "BP");
const RP = join(ROOT, "RP");

function out(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + "\n");
}

// ------------------------------------------------------------------------------------------ PNG

function png(w, h, rgba) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body) >>> 0);
        return Buffer.concat([len, body, crc]);
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w, 0);
    head.writeUInt32BE(h, 4);
    head.set([8, 6, 0, 0, 0], 8);
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", head),
        chunk("IDAT", deflateSync(raw, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

class Img {
    constructor(w, h) {
        this.w = w;
        this.h = h;
        this.px = Buffer.alloc(w * h * 4);
    }
    set(x, y, [r, g, b], a = 255) {
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
        this.px.set([r, g, b, a], (y * this.w + x) * 4);
    }
    get(x, y) {
        const i = (y * this.w + x) * 4;
        return [this.px[i], this.px[i + 1], this.px[i + 2], this.px[i + 3]];
    }
    filled(x, y) {
        return x >= 0 && y >= 0 && x < this.w && y < this.h && this.px[(y * this.w + x) * 4 + 3] > 0;
    }
    // nearest-neighbour blit of another image, scaled
    blit(src, ox, oy, scale = 1) {
        for (let y = 0; y < src.h * scale; y++) {
            for (let x = 0; x < src.w * scale; x++) {
                const [r, g, b, a] = src.get(Math.floor(x / scale), Math.floor(y / scale));
                if (a) this.set(ox + x, oy + y, [r, g, b], a);
            }
        }
    }
    png() {
        return png(this.w, this.h, this.px);
    }
}

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const shade = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)))));

// Hand-drawn pixel art: one string per row, one character per pixel, "." = transparent.
function pixelArt(rows, palette) {
    const img = new Img(rows[0].length, rows.length);
    rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && img.set(x, y, hex(palette[ch]))));
    return img;
}

// The menu item: a chicken, from the owner's reference picture (orange hen facing right, red comb,
// yellow beak and feet, dark brown outline, fanned tail on the left).
const CHICKEN = [
    ".........Rr.....",
    "........RRrR....",
    "........OBBBO...",
    ".......OBBEBBY..",
    "..OO...OBBBBOYY.",
    ".OLBO..OBBBBO...",
    ".OLLBO.OBLBBO...",
    "OBLLBBOBLLBBBO..",
    "OBBLBBBBLLBBBO..",
    "OBDWWWBBBLLBBO..",
    ".ODBWWWWBBBBDO..",
    ".OBDDWWBBBBDDO..",
    "..OBDDDDDDDDO...",
    "...OODDDDDOO....",
    ".....OYOOYO.....",
    ".....YY..YY.....",
];
const CHICKEN_COLORS = { O: "#4a2112", B: "#e39a45", L: "#f2bb6b", D: "#c0712f", W: "#9c5424", R: "#d9281c", r: "#ff6a2a", Y: "#f7c51e", E: "#2a1008" };

// Darken the rim of whatever has been drawn so far.
function outline(img, amount = -0.5) {
    const edge = [];
    for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
            if (!img.filled(x, y)) continue;
            if (!img.filled(x - 1, y) || !img.filled(x + 1, y) || !img.filled(x, y - 1) || !img.filled(x, y + 1)) edge.push([x, y]);
        }
    }
    for (const [x, y] of edge) img.set(x, y, shade(img.get(x, y).slice(0, 3), amount));
}

// ----------------------------------------------------------------------------------------- eggs

const EGG = [
    "................",
    "......####......",
    ".....######.....",
    "....########....",
    "....########....",
    "...##########...",
    "...##########...",
    "..############..",
    "..############..",
    "..############..",
    "..############..",
    "..############..",
    "...##########...",
    "....########....",
    ".....######.....",
    "................",
];
const SPOTS = [[6, 3], [7, 3], [9, 5], [10, 5], [10, 6], [5, 6], [4, 8], [5, 8], [5, 9], [8, 8], [9, 8], [8, 9], [11, 9], [12, 9], [11, 10], [6, 11], [7, 12], [10, 12], [11, 12], [8, 13]];
const ARROW = [[7, 4], [8, 4], [7, 5], [8, 5], [7, 6], [8, 6], [7, 7], [8, 7], [7, 8], [8, 8], [5, 9], [6, 9], [7, 9], [8, 9], [9, 9], [10, 9], [6, 10], [7, 10], [8, 10], [9, 10], [7, 11], [8, 11]];

function egg(shell, spots, dropper) {
    const img = new Img(16, 16);
    const marks = new Set((dropper ? ARROW : SPOTS).map(([x, y]) => `${x},${y}`));
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            if (EGG[y][x] !== "#") continue;
            // light from the top-left: -0.22 .. +0.2 across the diagonal
            const light = 0.2 - ((x - 2) + (y - 1)) * 0.0175;
            // the dropper arrow must contrast with the shell: dark on light shells, light on dark ones
            const luma = 0.3 * shell[0] + 0.59 * shell[1] + 0.11 * shell[2];
            const base = marks.has(`${x},${y}`) ? (dropper ? shade(shell, luma > 140 ? -0.55 : 0.7) : spots) : shell;
            img.set(x, y, shade(base, light));
        }
    }
    outline(img, -0.55);
    img.set(5, 3, shade(shell, 0.6)); // specular dot
    img.set(5, 4, shade(shell, 0.45));
    return img;
}

// ---------------------------------------------------------------------------------------- tools

function rod(stick, gem, { length = 9, head = "gem" } = {}) {
    const img = new Img(16, 16);
    for (let i = 0; i < length; i++) {
        const x = 1 + i;
        const y = 14 - i;
        img.set(x, y, shade(stick, 0.25));
        img.set(x + 1, y, stick);
        img.set(x + 1, y + 1, shade(stick, -0.35));
    }
    const hx = 1 + length;
    const hy = 14 - length;
    if (head === "gem") {
        for (let y = -3; y <= 1; y++) {
            for (let x = -1; x <= 3; x++) {
                const corner = (x === -1 || x === 3) && (y === -3 || y === 1);
                if (!corner) img.set(hx + x, hy + y, shade(gem, 0.1 - (x + y + 4) * 0.07));
            }
        }
        outline(img, -0.5);
        img.set(hx, hy - 2, shade(gem, 0.75));
        img.set(hx + 1, hy - 2, shade(gem, 0.5));
    } else {
        // paintbrush: metal ferrule then a teardrop of bristles loaded with paint
        img.set(hx, hy, [170, 170, 178]);
        img.set(hx + 1, hy, [120, 120, 130]);
        img.set(hx + 1, hy - 1, [170, 170, 178]);
        for (const [x, y, f] of [[1, -2, 0.2], [2, -2, 0], [2, -1, -0.15], [2, -3, 0.1], [3, -3, -0.05], [3, -2, -0.2], [3, -4, 0.15], [4, -4, -0.1], [4, -3, -0.25], [4, -5, 0]]) {
            img.set(hx + x, hy + y, shade(gem, f));
        }
        outline(img, -0.45);
    }
    return img;
}

function star(core, glow) {
    const img = new Img(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = Math.abs(x - 7.5);
            const dy = Math.abs(y - 7.5);
            const arm = (dx < 1 && dy < 7) || (dy < 1 && dx < 7);
            const diag = dx + dy < 4.2 || (Math.abs(dx - dy) < 0.6 && dx < 4.5);
            if (!arm && !diag) continue;
            const d = Math.hypot(dx, dy);
            img.set(x, y, d < 2 ? shade(core, 0.7) : d < 4 ? core : glow);
        }
    }
    outline(img, -0.4);
    return img;
}

function gear(metal, center) {
    const img = new Img(16, 16);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const dx = x - 7.5;
            const dy = y - 7.5;
            const r = Math.hypot(dx, dy);
            const a = ((Math.atan2(dy, dx) * 180) / Math.PI + 360 + 22.5) % 45;
            const tooth = r <= 7.4 && Math.abs(a - 22.5) < 9;
            if (r > 5.4 && !tooth) continue;
            if (r < 2.4) img.set(x, y, shade(center, 0.15 - (dx + dy) * 0.06));
            else img.set(x, y, shade(metal, 0.15 - (dx + dy) * 0.035));
        }
    }
    outline(img, -0.5);
    return img;
}

// Pulse Dust (koth/): a glowing heap of purple-pink dust with crystal specks floating above it.
function dust(deep, bright) {
    const img = new Img(16, 16);
    let seed = 11;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let y = 7; y < 15; y++) {
        for (let x = 0; x < 16; x++) {
            if (((x - 7.5) / 7.2) ** 2 + ((y - 15) / 7.5) ** 2 > 1) continue;
            const t = (15 - y) / 7; // 0 at the bottom of the heap, 1 at its top
            const n = rnd();
            const base = n > 0.8 ? shade(bright, 0.45) : n > 0.45 ? bright : deep;
            img.set(x, y, shade(base, (t - 0.5) * 0.5 - (Math.abs(x - 7.5) / 8) * 0.25));
        }
    }
    outline(img, -0.45);
    // specks drawn after the outline so they stay bright: a lit centre with four dimmer arms...
    for (const [cx, cy] of [[4, 4], [11, 2], [8, 4]]) {
        img.set(cx, cy, shade(bright, 0.8));
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) img.set(cx + dx, cy + dy, shade(bright, 0.15));
    }
    // ...and a few single glints
    for (const [x, y] of [[2, 7], [13, 6], [6, 1], [14, 9]]) img.set(x, y, shade(bright, 0.6));
    return img;
}

// --------------------------------------------------------------------------------- definitions

const TOOLS = [
    { id: "wand", name: "§bWorldEdit Wand", img: rod(hex("#8a5a2b"), hex("#35d6e8")), hand: true, noBreak: true },
    { id: "brush", name: "§dWorldEdit Brush", img: rod(hex("#8a5a2b"), hex("#e0457e"), { length: 8, head: "brush" }), hand: true, noBreak: true },
    { id: "sell_wand", name: "§aSell Wand", img: rod(hex("#e6b422"), hex("#2fd65a")), hand: true, noBreak: true },
    { id: "zone_wand", name: "§cZone Wand", img: rod(hex("#5a3a22"), hex("#ff5a3c")), hand: true, noBreak: true },
    { id: "camera_wand", name: "§dCamera Wand", img: rod(hex("#3b3b46"), hex("#c46bff")), hand: true, noBreak: true },
    { id: "menu", name: "§eSkyGen Menu", img: pixelArt(CHICKEN, CHICKEN_COLORS), noBreak: true, vanishing: true },
    { id: "admin_panel", name: "§cAdmin Panel", img: gear(hex("#9aa0aa"), hex("#e03a3a")), noBreak: true },
];

// Stackable materials a module hands out itself (koth/: Pulse Dust, paid by King of the Hill).
const MATERIALS = [{ id: "pulse_dust", name: "§dPulse Dust", img: dust(hex("#7a22c8"), hex("#ff5fd2")) }];

const textures = {};
const lang = ["pack.name=SkyGen Creator", "pack.description=Gens, economy, scoreboard and built-in WorldEdit."];
const sheet = [];

function item(id, name, icon, extra = {}) {
    return {
        format_version: "1.21.40",
        "minecraft:item": {
            description: { identifier: `sg:${id}`, menu_category: { category: "items" } },
            components: {
                "minecraft:icon": { textures: { default: icon } },
                "minecraft:display_name": { value: name },
                ...extra,
            },
        },
    };
}

function addTexture(key, file, img) {
    textures[key] = { textures: `textures/items/${file}` };
    out(join(RP, "textures", "items", `${file}.png`), img.png());
    sheet.push(img);
}

rmSync(join(BP, "items"), { recursive: true, force: true });
rmSync(join(RP, "textures", "items"), { recursive: true, force: true });

// Only these ids ever had their own egg item; every default gen's egg is its gen block's item now.
const LEGACY_EGG_IDS = [
    "cobblestone", "coal", "copper", "iron", "gold", "redstone", "lapis", "diamond", "emerald", "quartz", "obsidian", "netherite",
    "stone", "oak_log", "clay", "melon", "pumpkin", "glowstone", "amethyst", "nether_gold",
    "coal_dropper", "iron_dropper", "gold_dropper", "diamond_dropper", "emerald_dropper",
];
const LEGACY_TYPES = DEFAULT_GEN_TYPES.filter((t) => LEGACY_EGG_IDS.includes(t.id));

// The egg of every default gen is its gen block now (tools/make_genblocks.mjs; those are in the creative
// menu). These old items stay registered so eggs already in inventories keep placing, but are hidden
// from the creative menu.
function hidden(json) {
    json["minecraft:item"].description.menu_category = { category: "none" };
    return json;
}
for (const t of LEGACY_TYPES) {
    const key = `sg_gen_${t.id}`;
    addTexture(key, `gen_${t.id}`, egg(hex(t.colors[0]), hex(t.colors[1]), t.mode === "drop"));
    out(join(BP, "items", `gen_${t.id}.json`), hidden(item(`gen_${t.id}`, `§e${t.name} Gen`, key, { "minecraft:max_stack_size": 64 })));
}
addTexture("sg_gen_custom", "gen_custom", egg(hex("#d9d9e3"), hex("#9b59d0"), false));
out(join(BP, "items", "gen_custom.json"), hidden(item("gen_custom", "§dCustom Gen", "sg_gen_custom", { "minecraft:max_stack_size": 64 })));

// `vanishing`: the item can hold Curse of Vanishing, which world/vanish_items.js puts on every copy
// a player has (the owner: the menu item "has curse of vanishing too"). "flintsteel" is the vanilla
// slot that takes only Unbreaking, Mending and Curse of Vanishing - none of which does anything on
// an item without durability - and nothing from an enchanting table.
const VANISHING_SLOT = { slot: "flintsteel", value: 1 };

for (const t of TOOLS) {
    addTexture(`sg_${t.id}`, t.id, t.img);
    out(
        join(BP, "items", `${t.id}.json`),
        item(t.id, t.name, `sg_${t.id}`, {
            "minecraft:max_stack_size": 1,
            ...(t.hand ? { "minecraft:hand_equipped": true } : {}),
            ...(t.noBreak ? { "minecraft:can_destroy_in_creative": false } : {}),
            ...(t.vanishing ? { "minecraft:enchantable": VANISHING_SLOT } : {}),
        }),
    );
}

// The Floating Text item: the vanilla name tag's own picture with the enchantment glint (owner:
// "just use the name tag item, with an enchant glint"). Opens the Floating Text screen (world/floating_item.js).
textures.sg_floating_text = { textures: "textures/items/name_tag" };
out(
    join(BP, "items", "floating_text.json"),
    item("floating_text", "§dFloating Text", "sg_floating_text", {
        "minecraft:max_stack_size": 1,
        "minecraft:glint": true,
        "minecraft:can_destroy_in_creative": false,
    }),
);

for (const m of MATERIALS) {
    addTexture(`sg_${m.id}`, m.id, m.img);
    out(join(BP, "items", `${m.id}.json`), item(m.id, m.name, `sg_${m.id}`, { "minecraft:max_stack_size": 64 }));
}

// Other tools add their own icons to this atlas (gen_class_weapons, make_genblocks, the Crusader, Ken
// Maho and sorcery ports): keys this script does not make are kept as they are.
const atlasFile = join(RP, "textures", "item_texture.json");
const oldAtlas = existsSync(atlasFile) ? (JSON.parse(readFileSync(atlasFile, "utf8")).texture_data ?? {}) : {};
out(atlasFile, { resource_pack_name: "SkyGen Creator RP", texture_name: "atlas.items", texture_data: { ...oldAtlas, ...textures } });

// ------------------------------------------------------------------------------------ hologram

out(join(BP, "entities", "hologram.json"), {
    format_version: "1.21.90",
    "minecraft:entity": {
        description: { identifier: "sg:hologram", is_spawnable: false, is_summonable: true, is_experimental: false },
        component_groups: { "sg:despawn": { "minecraft:instant_despawn": {} } },
        components: {
            "minecraft:type_family": { family: ["sg_hologram", "inanimate"] },
            "minecraft:collision_box": { width: 0.01, height: 0.01 },
            "minecraft:health": { value: 1, max: 1 },
            "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: "no" }] },
            "minecraft:knockback_resistance": { value: 1 },
            "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
            "minecraft:physics": { has_gravity: false, has_collision: false },
            "minecraft:nameable": { always_show: true, allow_name_tag_renaming: false },
            "minecraft:persistent": {},
        },
        events: { "sg:despawn": { add: { component_groups: ["sg:despawn"] } } },
    },
});
out(join(RP, "entity", "hologram.entity.json"), {
    format_version: "1.10.0",
    "minecraft:client_entity": {
        description: {
            identifier: "sg:hologram",
            materials: { default: "entity_alphatest" },
            textures: { default: "textures/entity/sg_blank" },
            geometry: { default: "geometry.sg_hologram" },
            render_controllers: ["controller.render.default"],
        },
    },
});
out(join(RP, "models", "entity", "hologram.geo.json"), {
    format_version: "1.12.0",
    "minecraft:geometry": [
        {
            description: { identifier: "geometry.sg_hologram", texture_width: 16, texture_height: 16, visible_bounds_width: 1, visible_bounds_height: 1, visible_bounds_offset: [0, 0, 0] },
            bones: [{ name: "root", pivot: [0, 0, 0] }],
        },
    ],
});
out(join(RP, "textures", "entity", "sg_blank.png"), new Img(16, 16).png());
lang.push("entity.sg:hologram.name=Hologram");

// tools/make_genblocks.mjs owns the section between its markers (gen block names, the creative group
// name): kept as it is, or running this after that would leave every gen block unnamed.
const langFile = join(RP, "texts", "en_US.lang");
const oldLang = existsSync(langFile) ? readFileSync(langFile, "utf8").replace(/\r\n/g, "\n") : "";
const [gbFrom, gbTo] = [oldLang.indexOf("## BEGIN genblocks"), oldLang.indexOf("## END genblocks")];
const genblockLang = gbFrom >= 0 && gbTo > gbFrom ? oldLang.slice(gbFrom, gbTo + "## END genblocks".length) + "\n" : "";
// Lines other tools added outside that section (the ported item sets' names) are kept as well.
const ownKeys = new Set(lang.map((l) => l.split("=")[0]));
const outside = genblockLang ? oldLang.slice(0, gbFrom) + oldLang.slice(gbTo + "## END genblocks".length) : oldLang;
const kept = outside.split("\n").filter((l) => l.includes("=") && !l.startsWith("#") && !ownKeys.has(l.split("=")[0]));
out(langFile, [...lang, ...kept].join("\n") + "\n" + genblockLang);
out(join(RP, "texts", "languages.json"), ["en_US"]);

// ----------------------------------------------------------------------------------- pack icon

function packIcon() {
    const S = 128;
    const img = new Img(S, S);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let y = 0; y < S; y++) {
        const t = y / S;
        for (let x = 0; x < S; x++) img.set(x, y, [Math.round(70 + 110 * t), Math.round(170 + 60 * t), 255]);
    }
    for (const [cx, cy, r] of [[22, 30, 9], [33, 27, 12], [45, 31, 8], [98, 84, 8], [108, 81, 10]]) {
        for (let y = -r; y <= r; y++) for (let x = -r * 1.6; x <= r * 1.6; x++) if ((x / 1.6) ** 2 + y * y <= r * r && y < r * 0.4) img.set(Math.round(cx + x), cy + y, [245, 250, 255]);
    }
    const top = 70;
    for (let y = top; y < 122; y++) {
        const t = (y - top) / 52;
        const half = 46 * Math.pow(1 - t, 0.75) + (rnd() - 0.5) * 3;
        for (let x = Math.round(64 - half); x <= Math.round(64 + half); x++) {
            let c = t < 0.12 ? hex("#7a5232") : hex("#7d7f86");
            const n = rnd();
            if (t >= 0.12 && n > 0.93) c = hex("#4aedd9");
            else if (n > 0.7) c = shade(c, -0.18);
            img.set(x, y, shade(c, -t * 0.35));
        }
    }
    for (let y = -7; y <= 4; y++) {
        for (let x = -48; x <= 48; x++) {
            if ((x / 48) ** 2 + (y / 7) ** 2 <= 1) img.set(64 + x, top + y, shade(hex("#5fbf3a"), y < -2 ? 0.2 : y > 1 ? -0.25 : 0));
        }
    }
    img.blit(egg(hex("#7f7f7f"), hex("#4aedd9"), false), 40, 14, 3);
    return img;
}
const icon = packIcon().png();
out(join(BP, "pack_icon.png"), icon);
out(join(RP, "pack_icon.png"), icon);

// ------------------------------------------------------------------------------- contact sheet

const cols = 8;
const scale = 8;
const rows = Math.ceil(sheet.length / cols);
const cs = new Img(cols * 16 * scale, rows * 16 * scale * 2);
for (let y = 0; y < cs.h; y++) for (let x = 0; x < cs.w; x++) cs.set(x, y, y < cs.h / 2 ? [139, 139, 139] : [40, 40, 46]);
sheet.forEach((img, i) => {
    const x = (i % cols) * 16 * scale;
    const y = Math.floor(i / cols) * 16 * scale;
    cs.blit(img, x, y, scale);
    cs.blit(img, x, y + cs.h / 2, scale);
});
out(join(ROOT, "tools", "contact_sheet.png"), cs.png());
out(join(ROOT, "tools", "pack_icon_preview.png"), icon);
console.log(`items: ${LEGACY_TYPES.length + 1 + TOOLS.length + MATERIALS.length}, textures: ${sheet.length}, hologram entity, pack icons, contact sheet`);
