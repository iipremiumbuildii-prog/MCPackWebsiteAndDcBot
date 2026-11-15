// Where /invsee's item pictures come from: Minecraft's own textures, read at runtime from the game installed
// on this machine (never copied into this repo), plus the SkyGen Creator packs for sg:* items.
//
// The game stacks its vanilla packs: "vanilla" first, then every "vanilla_<version>" in version order, a later
// pack winning per file and per atlas key. Since 1.26 most files sit in .brarchive bundles (brarchive.js);
// loose files are read too (older installs, add-on packs). Add-on packs come last, in the order given.
//
//   findPackDirs(setting, opts) -> { dirs, notes }   which pack folders to read (INVSEE_TEXTURES or auto-detect)
//   openPacks(dirs) -> source:
//     source.itemAtlas / terrainAtlas   merged texture_data (key -> entry)
//     source.blocks                     id ("minecraft:stone", "sg:genblock_dirt") -> blocks.json entry
//     source.itemIcons                  item id -> item atlas key (add-on and vanilla item definitions)
//     source.image(path) -> Promise<{ img, w, h, rgba? } | null>   "textures/items/apple" (no extension), cached
//     source.has(path)                  is that texture file there at all

import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readEntry, readTable } from "./brarchive.js";
import { decodeTga } from "./tga.js";

const VANILLA = /^vanilla(_\d+(\.\d+)*)?$/;
// Bundles worth indexing: atlases, block and item textures, item definitions, the text font, and the few
// model textures a picture is cut from (heads, the shield - see aliases.js CROPPED).
const ARCHIVES = /^(textures|textures\/(blocks|items)(\/.*)?|textures\/entity(\/(skulls|piglin))?|font|items)$/;
const IMAGE_EXT = [".png", ".tga"];

/** Vanilla JSON may carry // and /* comments and trailing commas. */
export function looseJson(text) {
  let s = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      s += c;
      if (c === "\\") s += text[++i] ?? "";
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      s += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
    } else s += c;
  }
  return JSON.parse(s.replace(/^﻿/, "").replace(/,(\s*[}\]])/g, "$1"));
}

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const versionOf = (name) => (name === "vanilla" ? [0] : name.replace("vanilla_", "").split(".").map(Number));
function byVersion(a, b) {
  const x = versionOf(a);
  const y = versionOf(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** A game "resource_packs" folder -> its vanilla packs in stacking order. */
export function vanillaStack(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => VANILLA.test(n) && isDir(path.join(dir, n)));
  } catch {
    return [];
  }
  return names.sort(byVersion).map((n) => path.join(dir, n));
}

/** One configured folder -> pack folders: a resource_packs folder, a game "Content"/data folder, or one pack. */
function expand(p) {
  for (const sub of ["", "resource_packs", "data/resource_packs", "Content/data/resource_packs"]) {
    const d = path.join(p, sub);
    if (isDir(path.join(d, "vanilla"))) return vanillaStack(d);
  }
  return fs.existsSync(path.join(p, "manifest.json")) ? [p] : [];
}

/** Windows (GDK) game installs: <drive>:\XboxGames\Minecraft*\Content\data\resource_packs, newest first. */
export function windowsInstalls({ drives = "CDEFGH", exists = isDir } = {}) {
  const found = [];
  for (const d of drives) {
    const root = `${d}:\\XboxGames`;
    let names = [];
    try {
      names = fs.readdirSync(root).filter((n) => /^minecraft/i.test(n) && !/preview/i.test(n));
    } catch {
      continue;
    }
    for (const n of names) {
      const rp = path.join(root, n, "Content", "data", "resource_packs");
      if (!exists(path.join(rp, "vanilla"))) continue;
      let at = 0;
      try {
        at = fs.statSync(path.join(rp, "vanilla")).mtimeMs;
      } catch {
        // keep 0
      }
      found.push({ rp, at });
    }
  }
  return found.sort((a, b) => b.at - a.at).map((f) => f.rp);
}

/**
 * setting = config.invseeTextures: "" = auto-detect, "off" = none, else folders separated by ";".
 * opts.root = the bot folder (the SkyGen packs are looked for at ../RP and ../BP); opts.platform, opts.installs
 * (tests). -> { dirs: [pack folder], notes: [what was found or missing, for the log] }
 */
export function findPackDirs(setting, { root, platform = process.platform, installs = windowsInstalls } = {}) {
  const raw = String(setting ?? "").trim();
  const notes = [];
  if (/^(off|none|0|false)$/i.test(raw)) return { dirs: [], notes: ["INVSEE_TEXTURES=off: items are drawn as coloured tiles"] };
  const dirs = [];
  if (raw) {
    for (const p of raw.split(";").map((s) => s.trim()).filter(Boolean)) {
      const got = expand(path.resolve(p));
      if (got.length) dirs.push(...got);
      else notes.push(`INVSEE_TEXTURES: "${p}" is not a resource_packs folder or a pack (no manifest.json) - skipped`);
    }
    return { dirs, notes };
  }
  const game = platform === "win32" ? installs()[0] : undefined;
  if (game) {
    dirs.push(...vanillaStack(game));
    notes.push(`item textures from the Minecraft install at ${game}`);
  } else {
    notes.push("no Minecraft install found for item textures (set INVSEE_TEXTURES to a resource_packs folder) - vanilla items are drawn as coloured tiles");
  }
  if (root) {
    for (const name of ["RP", "BP"]) {
      const p = path.resolve(root, "..", name);
      if (fs.existsSync(path.join(p, "manifest.json"))) dirs.push(p);
    }
  }
  return { dirs, notes };
}

function walk(dir, rel, out, filter) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r, out, filter);
    else if (filter(r)) out.push(r);
  }
  return out;
}

/** One pack: its bundles' entries by path ("textures/blocks/stone.png" -> { file, entry }). */
function indexArchives(pack) {
  const base = path.join(pack, "__brarchive");
  const map = new Map();
  for (const rel of walk(base, "", [], (r) => r.endsWith(".brarchive"))) {
    const prefix = rel.replace(/\.brarchive$/, "");
    if (!ARCHIVES.test(prefix)) continue;
    const file = path.join(base, rel);
    for (const entry of readTable(file) ?? []) map.set(`${prefix}/${entry.name}`, { file, entry });
  }
  return map;
}

function readText(pack, archives, rel) {
  try {
    const loose = path.join(pack, rel);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, "utf8");
  } catch {
    // try the bundle
  }
  const hit = archives.get(rel);
  return hit ? readEntry(hit.file, hit.entry)?.toString("utf8") ?? null : null;
}

function readJson(pack, archives, rel) {
  const text = readText(pack, archives, rel);
  if (text == null) return null;
  try {
    return looseJson(text);
  } catch {
    return null;
  }
}

const iconKey = (icon) => {
  if (typeof icon === "string") return icon;
  if (!icon || typeof icon !== "object") return null;
  if (typeof icon.texture === "string") return icon.texture;
  const t = icon.textures;
  return typeof t === "string" ? t : typeof t?.default === "string" ? t.default : null;
};

/** Item / block definitions of a pack (BP items + blocks, RP 1.10 items) into the source maps. */
function readDefinitions(pack, archives, src) {
  const files = [
    ...walk(path.join(pack, "items"), "items", [], (r) => r.endsWith(".json")),
    ...walk(path.join(pack, "blocks"), "blocks", [], (r) => r.endsWith(".json")),
    ...[...archives.keys()].filter((k) => /^items\/.*\.json$/.test(k)),
  ];
  for (const rel of files) {
    const doc = readJson(pack, archives, rel);
    const item = doc?.["minecraft:item"];
    const block = doc?.["minecraft:block"];
    const id = (item ?? block)?.description?.identifier;
    if (typeof id !== "string" || !id.includes(":")) continue;
    if (item) {
      const key = iconKey(item.components?.["minecraft:icon"]);
      if (key) src.itemIcons.set(id, key);
    } else if (!src.blocks.has(id)) {
      const mi = block.components?.["minecraft:material_instances"];
      if (!mi || typeof mi !== "object") continue;
      const tex = (face) => mi[face]?.texture ?? mi["*"]?.texture;
      src.blocks.set(id, { textures: { up: tex("up"), down: tex("down"), north: tex("north"), south: tex("south"), east: tex("east"), west: tex("west") }, fromBp: true });
    }
  }
}

/** Opens the packs (later wins). Never throws: unreadable files are skipped. */
export function openPacks(dirs) {
  const packs = dirs.map((dir) => ({ dir, archives: indexArchives(dir) }));
  const src = { dirs: [...dirs], itemAtlas: {}, terrainAtlas: {}, blocks: new Map(), itemIcons: new Map() };
  for (const { dir, archives } of packs) {
    Object.assign(src.itemAtlas, readJson(dir, archives, "textures/item_texture.json")?.texture_data ?? {});
    Object.assign(src.terrainAtlas, readJson(dir, archives, "textures/terrain_texture.json")?.texture_data ?? {});
    const bj = readJson(dir, archives, "blocks.json") ?? {};
    for (const [k, v] of Object.entries(bj)) {
      if (k === "format_version" || !v || typeof v !== "object") continue;
      src.blocks.set(k.includes(":") ? k : `minecraft:${k}`, v);
    }
  }
  // Definitions after blocks.json: an add-on block's RP entry wins over its BP material instances.
  for (const { dir, archives } of packs) readDefinitions(dir, archives, src);

  const cache = new Map();
  /** The newest file for a texture path (no extension): { pack, loose } or { pack, hit }, or null. */
  function locate(rel) {
    // paths are built from item ids the game sent: never step out of a pack folder
    if (/(^|[\\/])\.\.([\\/]|$)/.test(rel) || path.isAbsolute(rel)) return null;
    for (let i = packs.length - 1; i >= 0; i--) {
      const { dir, archives } = packs[i];
      for (const ext of IMAGE_EXT) {
        const loose = path.join(dir, `${rel}${ext}`);
        if (fs.existsSync(loose)) return { loose, ext };
        const hit = archives.get(`${rel}${ext}`);
        if (hit) return { hit, ext };
      }
    }
    return null;
  }
  async function decode(rel) {
    const at = locate(rel);
    if (!at) return null;
    const buf = at.loose ? fs.readFileSync(at.loose) : readEntry(at.hit.file, at.hit.entry);
    if (!buf) return null;
    if (at.ext === ".tga") {
      const t = decodeTga(buf);
      if (!t) return null;
      const c = createCanvas(t.width, t.height);
      const g = c.getContext("2d");
      const data = g.createImageData(t.width, t.height);
      data.data.set(t.data);
      g.putImageData(data, 0, 0);
      // rgba: the raw pixels too - a canvas keeps colours premultiplied, which loses the colour of the fully
      // transparent pixels a Bedrock overlay texture (grass side, leather) still needs
      return { img: c, w: t.width, h: t.height, rgba: t.data };
    }
    const img = await loadImage(buf);
    return img?.width ? { img, w: img.width, h: img.height } : null;
  }
  src.has = (rel) => locate(String(rel).replace(/\.(png|tga)$/, "")) !== null;
  src.image = (rel) => {
    const key = String(rel).replace(/\.(png|tga)$/, "");
    if (!cache.has(key)) cache.set(key, decode(key).catch(() => null));
    return cache.get(key);
  };
  return src;
}
