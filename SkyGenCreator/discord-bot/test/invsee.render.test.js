// /invsee pictures: reading the game's packs (a fake install built in a temp folder: loose files, .brarchive
// bundles, stacked vanilla_<version> packs, an add-on BP + RP), the icon lookup, fallback tiles, the TGA
// reader, the game font, and the finished PNG's size. The last test uses the real Minecraft install when this
// machine has one.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { buildArchive, readEntry, readTable } from "../src/invsee/brarchive.js";
import { decodeTga, encodeTga } from "../src/invsee/tga.js";
import { findPackDirs, openPacks, vanillaStack, windowsInstalls } from "../src/invsee/packs.js";
import { abbreviation, createIcons } from "../src/invsee/icons.js";
import { loadFont } from "../src/invsee/mcfont.js";
import { createInvsee } from "../src/invsee/index.js";
import { headerExtra, layoutHeight, noteLines, PANEL_W, renderInventory, SCALE, wrapText } from "../src/invsee/render.js";
import { drawPixelText } from "../src/discord/pixel-font.js";
import { loadImage } from "@napi-rs/canvas";
import { itemCandidates } from "../src/invsee/aliases.js";
import { sampleData } from "./invsee.fixtures.js";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sg-invsee-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));

async function png(color, w = 16, h = 16) {
  const c = createCanvas(w, h);
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  return c.encode("png");
}
const write = (rel, data) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};
/** PNG width / height from the IHDR chunk. */
const pngSize = (buf) => ({ sig: buf.subarray(0, 8).toString("hex"), w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
async function pixel(canvas, x, y) {
  return [...canvas.getContext("2d").getImageData(x, y, 1, 1).data];
}

// A fake game install: resource_packs/{vanilla, vanilla_1.9.0, vanilla_1.21.0} + an add-on RP and BP.
const RP = "game/resource_packs";
async function buildInstall() {
  write(`${RP}/vanilla/manifest.json`, {});
  write(`${RP}/vanilla/blocks.json`, `{ // comments and trailing commas, like the game's files
    "format_version": [1, 1, 0], "stone": { "textures": "stone", }, "crafting_table": { "textures": { "up": "ct_top", "side": "ct_side" } },
    "oak_slab": { "textures": "stone" }, "poppy": { "textures": "poppy" } }`);
  write(`${RP}/vanilla/textures/terrain_texture.json`, {
    texture_data: { stone: { textures: "textures/blocks/stone" }, ct_top: { textures: ["textures/blocks/ct_top"] }, ct_side: { textures: "textures/blocks/ct_side" }, poppy: { textures: "textures/blocks/flower_rose" } },
  });
  const font = createCanvas(128, 128);
  const fg = font.getContext("2d");
  fg.fillStyle = "#ffffff";
  fg.fillRect((65 % 16) * 8, Math.floor(65 / 16) * 8, 5, 7); // "A": 5 wide
  fg.fillRect((63 % 16) * 8, Math.floor(63 / 16) * 8, 5, 7); // "?"
  write(`${RP}/vanilla/__brarchive/font.brarchive`, buildArchive([{ name: "default8.png", data: await font.encode("png") }]));
  write(`${RP}/vanilla/__brarchive/textures.brarchive`, buildArchive([{ name: "item_texture.json", data: JSON.stringify({ texture_data: { apple: { textures: "textures/items/apple" } } }) }]));
  write(`${RP}/vanilla/__brarchive/textures/items.brarchive`, buildArchive([{ name: "apple.png", data: await png("#ff0000") }, { name: "diamond_sword.png", data: await png("#00ffff") }]));
  write(`${RP}/vanilla/__brarchive/textures/blocks.brarchive`, buildArchive([
    { name: "stone.png", data: await png("#808080", 16, 32) }, // a two-frame flipbook: only the first square is used
    { name: "ct_top.png", data: await png("#aa7744") },
    { name: "ct_side.png", data: await png("#664422") },
    { name: "flower_rose.png", data: await png("#ff2020") },
  ]));
  write(`${RP}/vanilla_1.9.0/manifest.json`, {});
  write(`${RP}/vanilla_1.21.0/manifest.json`, {});
  write(`${RP}/vanilla_1.21.0/__brarchive/textures/items.brarchive`, buildArchive([{ name: "apple.png", data: await png("#00ff00") }]));
  write("addon/RP/manifest.json", {});
  write("addon/RP/textures/item_texture.json", { texture_data: { my_icon: { textures: "textures/items/thing" } } });
  write("addon/RP/textures/items/thing.png", await png("#0000ff"));
  write("addon/RP/blocks.json", { "sg:genblock_stone": { textures: "stone" } });
  write("addon/BP/manifest.json", {});
  write("addon/BP/items/thing.json", { format_version: "1.21.40", "minecraft:item": { description: { identifier: "sg:thing" }, components: { "minecraft:icon": { textures: { default: "my_icon" } } } } });
}
await buildInstall();
const installDir = path.join(tmp, RP);
const addonDirs = [path.join(tmp, "addon/RP"), path.join(tmp, "addon/BP")];

test("brarchive: entries listed from the table, bytes read on demand; anything else is not a bundle", () => {
  const file = path.join(tmp, "t.brarchive");
  fs.writeFileSync(file, buildArchive([{ name: "a.txt", data: "hello" }, { name: "sub/b.json", data: "{}" }]));
  const table = readTable(file);
  assert.deepEqual(table.map((e) => [e.name, e.size]), [["a.txt", 5], ["sub/b.json", 2]]);
  assert.equal(readEntry(file, table[0]).toString(), "hello");
  fs.writeFileSync(path.join(tmp, "x.brarchive"), "not an archive at all");
  assert.equal(readTable(path.join(tmp, "x.brarchive")), null);
  assert.equal(readTable(path.join(tmp, "missing.brarchive")), null);
});

test("TGA: uncompressed top-down round trip, and an RLE bottom-up file", () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 9, 9, 255]);
  assert.deepEqual([...decodeTga(encodeTga(2, 2, rgba)).data], [...rgba]);
  // type 10, 24 bit, bottom-up, 2x1: one run packet of 2 pixels (BGR 0,0,255 = red)
  const rle = Buffer.from([0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 24, 0, 0x81, 0, 0, 255]);
  assert.deepEqual([...decodeTga(rle).data], [255, 0, 0, 255, 255, 0, 0, 255]);
  assert.equal(decodeTga(Buffer.from("nope")), null);
});

test("finding packs: off, a resource_packs folder in version order, a single pack, a wrong folder, auto-detect", () => {
  assert.deepEqual(findPackDirs("off").dirs, []);
  const names = vanillaStack(installDir).map((d) => path.basename(d));
  assert.deepEqual(names, ["vanilla", "vanilla_1.9.0", "vanilla_1.21.0"], "1.9 before 1.21: versions, not text order");
  const set = findPackDirs(`${path.join(tmp, "game")} ; ${addonDirs[0]};${path.join(tmp, "nothing-here")}`);
  assert.deepEqual(set.dirs.map((d) => path.basename(d)), ["vanilla", "vanilla_1.9.0", "vanilla_1.21.0", "RP"]);
  assert.match(set.notes.join(), /nothing-here.*skipped/);
  const auto = findPackDirs("", { root: path.join(tmp, "addon/bot"), platform: "win32", installs: () => [installDir] });
  assert.deepEqual(auto.dirs.map((d) => path.basename(d)), ["vanilla", "vanilla_1.9.0", "vanilla_1.21.0", "RP", "BP"], "the game, then ../RP and ../BP");
  const none = findPackDirs("", { root: tmp, platform: "linux" });
  assert.deepEqual(none.dirs, []);
  assert.match(none.notes.join(), /INVSEE_TEXTURES/);
});

test("the packs stack like the game's: newer vanilla wins, atlases + blocks.json merged, add-on items by their icon", async () => {
  const src = openPacks([...vanillaStack(installDir), ...addonDirs]);
  assert.equal(src.blocks.get("minecraft:stone").textures, "stone");
  assert.equal(src.itemIcons.get("sg:thing"), "my_icon");
  const apple = await src.image("textures/items/apple");
  const c = createCanvas(16, 16);
  c.getContext("2d").drawImage(apple.img, 0, 0);
  assert.deepEqual(await pixel(c, 8, 8), [0, 255, 0, 255], "vanilla_1.21.0's apple, not vanilla's");
  assert.ok(src.has("textures/items/thing") && !src.has("textures/items/nothing"));

  const icons = createIcons(src, { scale: 2 });
  assert.deepEqual(icons.plan("minecraft:apple"), { kind: "flat", spec: { path: "textures/items/apple" }, dyed: null });
  assert.equal(icons.plan("minecraft:stone").kind, "block");
  assert.equal(icons.plan("minecraft:oak_slab").shape, "slab");
  assert.equal(icons.plan("minecraft:poppy").kind, "flat", "plants are drawn flat");
  assert.deepEqual(icons.plan("minecraft:crafting_table").faces.up, { path: "textures/blocks/ct_top" });
  assert.equal(icons.plan("sg:thing").spec.path, "textures/items/thing");
  assert.equal(icons.plan("sg:genblock_stone").kind, "block", "add-on blocks from the RP's blocks.json");
  assert.equal(icons.plan("minecraft:no_such_item").kind, "tile");

  assert.deepEqual(await pixel(await icons.icon("sg:thing"), 16, 16), [0, 0, 255, 255]);
  const stone = await icons.icon("minecraft:stone");
  assert.equal(stone.width, 32);
  const top = await pixel(stone, 16, 6);
  assert.ok(top[3] === 255 && Math.abs(top[0] - 128) < 4, `the cube's top face is the stone colour: ${top}`);
  const side = await pixel(stone, 6, 20);
  assert.ok(side[0] < top[0], "the sides are shaded darker");
  assert.equal((await pixel(stone, 0, 31))[3], 0, "outside the cube stays clear");
  assert.equal(await icons.icon("minecraft:stone"), stone, "made once, then kept");
});

test("fallback tiles: a coloured square with a 2-3 letter abbreviation, also with no packs at all", async () => {
  assert.equal(abbreviation("minecraft:diamond_sword"), "DS");
  assert.equal(abbreviation("minecraft:barrier"), "BAR");
  assert.equal(abbreviation("sg:genblock_coal_ore"), "CO");
  assert.equal(abbreviation("minecraft:music_disc_far_away"), "MDF");
  const icons = createIcons(null, { scale: 3 });
  const tile = await icons.icon("minecraft:diamond_sword");
  assert.equal(tile.width, 48);
  assert.equal((await pixel(tile, 0, 0))[3], 0, "rounded, inset corner");
  const [r, g, b, a] = await pixel(tile, 24, 42); // under the letters
  assert.equal(a, 255);
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) > 20, `coloured, not grey: ${[r, g, b]}`);
  const other = await pixel(await icons.icon("minecraft:emerald"), 24, 42);
  assert.notDeepEqual(other, [r, g, b, a], "each item its own colour");
});

test("aliases: vanilla items named differently from their pictures", () => {
  assert.deepEqual(itemCandidates("cooked_beef").slice(0, 1), ["beef_cooked"]);
  assert.ok(itemCandidates("golden_sword").includes("gold_sword"));
  assert.ok(itemCandidates("light_gray_dye").includes("dye_powder_silver"));
  assert.ok(itemCandidates("cow_spawn_egg").includes("spawn_eggs/spawn_egg_cow"));
  assert.ok(itemCandidates("music_disc_cat").includes("record_cat"));
});

test("the game font when the packs have it (widths from its pixels), the pixel font when not", async () => {
  const real = await loadFont(openPacks(vanillaStack(installDir)));
  assert.equal(real.real, true);
  assert.equal(real.width("A", 1), 5);
  assert.equal(real.width("AA", 2), 22, "5 + 1 gap + 5, doubled");
  const stand = await loadFont(null);
  assert.equal(stand.real, false);
  assert.equal(stand.width("AB", 1), 11);
});

test("the picture: a PNG of the right size, with and without an ender chest section", async () => {
  const inv = createInvsee({ setting: "off" });
  const { font } = await inv.open();
  const data = sampleData();
  const now = data.taken + 3_600_000;
  const out = await inv.render(data, { now });
  const size = pngSize(out.png);
  assert.equal(size.sig, "89504e470d0a1a0a");
  assert.deepEqual([size.w, size.h], [PANEL_W * SCALE, layoutHeight(data, headerExtra(data, font, now)) * SCALE]);
  assert.deepEqual([out.width, out.height], [size.w, size.h]);
  const noEc = sampleData({ ec: undefined, ecNote: "the ender chest can't be read on this server", name: "Al", live: true });
  const small = pngSize((await inv.render(noEc, { now })).png);
  assert.equal(small.h, layoutHeight(noEc, 0, noteLines(noEc, font).length) * SCALE, "a short name keeps the status on the title line");
  assert.ok(small.h < size.h);
});

/** The rendered PNG as a canvas, and the colour of one GUI pixel of it. */
async function guiPixels(out) {
  const img = await loadImage(out.png);
  const c = createCanvas(img.width, img.height);
  c.getContext("2d").drawImage(img, 0, 0);
  return (x, y) => pixel(c, x * SCALE + 1, y * SCALE + 1);
}

test("stack counts sit like the game's: last digit on the slot's last inner pixel, its shadow on the white edge", async () => {
  // slot 17 = the last column of the first inventory row: GUI x 151 (7 + 8 * 18), y 104 (title 18 + 86)
  for (const setting of ["off", ""]) {
    const inv = createInvsee({ setting, root: tmp });
    const data = sampleData({ name: "Al", live: true, inv: [{ s: 17, t: "minecraft:stone", n: 4 }], eq: [], ec: [] });
    const at = await guiPixels(await inv.render(data, { now: data.taken }));
    const band = async (x) => Promise.all(Array.from({ length: 8 }, (_, i) => at(x, 114 + i).then((p) => p.join()))); // y 104 + 10 ...
    const font = setting || "the game's font";
    assert.ok((await band(167)).includes("255,255,255,255"), `${font}: the digit's last column is the slot's last inner one (x + 16)`);
    assert.ok((await band(168)).includes("63,63,63,255"), `${font}: its shadow falls on the slot's white edge (x + 17)`);
    assert.deepEqual([...new Set(await band(169))], ["198,198,198,255"], `${font}: nothing spills onto the panel beside the slot`);
  }
});

test("notes under the grids are wrapped whole, never cut, and the picture grows to hold them", async () => {
  const inv = createInvsee({ setting: "off" });
  const { font } = await inv.open();
  const note = "Combat logged: 12 stacks were dropped where they left (gone from this inventory when they rejoin)";
  const data = sampleData({ ec: undefined, ecNote: "the ender chest can't be read on this server", note, trim: 1, name: "Al", live: true });
  const lines = noteLines(data, font);
  const words = (list) => list.map((l) => l.t).join(" ");
  assert.ok(lines.length >= 5, `wrapped: ${lines.length} lines`);
  assert.ok(lines.every((l) => font.width(l.t, 1) <= PANEL_W - 16), "every line fits the panel");
  assert.ok(words(lines).includes(note), "the whole note, word for word");
  assert.ok(words(lines).includes("can't be read on this server") && words(lines).includes("shortened to fit"));
  assert.ok(lines.some((l) => l.color === "#aa0000"), "the game's note stands out in red");
  assert.deepEqual(wrapText("a ".repeat(3) + "x".repeat(80), font).at(-1).slice(-3), "...", "only a word longer than a line is cut");
  const out = await inv.render(data, { now: data.taken });
  assert.equal(pngSize(out.png).h, layoutHeight(data, 0, lines.length) * SCALE);
});

test("fallback tiles keep their letters above the stack count; the stand-in font has / ( )", async () => {
  const tile = await createIcons(null, { scale: 3 }).icon("minecraft:diamond_sword");
  const g = tile.getContext("2d").getImageData(0, 27, 48, 21).data; // from 9/16 down: where a count is drawn
  let white = 0;
  for (let i = 0; i < g.length; i += 4) if (g[i] === 255 && g[i + 1] === 255 && g[i + 2] === 255) white++;
  assert.equal(white, 0, "no letter pixels where the count goes");
  const draw = (t) => {
    const c = createCanvas(40, 10);
    drawPixelText(c.getContext("2d"), t, 0, 0, 1, "#fff");
    return c.toBuffer("image/png").toString("hex");
  };
  for (const ch of ["/", "(", ")"]) assert.notEqual(draw(ch), draw("?"), `"${ch}" has its own glyph`);
});

test("a texture path never leaves the pack folders (item ids come from the game)", async () => {
  const src = openPacks([...vanillaStack(installDir), ...addonDirs]);
  const out = "textures/items/../../../../../addon/RP/textures/items/thing";
  assert.ok(fs.existsSync(path.join(installDir, "vanilla_1.21.0", `${out}.png`)), "sanity: the file is there");
  assert.equal(src.has(out), false);
  assert.equal(await src.image(out), null);
  assert.equal(createIcons(src).plan("minecraft:../../../../../addon/RP/textures/items/thing").kind, "tile");
});

test("with the textured packs: the same sample draws with pictures (fake install)", async () => {
  const src = openPacks([...vanillaStack(installDir), ...addonDirs]);
  const out = await renderInventory(sampleData(), { icons: createIcons(src), font: await loadFont(src), now: Date.now() });
  assert.equal(pngSize(out.png).w, PANEL_W * SCALE);
});

const realInstall = process.platform === "win32" ? windowsInstalls()[0] : undefined;
test("the real Minecraft install on this machine: common items resolve to pictures", { skip: !realInstall && "no Minecraft install here" }, async () => {
  const src = openPacks(vanillaStack(realInstall));
  const icons = createIcons(src);
  for (const id of ["minecraft:diamond_sword", "minecraft:apple", "minecraft:cooked_beef", "minecraft:cow_spawn_egg", "minecraft:totem_of_undying"]) {
    assert.equal(icons.plan(id).kind, "flat", id);
  }
  for (const id of ["minecraft:stone", "minecraft:grass_block", "minecraft:oak_log", "minecraft:chest"]) assert.equal(icons.plan(id).kind, "block", id);
  assert.equal((await loadFont(src)).real, true, "the game's font");
});
