// Renders tools/ui/preview.png: vanilla (left) vs SkyGen dark theme (right) for
//  - an ActionForm at its real UI size (vanilla 225x200, dark = 360x224, what a 533x240 phone gets),
//  - the custom-form controls (dropdown closed/open, text box, toggle row, submit),
//  - a chest panel with slots, armour ghosts and the close button.
// Text uses the real Minecraft bitmap font (vanilla font/default8.png) and real colour-code colours.
// The title is drawn in the bitmap font too (the game will draw it in MinecraftTen).
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng, newImage } from './png.mjs';
import { GLOBAL_VARS } from './dark_theme.mjs';

const S = 2; // screen pixels per UI unit
export const MC = {
  0: [0, 0, 0], 1: [0, 0, 170], 2: [0, 170, 0], 3: [0, 170, 170], 4: [170, 0, 0], 5: [170, 0, 170], 6: [255, 170, 0], 7: [198, 198, 198],
  8: [85, 85, 85], 9: [68, 127, 255], a: [85, 255, 85], b: [85, 255, 255], c: [255, 85, 85], d: [255, 85, 255], e: [255, 255, 85], f: [255, 255, 255],
};

export function renderPreview({ vanillaDir, rpDir, outFile }) {
  const texCache = new Map();
  function tex(name, dark) {
    const key = name + (dark ? '#d' : '#v');
    if (texCache.has(key)) return texCache.get(key);
    let base = path.join(vanillaDir, 'textures', 'ui', name);
    if (dark && fs.existsSync(path.join(rpDir, 'textures', 'ui', name + '.png'))) base = path.join(rpDir, 'textures', 'ui', name);
    const img = decodePng(fs.readFileSync(base + '.png'));
    img.side = fs.existsSync(base + '.json') ? JSON.parse(fs.readFileSync(base + '.json', 'utf8')) : null;
    texCache.set(key, img);
    return img;
  }
  const font = decodePng(fs.readFileSync(path.join(vanillaDir, 'font', 'default8.png')));
  const glyphW = [];
  for (let c = 0; c < 256; c++) {
    const gx = (c % 16) * 8, gy = Math.floor(c / 16) * 8;
    let w = 0;
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) if (font.data[((gy + y) * 128 + gx + x) * 4 + 3] > 0) w = Math.max(w, x + 1);
    glyphW[c] = c === 32 ? 3 : w;
  }

  const W = 1240, H = 1240;
  const cv = newImage(W, H, [24, 26, 30, 255]);
  const put = (x, y, rgb, a = 1) => {
    if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
    const i = (y * W + x) * 4;
    cv.data[i] = Math.round(cv.data[i] * (1 - a) + rgb[0] * a);
    cv.data[i + 1] = Math.round(cv.data[i + 1] * (1 - a) + rgb[1] * a);
    cv.data[i + 2] = Math.round(cv.data[i + 2] * (1 - a) + rgb[2] * a);
  };
  const rect = (x, y, w, h, rgb, a = 1) => { for (let yy = 0; yy < h * S; yy++) for (let xx = 0; xx < w * S; xx++) put(x * S + xx, y * S + yy, rgb, a); };
  // draw src rect of texture into dest rect (UI units), nearest neighbour, optional colour multiply
  function blit(t, sx, sy, sw, sh, dx, dy, dw, dh, mul = [255, 255, 255], alpha = 1) {
    const pw = Math.round(dw * S), ph = Math.round(dh * S), ox = Math.round(dx * S), oy = Math.round(dy * S);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const tx = Math.min(t.width - 1, Math.floor(sx + ((x + 0.5) / pw) * sw));
      const ty = Math.min(t.height - 1, Math.floor(sy + ((y + 0.5) / ph) * sh));
      const i = (ty * t.width + tx) * 4;
      put(ox + x, oy + y, [t.data[i] * mul[0] / 255, t.data[i + 1] * mul[1] / 255, t.data[i + 2] * mul[2] / 255], (t.data[i + 3] / 255) * alpha);
    }
  }
  function image(name, dark, x, y, w, h, mul, alpha) {
    const t = tex(name, dark);
    if (!t.side || t.side.nineslice_size === undefined) return blit(t, 0, 0, t.width, t.height, x, y, w, h, mul, alpha);
    const base = t.side.base_size || [t.width, t.height];
    const k = t.width / base[0];
    const ns = t.side.nineslice_size;
    const [l, tp, r, b] = Array.isArray(ns) ? ns : [ns, ns, ns, ns];
    const sxs = [0, l * k, t.width - r * k, t.width], sys = [0, tp * k, t.height - b * k, t.height];
    const dxs = [x, x + l, x + w - r, x + w], dys = [y, y + tp, y + h - b, y + h];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const dw = dxs[i + 1] - dxs[i], dh = dys[j + 1] - dys[j];
      if (dw > 0 && dh > 0) blit(t, sxs[i], sys[j], sxs[i + 1] - sxs[i], sys[j + 1] - sys[j], dxs[i], dys[j], dw, dh, mul, alpha);
    }
  }
  // text with colour codes; returns width in UI units
  function textWidth(s) {
    let w = 0;
    for (let i = 0; i < s.length; i++) { if (s[i] === '§') { i++; continue; } const c = s.charCodeAt(i); w += (c < 256 ? glyphW[c] : 5) + 1; }
    return w;
  }
  function text(s, x, y, col, shadow = false) {
    let cx = x, cur = col, bold = false;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '§') { const k = s[++i]; if (MC[k]) { cur = MC[k]; bold = false; } else if (k === 'l') bold = true; else if (k === 'r') { cur = col; bold = false; } continue; }
      const c = s.charCodeAt(i) < 256 ? s.charCodeAt(i) : 63;
      const gx = (c % 16) * 8, gy = Math.floor(c / 16) * 8;
      for (const [ox, oy, cc] of shadow ? [[1, 1, cur.map((v) => v * 0.25)], [0, 0, cur]] : [[0, 0, cur]])
        for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++)
          if (font.data[((gy + yy) * 128 + gx + xx) * 4 + 3] > 0) {
            for (let b = 0; b <= (bold ? 1 : 0); b++) rect(cx + xx + ox + b, y + yy + oy, 1, 1, cc);
          }
      cx += glyphW[c] + 1 + (bold ? 1 : 0);
    }
    return cx - x;
  }
  // word wrap (carrying the active colour code to the next line, like the game)
  function wrap(s, maxW) {
    const out = [];
    for (const para of s.split('\n')) {
      let line = '', lastCode = '';
      for (const word of para.split(' ')) {
        const cand = line ? line + ' ' + word : word;
        if (textWidth(cand) <= maxW || !line) line = cand;
        else { out.push(line); line = lastCode + word; }
        for (const m of word.matchAll(/§[0-9a-fr]/g)) lastCode = m[0];
      }
      out.push(line);
    }
    return out;
  }
  const v = (name) => (GLOBAL_VARS[name] || null);
  const c255 = (arr) => arr.map((x) => Math.round(x * 255));
  const COLORS = {
    vanilla: { title: [77, 77, 77], btn: [77, 77, 77], locked: [77, 77, 77], border: [19, 19, 19] },
    dark: { title: c255(v('$title_text_color')), btn: c255(v('$light_button_default_text_color')), locked: c255(v('$light_button_locked_text_color')), border: [19, 19, 19] },
  };
  function backdrop(x, y, w, h) {
    for (let yy = 0; yy < h; yy++) {
      const t = yy / h;
      const col = t < 0.62 ? [120 + 60 * t, 165 + 40 * t, 255] : t < 0.66 ? [96, 160, 64] : [134, 96, 67];
      rect(x, y + yy, w, 1, col);
    }
  }
  function button(dark, state, x, y, w, h, label, icon) {
    const texName = { default: 'button_borderless_light', hover: 'button_borderless_lighthover', pressed: 'button_borderless_lightpressed', locked: 'disabledButtonNoBorder', checked: 'button_borderless_lightpressednohover' }[state];
    const C = COLORS[dark ? 'dark' : 'vanilla'];
    image(texName, dark, x + 1, y + 1, w - 2, h - 2);
    const border = state === 'hover' || state === 'pressed' ? [255, 255, 255] : C.border;
    image('focus_border_white', dark, x, y, w, h, border);
    const tcol = state === 'hover' || state === 'pressed' ? [255, 255, 255] : state === 'locked' ? C.locked : C.btn;
    const off = state === 'pressed' ? 1 : 0;
    if (label) {
      const lines = wrap(label, w - 6).slice(0, 2); // vanilla max_size [100%, 20] = two lines
      const top = y + h / 2 - (lines.length * 10) / 2 + 1 + off;
      lines.forEach((ln, i) => text(ln, Math.round(x + w / 2 - textWidth(ln) / 2), Math.round(top + i * 10), tcol));
    }
    return tcol;
  }
  const BUTTONS = [
    ['default', '§aCobblestone Gen\n§7Common - $25 - regrows in 3s', 'gen_cobblestone'],
    ['default', '§bIron Gen\n§7Rare - $1.83k - your best seller', 'gen_iron'],
    ['hover', '§dDiamond Gen §7(hover)\n§7Epic - $110k - 2 owned', 'gen_diamond'],
    ['pressed', '§6Netherite Gen §7(pressed)\n§eLegendary - $4.17M', 'gen_netherite'],
    ['default', '§cDelete this plot\n§7Cannot be undone', null],
    ['default', 'Plain default text\n§9blue §fwhite §7grey §8dark-grey(§8)', null],
    ['locked', 'Locked button', null],
  ];
  function actionForm(dark, x, y, fw, fh, label) {
    backdrop(x - 6, y - 16, fw + 12, fh + 22);
    text(label, x, y - 13, [255, 255, 255], true);
    // well + frame (frame drawn over the well like the game: control at 0.8 alpha behind the hollow frame)
    image('control', dark, x + 4, y + 4, fw - 8, fh - 8, undefined, 0.8);
    image('dialog_background_hollow_3', dark, x, y, fw, fh);
    const C = COLORS[dark ? 'dark' : 'vanilla'];
    const title = '§lGen Shop';
    text(title, Math.round(x + fw / 2 - textWidth(title) / 2), y + 9, C.title, dark);
    image('close_button_default', dark, x + fw - 20, y + 4, 15, 15);
    text('Pick a generator to buy:', x + 12, y + 26, [255, 255, 255]);
    const bx = x + 8 + 4 + 2, bw = fw - 16 - 4 - 4 - 5 - 2;
    let by = y + 38;
    const gap = dark ? 2 : 0;
    for (const [state, lab, icon] of BUTTONS) {
      if (by + 32 > y + fh - 8) break;
      let ix = bx;
      if (icon) {
        const ip = path.join(rpDir, 'textures', 'items', icon + '.png');
        if (fs.existsSync(ip)) { const t = decodePng(fs.readFileSync(ip)); blit(t, 0, 0, t.width, t.height, bx, by, 32, 32); }
        ix = bx + 34;
      }
      button(dark, state, ix, by, bw - (ix - bx), 32, lab);
      by += 32 + gap;
    }
    // scrollbar
    image('ScrollRail', dark, x + fw - 8 - 5, y + 25, 5, fh - 25 - 10);
    image('ScrollHandle', dark, x + fw - 8 - 5, y + 25, 5, 40);
  }
  function customControls(dark, x, y, w) {
    backdrop(x - 6, y - 16, w + 12, 150);
    text(dark ? 'DARK custom-form controls' : 'VANILLA custom-form controls', x, y - 13, [255, 255, 255], true);
    image('control', dark, x, y, w, 128, undefined, 0.8);
    const C = COLORS[dark ? 'dark' : 'vanilla'];
    text('§lSection header', x + 6, y + 4, [255, 255, 255]);
    image('list_item_divider_line_light', dark, x + 6, y + 16, w - 12, 1);
    text('Sell mode', x + 6, y + 22, [255, 255, 255]);
    // dropdown closed
    image('button_borderless_light', dark, x + 7, y + 33, w - 14, 18);
    image('focus_border_white', dark, x + 6, y + 32, w - 12, 20, C.border);
    text('Whole inventory', x + 14, y + 38, C.btn);
    image('dropdown_chevron', dark, x + w - 22, y + 36, 11, 11);
    // dropdown open (checked) + list
    image('button_borderless_lightpressednohover', dark, x + 7, y + 55, w - 14, 18);
    image('focus_border_white', dark, x + 6, y + 54, w - 12, 20, C.border);
    text('Hand only (open)', x + 14, y + 60, dark ? c255(v('$light_toggle_checked_default_text_color')) : [31, 31, 31]);
    image('dropdown_background', dark, x + 6, y + 74, w - 12, 22);
    image('dropDownHoverBG', dark, x + 8, y + 76, w - 16, 9);
    image('radio_on', dark, x + 10, y + 76, 9, 9);
    text('Hand only', x + 24, y + 77, [255, 255, 255]);
    image('radio_off', dark, x + 10, y + 86, 9, 9);
    text('Whole inventory', x + 24, y + 87, [255, 255, 255]);
    // text box
    image('edit_box_indent', dark, x + 6, y + 100, w / 2 - 10, 18);
    text('Amount...', x + 11, y + 105, [217, 217, 217]);
    image('toggle_on', dark, x + w / 2 + 4, y + 101, 30, 16);
    text('Auto sell', x + w / 2 + 38, y + 105, [255, 255, 255]);
  }
  function chest(dark, x, y) {
    backdrop(x - 6, y - 16, 188, 130);
    text(dark ? 'DARK container' : 'VANILLA container', x, y - 13, [255, 255, 255], true);
    image('dialog_background_opaque', dark, x, y, 176, 108);
    const C = COLORS[dark ? 'dark' : 'vanilla'];
    text('Large Chest', x + 8, y + 6, C.title);
    image('close_button_default', dark, x + 176 - 18, y + 2, 15, 15);
    const items = ['wand', 'gen_gold', null, 'sell_wand', null, null, 'gen_emerald', null, 'menu'];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) {
      image('cell_image', dark, x + 7 + c * 18, y + 17 + r * 18, 18, 18);
      const it = r === 0 ? items[c] : null;
      if (it) { const p = path.join(rpDir, 'textures', 'items', it + '.png'); if (fs.existsSync(p)) { const t = decodePng(fs.readFileSync(p)); blit(t, 0, 0, t.width, t.height, x + 8 + c * 18, y + 18, 16, 16); text('64', x + 8 + c * 18 + 5, y + 18 + 8, [255, 255, 255], true); } }
    }
    const ghosts = ['empty_armor_slot_helmet', 'empty_armor_slot_chestplate', 'empty_armor_slot_leggings', 'empty_armor_slot_boots', 'empty_armor_slot_shield'];
    ghosts.forEach((g, i) => { image('cell_image', dark, x + 7 + i * 18, y + 76, 18, 18); image(g, dark, x + 8 + i * 18, y + 77, 16, 16); });
    image('TabTopFront', dark, x + 110, y + 76, 24, 20); image('TabTopBack', dark, x + 136, y + 78, 24, 18);
    text('Tab', x + 114, y + 82, dark ? c255(v('$tab_checked_text_color')) : [77, 77, 77]);
  }

  // layout
  text('SkyGen UI theme preview   left: vanilla 1.26.51   right: dark theme (RP)   2 screen px per UI unit', 8, 4, [255, 255, 255], true);
  actionForm(false, 8, 30, 225, 200, 'VANILLA ActionForm 225x200');
  actionForm(true, 248, 30, 360, 256, 'DARK ActionForm at its cap 360x256 (533x240 phone: 360x224)');
  customControls(false, 8, 316, 225);
  customControls(true, 248, 316, 225);
  chest(false, 8, 488);
  chest(true, 248, 488);
  fs.writeFileSync(outFile, encodePng(cv));
  return outFile;
}

// WCAG contrast ratio helpers (for the verify report)
export function relLum([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const la = relLum(a), lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

if (process.argv[1] && process.argv[1].endsWith('preview_ui.mjs')) {
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const root = path.resolve(here, '..', '..');
  const out = renderPreview({ vanillaDir: path.resolve(root, '..', 'vanilla', 'rp'), rpDir: path.join(root, 'RP'), outFile: path.join(here, 'preview.png') });
  console.log('wrote ' + out);
}
