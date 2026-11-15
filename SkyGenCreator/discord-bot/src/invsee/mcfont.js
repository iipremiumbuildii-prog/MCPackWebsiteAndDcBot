// Minecraft's own bitmap font for the inventory picture: font/default8.png from the game's packs (16 x 16
// cells of 8 x 8, character code = cell index, widths measured from the pixels like the game does). Without
// the game files the bot's 5x7 pixel font (capitals only) stands in, so text is still drawn on any host.
//
//   loadFont(source) -> font { width(text, px), draw(g, text, x, y, px, color, { shadow }) , real }
//   x, y = top-left; px = output pixels per font pixel; shadow: true = the game's shadow (colour / 4, 1 px
//   down-right) or a colour.

import { createCanvas } from "@napi-rs/canvas";
import { drawPixelText, pixelTextWidth } from "../discord/pixel-font.js";

const shadowOf = (color) => {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return "#3f3f3f";
  const n = parseInt(m[1], 16);
  const q = (v) => Math.floor(v / 4);
  return `rgb(${q((n >> 16) & 255)},${q((n >> 8) & 255)},${q(n & 255)})`;
};

/** The stand-in: the bot's pixel font (7 px tall, top-aligned like the game font's 8). */
export function pixelFont() {
  return {
    real: false,
    height: 8,
    width: (text, px) => pixelTextWidth(String(text).toUpperCase(), px),
    draw(g, text, x, y, px, color, { shadow = false } = {}) {
      const sh = shadow === true ? shadowOf(color) : shadow || null;
      return drawPixelText(g, text, x, y, px, color, { shadow: sh });
    },
  };
}

export async function loadFont(source) {
  const im = source ? await source.image("font/default8") : null;
  if (!im || im.w < 128 || im.w !== im.h) return pixelFont();
  const cell = im.w / 16;
  const sheet = createCanvas(im.w, im.h);
  const sg = sheet.getContext("2d");
  sg.drawImage(im.img, 0, 0);
  const alpha = sg.getImageData(0, 0, im.w, im.h).data;
  const widths = new Array(256).fill(0);
  for (let code = 0; code < 256; code++) {
    const cx = (code % 16) * cell;
    const cy = Math.floor(code / 16) * cell;
    let right = -1;
    for (let x = cell - 1; x >= 0 && right < 0; x--) {
      for (let y = 0; y < cell; y++) {
        if (alpha[((cy + y) * im.w + cx + x) * 4 + 3] > 0) {
          right = x;
          break;
        }
      }
    }
    widths[code] = right < 0 ? 0 : right + 1;
  }
  widths[32] = 4 * (cell / 8) - 1; // a space is 4 wide with its gap, like the game
  const tinted = new Map();
  const sheetIn = (color) => {
    if (!tinted.has(color)) {
      const c = createCanvas(im.w, im.h);
      const g = c.getContext("2d");
      g.drawImage(sheet, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = color;
      g.fillRect(0, 0, im.w, im.h);
      tinted.set(color, c);
    }
    return tinted.get(color);
  };
  const scaleOf = (px) => px / (cell / 8);
  const codeOf = (ch) => {
    const n = ch.codePointAt(0);
    return n < 256 && (widths[n] || n === 32) ? n : 63; // "?" for anything the sheet does not have
  };
  const width = (text, px) => {
    let w = 0;
    for (const ch of String(text)) w += (widths[codeOf(ch)] + 1) * scaleOf(px);
    return Math.max(0, w - scaleOf(px));
  };
  function run(g, text, x, y, px, color) {
    const s = sheetIn(color);
    const k = scaleOf(px);
    let at = x;
    for (const ch of String(text)) {
      const code = codeOf(ch);
      const w = widths[code];
      if (code !== 32) g.drawImage(s, (code % 16) * cell, Math.floor(code / 16) * cell, w, cell, at, y, w * k, cell * k);
      at += (w + 1) * k;
    }
  }
  return {
    real: true,
    height: 8,
    width,
    draw(g, text, x, y, px, color, { shadow = false } = {}) {
      const was = g.imageSmoothingEnabled;
      g.imageSmoothingEnabled = false;
      if (shadow) run(g, text, x + px, y + px, px, shadow === true ? shadowOf(color) : shadow);
      run(g, text, x, y, px, color);
      g.imageSmoothingEnabled = was;
      return width(text, px);
    },
  };
}
