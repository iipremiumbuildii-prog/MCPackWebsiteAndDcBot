// Item pictures for /invsee, the way the inventory screen shows them: items flat, full blocks as a small
// isometric cube (top + two shaded sides; slabs, stairs, carpets, fences and walls as their shape), plants and
// other cross-shaped blocks flat. Unknown items and missing textures become a neat coloured tile with a 2-3
// letter abbreviation. Every picture is made once per item id and kept in memory.
//
// Lookup order for an id: the item's own icon (add-on / vanilla item definitions) -> vanilla item names
// (aliases.js) -> the block (blocks.json; inventory "carried" textures first) -> the tile.
//
//   createIcons(source | null, { scale }) -> { icon(typeId) -> Promise<Canvas>, plan(typeId), size }

import { createCanvas } from "@napi-rs/canvas";
import { ALWAYS_GLINT, BLOCK_ALIAS, CROPPED, DYED, itemCandidates } from "./aliases.js";
import { drawPixelText, pixelTextWidth } from "../discord/pixel-font.js";

export const U = 16; // texture units per icon
// Isometric cube in a 16x16 icon: top vertex (8, 0.4), half width 7.2, half height 3.6, sides 8.2 tall.
const EX = [7.2 / 16, 3.6 / 16];
const EZ = [-7.2 / 16, 3.6 / 16];
const EY = [0, -8.2 / 16];
const O = [8, 8.6];
const SHADE = { up: 0, south: 0.22, east: 0.4 };
const SHAPES = {
  cube: [[0, 0, 0, 16, 16, 16]],
  slab: [[0, 0, 0, 16, 8, 16]],
  stairs: [[0, 0, 0, 16, 8, 16], [0, 8, 0, 16, 16, 8]],
  thin: [[0, 0, 0, 16, 1, 16]],
  plate: [[1, 0, 1, 15, 1, 15]],
  trapdoor: [[0, 0, 0, 16, 3, 16]],
  button: [[5, 0, 5, 11, 4, 11]],
  fence: [[0, 0, 6, 4, 16, 10], [4, 12, 7, 12, 15, 9], [4, 6, 7, 12, 9, 9], [12, 0, 6, 16, 16, 10]],
  wall: [[0, 0, 5, 4, 13, 11], [4, 0, 4, 12, 16, 12], [12, 0, 5, 16, 13, 11]],
};
// Blocks shown flat in the inventory (plants, rails, panes...) when there is no item picture for them.
const FLAT = /(sapling|lily_pad|flower|tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily_of|rose_bush|peony|lilac|sunflower|short_grass|tall_grass|fern|bush$|roots$|sprouts|seagrass|kelp|coral$|coral_fan|_fan$|mushroom$|fungus$|web$|rail$|ladder|vine|lever|tripwire|torch|pane$|bars$|propagule|pickle|dripleaf|hanging_roots|spore_blossom|glow_lichen|sculk_vein|frogspawn|petals|eyeblossom|leaf_litter|wildflowers|bamboo$|reeds$|wheat$|carrots$|potatoes$|beetroot$|nether_wart$|sweet_berry|cave_vines|weeping_vines|twisting_vines|chain$|pointed_dripstone|amethyst_bud|amethyst_cluster|lantern$|candle$|redstone_wire|repeater|comparator|sign$|door$)/;
// Drawn by the game from a model with nothing usable in the block textures: the tile is clearer.
const NO_PICTURE = /(_head|_skull|banner)$/;

function shapeOf(name) {
  if (/_slab$|^slab$/.test(name) && !/double_slab$/.test(name)) return "slab";
  if (/stairs$/.test(name)) return "stairs";
  if (/carpet$|^snow_layer$/.test(name)) return "thin";
  if (/pressure_plate$/.test(name)) return "plate";
  if (/button$/.test(name)) return "button";
  if (/trapdoor$/.test(name)) return "trapdoor";
  if (/fence$/.test(name)) return "fence";
  if (/_wall$/.test(name)) return "wall";
  return "cube";
}

/** An atlas entry -> { path, overlay?, tint? } (lists and variations: the first one). */
export function texSpec(entry) {
  let t = entry?.textures ?? entry;
  if (t && typeof t === "object" && !Array.isArray(t) && Array.isArray(t.variations)) t = t.variations[0];
  if (Array.isArray(t)) t = t[0];
  if (typeof t === "string") return { path: t };
  if (t && typeof t === "object" && typeof t.path === "string") return { path: t.path, overlay: t.overlay_color, tint: t.tint_color };
  return null;
}

/** blocks.json textures -> terrain keys for the three faces the icon shows. `name`: a block without
 * textures in blocks.json uses the terrain key of its own name (how the game reads the newer blocks). */
function faceKeys(def, name) {
  const norm = (t) => (typeof t === "string" ? { all: t } : t && typeof t === "object" ? t : {});
  const t = { ...norm(def?.textures), ...norm(def?.carried_textures) };
  const pick = (...keys) => keys.map((k) => t[k]).find((v) => typeof v === "string") ?? name;
  return { up: pick("up", "all", "side", "north"), south: pick("south", "side", "all", "north", "up"), east: pick("east", "side", "all", "north", "up") };
}

const hexRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})/i.exec(String(hex ?? ""));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** A 2-3 letter tag for the tile: "diamond_sword" -> "DS", "barrier" -> "BAR", "sg:genblock_coal" -> "CO". */
export function abbreviation(typeId) {
  const name = String(typeId).split(":").pop().replace(/^(genblock|gen|sg)_/, "");
  const words = name.split(/[_\s.-]+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  return (words[0] ?? "?").slice(0, 3).toUpperCase();
}

function hue(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

/** The fallback tile: a rounded square in a colour of its own with the abbreviation. */
export function drawTile(typeId, size) {
  const c = createCanvas(size, size);
  const g = c.getContext("2d");
  const h = hue(typeId);
  const r = Math.round(size * 0.12);
  const m = Math.round(size * 0.06);
  g.beginPath();
  g.roundRect(m, m, size - 2 * m, size - 2 * m, r);
  g.fillStyle = `hsl(${h}, 45%, 42%)`;
  g.fill();
  g.lineWidth = Math.max(1, Math.round(size / 24));
  g.strokeStyle = `hsl(${h}, 50%, 22%)`;
  g.stroke();
  const text = abbreviation(typeId);
  // the letters sit in the upper half: the lower part is where the slot's stack count goes (from 9/16 down,
  // white too), so the two never cover each other
  const countTop = Math.floor((size * 9) / 16);
  const fitW = Math.floor((size - 4 * m) / Math.max(1, pixelTextWidth(text, 1)));
  const fitH = Math.floor((countTop - m - 6) / 7);
  const scale = Math.max(1, Math.min(4, fitW, fitH));
  const top = Math.max(m + 1, Math.round((m + countTop - 7 * scale) / 2));
  drawPixelText(g, text, size / 2, top, scale, "#ffffff", { align: "center", shadow: "rgba(0,0,0,0.45)" });
  return c;
}

export function createIcons(source, { scale = 3 } = {}) {
  const size = U * scale;
  const icons = new Map();
  const textures = new Map();

  /** A texture spec -> a square canvas (first animation frame, tints applied), or null. */
  function texture(spec, { dyed = null } = {}) {
    const key = `${spec.path}|${spec.overlay ?? ""}|${spec.tint ?? ""}|${dyed ?? ""}`;
    if (!textures.has(key)) textures.set(key, makeTexture(spec, dyed).catch(() => null));
    return textures.get(key);
  }

  async function makeTexture(spec, dyed) {
    const im = await source?.image(spec.path);
    if (!im) return null;
    if (spec.crop) {
      // a part of a model texture (64 wide, or bigger in the same proportions), centred in a square
      const k = im.w / 64;
      const [sx, sy, sw, sh] = spec.crop.map((v) => Math.round(v * k));
      const side = Math.max(sw, sh);
      const c = createCanvas(side, side);
      c.getContext("2d").drawImage(im.img, sx, sy, sw, sh, Math.floor((side - sw) / 2), Math.floor((side - sh) / 2), sw, sh);
      return c;
    }
    const side = Math.min(im.w, im.h); // flipbooks are frames stacked downwards: keep the first
    const c = createCanvas(side, side);
    const g = c.getContext("2d");
    const color = hexRgb(spec.overlay) ?? hexRgb(spec.tint) ?? hexRgb(dyed);
    if (color && im.rgba && im.w === side) {
      // Bedrock overlay/dye: alpha marks where the colour goes (overlay: the rest stays as is, fully opaque)
      const data = g.createImageData(side, side);
      for (let i = 0; i < side * side * 4; i += 4) {
        const a = im.rgba[i + 3];
        const k = spec.overlay ? a / 255 : a >= 128 ? 1 : 0;
        for (let j = 0; j < 3; j++) data.data[i + j] = Math.round(im.rgba[i + j] * (1 - k + (k * color[j]) / 255));
        data.data[i + 3] = spec.overlay ? 255 : a > 0 ? 255 : 0;
      }
      g.putImageData(data, 0, 0);
      return c;
    }
    g.drawImage(im.img, 0, 0, side, side, 0, 0, side, side);
    if (color) {
      g.globalCompositeOperation = "multiply";
      g.fillStyle = `rgb(${color.join(",")})`;
      g.fillRect(0, 0, side, side);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(im.img, 0, 0, side, side, 0, 0, side, side);
      g.globalCompositeOperation = "source-over";
    }
    return c;
  }

  function itemSpec(key) {
    const entry = source?.itemAtlas?.[key];
    if (entry) return texSpec(entry);
    const path = `textures/items/${key}`;
    return source?.has(path) ? { path } : null;
  }

  /** What an id is drawn as: { kind: "flat", spec } | { kind: "block", shape, faces } | { kind: "tile" }. */
  function plan(typeId) {
    if (!source) return { kind: "tile" };
    const [ns, name] = typeId.includes(":") ? typeId.split(":", 2) : ["minecraft", typeId];
    const id = `${ns}:${name}`;
    if (CROPPED[id] && source.has(CROPPED[id].path)) return { kind: "flat", spec: CROPPED[id] };
    const own = source.itemIcons.get(id);
    const ownSpec = own ? itemSpec(own) : null;
    if (ownSpec) return { kind: "flat", spec: ownSpec };
    if (ns === "minecraft") {
      for (const cand of itemCandidates(name)) {
        const spec = itemSpec(cand);
        if (spec) return { kind: "flat", spec, dyed: DYED.re.test(name) ? DYED.color : null };
      }
    }
    const def = source.blocks.get(BLOCK_ALIAS[id] ?? id) ?? source.blocks.get(`${ns}:${name.replace(/_/g, "")}`);
    if (NO_PICTURE.test(name)) return { kind: "tile" };
    if (def || (ns === "minecraft" && source.terrainAtlas[name])) {
      const keys = faceKeys(def, name);
      const faces = {};
      for (const [face, key] of Object.entries(keys)) faces[face] = key ? texSpec(source.terrainAtlas[key]) : null;
      if (!faces.up && !faces.south) return { kind: "tile" };
      if (FLAT.test(name)) return { kind: "flat", spec: faces.south ?? faces.up };
      return { kind: "block", shape: shapeOf(name), faces };
    }
    return { kind: "tile" };
  }

  function face(g, tex, matrix, clip, shade) {
    g.save();
    g.transform(...matrix);
    g.beginPath();
    g.rect(clip[0] - 0.2, clip[1] - 0.2, clip[2] - clip[0] + 0.4, clip[3] - clip[1] + 0.4);
    g.clip();
    g.drawImage(tex, 0, 0, U, U);
    if (shade) {
      g.fillStyle = `rgba(0,0,0,${shade})`;
      g.fillRect(clip[0] - 0.2, clip[1] - 0.2, clip[2] - clip[0] + 0.4, clip[3] - clip[1] + 0.4);
    }
    g.restore();
  }

  async function drawBlock(g, p) {
    const tex = {};
    for (const f of ["up", "south", "east"]) tex[f] = p.faces[f] ? await texture(p.faces[f]) : null;
    const any = tex.south ?? tex.up ?? tex.east;
    if (!any) return false;
    g.scale(scale, scale);
    for (const [x0, y0, z0, x1, y1, z1] of SHAPES[p.shape] ?? SHAPES.cube) {
      const at = (x, y, z) => [O[0] + x * EX[0] + z * EZ[0] + y * EY[0], O[1] + x * EX[1] + z * EZ[1] + y * EY[1]];
      const top = at(0, y1, 0);
      face(g, tex.up ?? any, [EX[0], EX[1], EZ[0], EZ[1], top[0], top[1]], [x0, z0, x1, z1], SHADE.up);
      const s = at(0, 16, z1);
      face(g, tex.south ?? any, [EX[0], EX[1], -EY[0], -EY[1], s[0], s[1]], [x0, 16 - y1, x1, 16 - y0], SHADE.south);
      const e = at(x1, 16, 16);
      face(g, tex.east ?? any, [-EZ[0], -EZ[1], -EY[0], -EY[1], e[0], e[1]], [16 - z1, 16 - y1, 16 - z0, 16 - y0], SHADE.east);
    }
    return true;
  }

  async function make(typeId) {
    const p = plan(typeId);
    const c = createCanvas(size, size);
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    if (p.kind === "flat") {
      const tex = await texture(p.spec, { dyed: p.dyed });
      if (tex) {
        g.drawImage(tex, 0, 0, size, size);
        return c;
      }
    } else if (p.kind === "block" && (await drawBlock(g, p))) {
      return c;
    }
    return drawTile(typeId, size);
  }

  return {
    size,
    plan,
    /** Any texture by path ("textures/items/empty_armor_slot_helmet") as a square canvas, or null. */
    picture: (path) => (source ? texture({ path }) : Promise.resolve(null)),
    /** The picture of one item id (a canvas size x size), made once. */
    icon(typeId) {
      const id = String(typeId);
      if (!icons.has(id)) icons.set(id, make(id).catch(() => drawTile(id, size)));
      return icons.get(id);
    },
    glints: (typeId) => ALWAYS_GLINT.has(String(typeId)),
  };
}
