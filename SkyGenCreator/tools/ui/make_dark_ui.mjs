// Generates the SkyGen dark UI theme into RP/ from the extracted vanilla 1.26.51 resources.
//   node tools/ui/make_dark_ui.mjs            (writes RP/textures/ui/*.png + sidecars, RP/ui/_global_variables.json)
//   node tools/ui/make_dark_ui.mjs --dry      (report only)
// RP/ui/server_form.json is hand-written (not generated). Verify everything with tools/ui/verify_ui.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from './png.mjs';
import { parseJsonc } from './jsonc.mjs';
import { TEXTURES, BUTTONS, SOLID, GLOBAL_VARS, tint, surfaceMap, ghostMap, GLYPHBOX_BG, GLYPH_LIGHT } from './dark_theme.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ROOT = path.resolve(HERE, '..', '..');
const VANILLA = path.resolve(ROOT, '..', 'vanilla', 'rp');
const RP = path.join(ROOT, 'RP');
const DRY = process.argv.includes('--dry');

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const chroma = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

function transform(name, mode, img) {
  const out = new Uint8Array(img.data);
  const n = img.width * img.height;
  let kept = 0;
  if (mode === 'button') {
    const spec = BUTTONS[name];
    if (img.width !== 4 || img.height !== 4) throw new Error(name + ': expected 4x4');
    // the hand-made layout must split pixels exactly like the vanilla texture does
    const cls = new Map();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const i = (y * 4 + x) * 4;
      const key = Array.from(img.data.subarray(i, i + 4)).join(',');
      const letter = spec.layout[y][x];
      if (cls.has(key) && cls.get(key) !== letter) throw new Error(`${name}: layout letter ${letter} at ${x},${y} disagrees with vanilla pixel classes`);
      cls.set(key, letter);
      const [r, g, b] = tint(spec.pal[letter]);
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
    return { data: out, kept };
  }
  let bg = null;
  if (mode === 'glyphbox') {
    const count = new Map();
    for (let p = 0; p < n; p++) {
      if (img.data[p * 4 + 3] < 128) continue;
      const k = Array.from(img.data.subarray(p * 4, p * 4 + 3)).join(',');
      count.set(k, (count.get(k) || 0) + 1);
    }
    bg = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2], a = img.data[i + 3];
    const L = lum(r, g, b);
    const grey = chroma(r, g, b) <= 24;
    let rgb = null;
    if (mode === 'surface') {
      const L2 = surfaceMap(L);
      if (grey) rgb = tint(L2);
      else kept++; // coloured pixels (green hover tabs, red slot) stay vanilla so hover/error states stay obvious
    } else if (mode === 'ghost') {
      if (grey) rgb = tint(ghostMap(L)); else kept++;
    } else if (mode === 'glyph') {
      if (grey && a > 0 && L < 160) rgb = tint(GLYPH_LIGHT); else if (a > 0 && !grey) kept++;
    } else if (mode === 'glyphbox') {
      if (a === 0) continue;
      const k = `${r},${g},${b}`;
      if (k === bg) rgb = tint(GLYPHBOX_BG(name));
      else if (grey) rgb = /pressed|press/i.test(name) ? [255, 255, 255] : tint(GLYPH_LIGHT);
      else kept++;
    } else if (mode === 'solid') {
      if (a > 0) rgb = SOLID[name];
    } else throw new Error('unknown mode ' + mode);
    if (rgb) { out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2]; }
  }
  return { data: out, kept };
}

function meanLum(data, n) {
  let s = 0, w = 0;
  for (let p = 0; p < n; p++) { const a = data[p * 4 + 3] / 255; s += a * lum(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]); w += a; }
  return w ? Math.round(s / w) : -1;
}

const report = [];
const outDir = path.join(RP, 'textures', 'ui');
if (!DRY) fs.mkdirSync(outDir, { recursive: true });
for (const [name, mode] of Object.entries(TEXTURES)) {
  const src = path.join(VANILLA, 'textures', 'ui', name + '.png');
  if (!fs.existsSync(src)) throw new Error('vanilla texture missing: ' + src);
  const img = decodePng(fs.readFileSync(src));
  const { data, kept } = transform(name, mode, img);
  const n = img.width * img.height;
  report.push(`${name.padEnd(46)} ${mode.padEnd(8)} ${String(img.width + 'x' + img.height).padEnd(7)} lum ${String(meanLum(img.data, n)).padStart(3)} -> ${String(meanLum(data, n)).padStart(3)}${kept ? '  (kept ' + kept + ' coloured px)' : ''}`);
  if (DRY) continue;
  fs.writeFileSync(path.join(outDir, name + '.png'), encodePng({ width: img.width, height: img.height, data }));
  const side = path.join(VANILLA, 'textures', 'ui', name + '.json');
  if (fs.existsSync(side)) fs.copyFileSync(side, path.join(outDir, name + '.json'));
}

// _global_variables.json: full faithful copy of vanilla with the text colours above changed.
const gv = parseJsonc(fs.readFileSync(path.join(VANILLA, 'ui', '_global_variables.json'), 'utf8'));
for (const [k, v] of Object.entries(GLOBAL_VARS)) {
  if (!(k in gv)) throw new Error('vanilla _global_variables.json has no ' + k);
  gv[k] = v;
}
if (!DRY) fs.writeFileSync(path.join(RP, 'ui', '_global_variables.json'), JSON.stringify(gv, null, 2) + '\n');

console.log(report.join('\n'));
console.log(`\n${Object.keys(TEXTURES).length} textures, ${Object.keys(GLOBAL_VARS).length} global variables changed${DRY ? ' (dry run, nothing written)' : ''}`);
