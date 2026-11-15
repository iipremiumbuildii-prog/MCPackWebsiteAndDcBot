// Draws a player's inventory (an inv.data event, see src/bridge/invdata.js) as a PNG in the style of the
// Minecraft inventory screen: the light grey panel with its bevelled edge, armour column + offhand, an info
// box, the 3 inventory rows with the hotbar below them, and the ender chest as a second section. Items show
// their picture (icons.js), the stack count bottom-right in white with the game's shadow, a durability bar
// when worn, and a purple glint when enchanted. Notes (no ender chest, a combat log, what was left out) go
// under the grids, wrapped. Everything is laid out in GUI pixels (the game's 176-wide screen) and drawn SCALE
// times bigger.
//
//   renderInventory(data, { icons, font, scale?, now? }) -> Promise<{ png: Buffer, width, height }>

import { createCanvas } from "@napi-rs/canvas";

export const SCALE = 3;
export const PANEL_W = 176;
const SLOT = 18;
const GRID_X = 7;
const C = {
  panel: "#c6c6c6",
  light: "#ffffff",
  dark: "#555555",
  edge: "#000000",
  slot: "#8b8b8b",
  slotDark: "#373737",
  locked: "#6b6b6b",
  label: "#404040",
  box: "#1d1d1d",
  white: "#ffffff",
  grey: "#aaaaaa",
  green: "#55ff55",
  live: "#2a8a2a",
  seen: "#5a5a5a",
  warn: "#aa0000",
};
const EQUIP_ROWS = ["head", "chest", "legs", "feet"];
const EMPTY = { head: "helmet", chest: "chestplate", legs: "leggings", feet: "boots", offhand: "shield" };
const LOCK = "sg:locked_slot";

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function agoText(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

export const isEnchanted = (it, icons) => Boolean(it.e?.length || it.sg?.length || it.g || icons?.glints?.(it.t));

/**
 * The layout's height in GUI pixels; `header` = 10 when the status needs its own line under the title, `notes` =
 * how many note lines go under the grids (noteLines).
 */
export function layoutHeight(data, header = 0, notes = 0) {
  const grids = 18 + header + (data.ec ? 230 : 162);
  return (notes ? grids + 4 + notes * 10 - 2 : grids) + 7;
}

/** `text` in lines of at most `max` GUI pixels, broken between words (a word too long for a line is cut, "..."). */
export function wrapText(text, font, max = PANEL_W - 16) {
  const w = (t) => font.width(t, 1);
  const cut = (t) => {
    let s = [...t];
    while (s.length && w(`${s.join("")}...`) > max) s = s.slice(0, -1);
    return `${s.join("")}...`;
  };
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (w(next) <= max) line = next;
    else {
      if (line) lines.push(line);
      line = w(word) <= max ? word : cut(word);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The lines under the grids, whole (wrapped, never cut) -> [{ t, color }]: no ender chest, the game's note (red: a
 * combat log), what was left out.
 */
export function noteLines(data, font) {
  const notes = [];
  if (!data.ec) notes.push([`Ender chest: ${data.ecNote || "not sent"}`, C.seen]);
  if (data.note) notes.push([data.note, C.warn]);
  if (data.cut) notes.push([`${data.cut} stack(s) left out (too many to send)`, C.seen]);
  else if (data.trim) notes.push(["Names / enchant lists shortened to fit", C.seen]);
  return notes.flatMap(([n, color]) => wrapText(n, font).map((t) => ({ t, color })));
}

const titleOf = (data) => `${data.name}'s inventory`;
const statusOf = (data, now) => (data.live ? "live" : `last seen ${agoText(data.taken, now)}`);

/** 10 when "<Name>'s inventory" and the status don't fit side by side on the title line, else 0. */
export function headerExtra(data, font, now = Date.now()) {
  return font.width(titleOf(data), 1) + 8 + font.width(statusOf(data, now), 1) <= PANEL_W - 16 ? 0 : 10;
}

function glinted(icon) {
  const c = createCanvas(icon.width, icon.height);
  const g = c.getContext("2d");
  g.drawImage(icon, 0, 0);
  g.globalCompositeOperation = "source-atop";
  const grad = g.createLinearGradient(0, 0, icon.width, icon.height);
  grad.addColorStop(0, "rgba(128,64,255,0.32)");
  grad.addColorStop(0.3, "rgba(196,150,255,0.58)");
  grad.addColorStop(0.45, "rgba(128,64,255,0.3)");
  grad.addColorStop(0.75, "rgba(190,140,255,0.5)");
  grad.addColorStop(1, "rgba(128,64,255,0.32)");
  g.fillStyle = grad;
  g.fillRect(0, 0, icon.width, icon.height);
  return c;
}

/** Durability colour like the game: green when new, through yellow, to red when nearly broken. */
function barColor(left) {
  const h = Math.max(0, Math.min(1, left)) * 120;
  return `hsl(${Math.round(h)}, 100%, 50%)`;
}

export async function renderInventory(data, { icons, font, scale = SCALE, now = Date.now() }) {
  const S = scale;
  const W = PANEL_W;
  const extra = headerExtra(data, font, now);
  const notes = noteLines(data, font);
  const H = layoutHeight(data, extra, notes.length);
  const canvas = createCanvas(W * S, H * S);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x * S, y * S, w * S, h * S);
  };
  const text = (t, x, y, color, opts = {}) => font.draw(g, t, Math.round(x * S), Math.round(y * S), (opts.px ?? 1) * S, color, opts);
  const textW = (t, px = 1) => font.width(t, px * S) / S;
  /** `t` cut (with "...") to at most `max` GUI pixels. */
  const fit = (t, max, px = 1) => {
    if (textW(t, px) <= max) return t;
    let s = [...t];
    while (s.length && textW(`${s.join("")}...`, px) > max) s = s.slice(0, -1);
    return `${s.join("")}...`;
  };

  // the panel: black outline with cut corners, white top-left bevel, dark bottom-right bevel
  rect(1, 0, W - 2, H, C.edge);
  rect(0, 1, W, H - 2, C.edge);
  rect(1, 1, W - 2, H - 2, C.panel);
  rect(1, 1, W - 3, 2, C.light);
  rect(1, 1, 2, H - 3, C.light);
  rect(3, H - 3, W - 4, 2, C.dark);
  rect(W - 3, 3, 2, H - 4, C.dark);
  rect(1, 1, 1, 1, C.edge);
  rect(W - 2, H - 2, 1, 1, C.edge);

  function slot(x, y, locked = false) {
    rect(x, y, SLOT, SLOT, C.light);
    rect(x, y, SLOT - 1, SLOT - 1, C.slotDark);
    rect(x + 1, y + 1, SLOT - 2, SLOT - 2, locked ? C.locked : C.slot);
  }

  async function item(it, x, y) {
    slot(x, y, it?.t === LOCK);
    if (!it) return;
    let pic = await icons.icon(it.t);
    if (isEnchanted(it, icons)) pic = glinted(pic);
    g.drawImage(pic, (x + 1) * S, (y + 1) * S, 16 * S, 16 * S);
    if (it.d) {
      const [dmg, max] = it.d;
      rect(x + 3, y + 14, 13, 2, C.edge);
      rect(x + 3, y + 14, Math.max(0, Math.round(13 - (dmg * 13) / max)), 1, barColor(1 - dmg / max));
    }
    if ((it.n ?? 1) > 1) {
      // like the game: the last digit ends on the slot's last inner pixel (x + 16) and its shadow falls on the
      // white edge; textW has no gap after the last glyph, so x + 17 (x + 18 put the digit on the edge itself)
      const n = String(it.n);
      text(n, x + 17 - textW(n), y + 10, C.white, { shadow: true });
    }
  }

  async function empty(key, x, y) {
    slot(x, y);
    const pic = await icons.picture?.(`textures/items/empty_armor_slot_${EMPTY[key]}`);
    if (pic) g.drawImage(pic, (x + 1) * S, (y + 1) * S, 16 * S, 16 * S);
  }

  // title: "<Name>'s inventory" and live / last seen - beside it when both fit, else on the next line
  const status = statusOf(data, now);
  const statusColor = data.live ? C.live : C.seen;
  if (extra) {
    text(fit(titleOf(data), W - 16), 8, 6, C.label);
    text(status, 8, 16, statusColor);
  } else {
    text(titleOf(data), 8, 6, C.label);
    text(status, W - 8 - textW(status), 6, statusColor);
  }
  const top = 18 + extra;

  // armour column, info box (the player model's place in the game), offhand
  const eq = new Map(data.eq.map((it) => [it.s, it]));
  for (const [i, key] of EQUIP_ROWS.entries()) {
    if (eq.has(key)) await item(eq.get(key), GRID_X, top + i * SLOT);
    else await empty(key, GRID_X, top + i * SLOT);
  }
  const off = { x: GRID_X + 8 * SLOT, y: top + 3 * SLOT };
  if (eq.has("offhand")) await item(eq.get("offhand"), off.x, off.y);
  else await empty("offhand", off.x, off.y);

  const box = { x: 28, y: top, w: off.x - 30, h: 4 * SLOT };
  rect(box.x, box.y, box.w, box.h, C.slotDark);
  rect(box.x + 1, box.y + 1, box.w - 1, box.h - 1, C.light);
  rect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, C.box);
  const inner = box.w - 10;
  const big = textW(data.name, 2) <= inner ? 2 : 1;
  text(fit(data.name, inner, big), box.x + 5, box.y + 5, C.white, { px: big, shadow: true });
  const enchanted = [...data.inv, ...data.eq, ...(data.ec ?? [])].filter((it) => isEnchanted(it, icons)).length;
  const lines = [
    [data.live ? "Online now" : "Offline", data.live ? C.green : C.grey],
    [`Slots used: ${data.inv.length}/36`, C.grey],
    [`Armour: ${data.eq.filter((it) => it.s !== "offhand").length}/4`, C.grey],
    [`Enchanted: ${enchanted}`, C.grey],
  ];
  let ly = box.y + 8 + 8 * big;
  for (const [t, color] of lines) {
    text(fit(t, inner), box.x + 5, ly, color, { shadow: true });
    ly += 10;
  }

  // inventory: slots 9-35 in three rows, then the hotbar (0-8) a little apart
  const inv = new Map(data.inv.map((it) => [it.s, it]));
  text("Inventory", 8, top + 76, C.label);
  for (let s = 9; s < 36; s++) await item(inv.get(s), GRID_X + ((s - 9) % 9) * SLOT, top + 86 + Math.floor((s - 9) / 9) * SLOT);
  for (let s = 0; s < 9; s++) await item(inv.get(s), GRID_X + s * SLOT, top + 144);

  let y = top + 162; // the hotbar's bottom edge
  if (data.ec) {
    const ey = top + 166;
    const ec = new Map(data.ec.map((it) => [it.s, it]));
    const shown = data.ec.filter((it) => it.t !== LOCK).length;
    const label = `${shown} stack${shown === 1 ? "" : "s"}`;
    text("Ender Chest", 8, ey, C.label);
    text(label, W - 8 - textW(label), ey, C.seen);
    for (let s = 0; s < 27; s++) await item(ec.get(s), GRID_X + (s % 9) * SLOT, ey + 10 + Math.floor(s / 9) * SLOT);
    y = ey + 64;
  }
  y += 4;
  for (const line of notes) {
    text(line.t, 8, y, line.color);
    y += 10;
  }
  return { png: await canvas.encode("png"), width: W * S, height: H * S };
}
