// Offline verification of the SkyGen dark UI theme (RP/ui + RP/textures/ui). Read-only except preview.png.
//   node tools/ui/verify_ui.mjs          -> exit code 1 on any ERROR
// Checks
//  1. every JSON we ship parses (JSON-UI comments allowed); notes files that are not strict JSON
//  2. every "@namespace.control" / "namespace.control" reference in RP/ui resolves to a control that
//     exists in vanilla ui/*.json or in our files; every "$variable" we read is defined somewhere
//  3. every "textures/..." path referenced in RP/ui exists (RP or vanilla)
//  4. every PNG under RP/textures/ui decodes (CRC-checked), overrides a vanilla texture of the SAME size,
//     and carries the vanilla nine-slice sidecar byte-for-byte (or none, when vanilla has none)
//  5. RP/ui/_global_variables.json is vanilla + exactly the changes listed in dark_theme.mjs
//  6. RP/ui/server_form.json: each overridden element vs vanilla -> list of changed paths, and every
//     vanilla "#binding" of that element is still present
//  7. contrast table (WCAG ratio) of each colour code on vanilla vs dark buttons
//  8. renders tools/ui/preview.png
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseJsonc } from './jsonc.mjs';
import { decodePng } from './png.mjs';
import { TEXTURES, GLOBAL_VARS, BTN, tint } from './dark_theme.mjs';
import { renderPreview, contrast, MC } from './preview_ui.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ROOT = path.resolve(HERE, '..', '..');
const RP = path.join(ROOT, 'RP');
const VAN = path.resolve(ROOT, '..', 'vanilla', 'rp');
let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log('ERROR ' + m); };
const warn = (m) => { warnings++; console.log('WARN  ' + m); };
const info = (m) => console.log('      ' + m);
const section = (m) => console.log('\n== ' + m);

function walkFiles(dir, filter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walkFiles(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

// ---------- 1. parse ----------
section('1. JSON parse');
const shipped = walkFiles(path.join(RP, 'ui'), (p) => p.endsWith('.json')).concat(walkFiles(path.join(RP, 'textures', 'ui'), (p) => p.endsWith('.json')));
const parsed = new Map();
for (const f of shipped) {
  const src = fs.readFileSync(f, 'utf8');
  try {
    parsed.set(f, parseJsonc(src));
    try { JSON.parse(src.replace(/^﻿/, '')); } catch { info(`${rel(f)} parses only as JSON-UI (comments / trailing commas)`); }
  } catch (e) { err(`${rel(f)} does not parse: ${e.message}`); }
}
info(`${parsed.size}/${shipped.length} JSON files parse`);

// ---------- vanilla control index ----------
const vanillaUi = walkFiles(path.join(VAN, 'ui'), (p) => p.endsWith('.json'));
const controls = new Map(); // namespace -> Map(name -> {file, def})
const vanillaVars = new Set();
const vanillaByNs = new Map();
function indexFile(file, j, isOurs) {
  if (!j || typeof j !== 'object') return;
  const ns = j.namespace;
  const collectVars = (node) => {
    if (Array.isArray(node)) node.forEach(collectVars);
    else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) {
      if (k.startsWith('$')) vanillaVars.add(k.split('|')[0]);
      collectVars(v);
    }
  };
  collectVars(j);
  if (!ns) return;
  if (!controls.has(ns)) controls.set(ns, new Map());
  for (const [k, v] of Object.entries(j)) {
    if (k === 'namespace') continue;
    const name = k.split('@')[0];
    controls.get(ns).set(name, { file, def: v, key: k, ours: isOurs });
    if (!isOurs) { if (!vanillaByNs.has(ns)) vanillaByNs.set(ns, new Map()); vanillaByNs.get(ns).set(name, { key: k, def: v, file }); }
  }
}
for (const f of vanillaUi) { try { indexFile(f, parseJsonc(fs.readFileSync(f, 'utf8')), false); } catch (e) { warn(`vanilla ${path.basename(f)} unreadable: ${e.message}`); } }
const globalVars = parseJsonc(fs.readFileSync(path.join(VAN, 'ui', '_global_variables.json'), 'utf8'));
for (const k of Object.keys(globalVars)) vanillaVars.add(k);
const ourUi = [...parsed.keys()].filter((f) => f.includes(path.join('RP', 'ui')));
for (const f of ourUi) indexFile(f, parsed.get(f), true);
info(`vanilla index: ${vanillaUi.length} ui files, ${controls.size} namespaces`);

// ---------- 2. references ----------
section('2. control + variable references in RP/ui');
function resolves(ref, curNs) {
  let r = ref.replace(/^@/, '');
  let ns = curNs, name = r;
  const dot = r.indexOf('.');
  if (dot > 0) { ns = r.slice(0, dot); name = r.slice(dot + 1); }
  name = name.split('/')[0];
  return controls.has(ns) && controls.get(ns).has(name);
}
let refCount = 0, varCount = 0;
for (const f of ourUi) {
  const j = parsed.get(f);
  if (!j || !j.namespace) continue;
  const ns = j.namespace;
  const definedHere = new Set();
  const collect = (node) => {
    if (Array.isArray(node)) node.forEach(collect);
    else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { if (k.startsWith('$')) definedHere.add(k.split('|')[0]); collect(v); }
  };
  collect(j);
  const visit = (node, where) => {
    if (Array.isArray(node)) { node.forEach((v, i) => visit(v, where + '[' + i + ']')); return; }
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      const at = k.indexOf('@');
      if (at > 0) {
        const parent = k.slice(at + 1);
        if (!parent.startsWith('$')) { refCount++; if (!resolves(parent, ns)) err(`${rel(f)} ${where}/${k}: parent control "${parent}" not found`); }
      }
      if (typeof v === 'string') {
        if (/^@[A-Za-z0-9_\-]+(\.[A-Za-z0-9_\-/]+)?$/.test(v)) { refCount++; if (!resolves(v, ns)) err(`${rel(f)} ${where}/${k}: "${v}" not found`); }
        else if (/^[a-z_][a-z0-9_\-]*\.[a-z_][a-z0-9_\-]*$/i.test(v) && controls.has(v.split('.')[0])) { refCount++; if (!resolves(v, ns)) err(`${rel(f)} ${where}/${k}: "${v}" not found`); }
        for (const m of v.matchAll(/\$[A-Za-z0-9_]+/g)) {
          varCount++;
          if (!vanillaVars.has(m[0]) && !definedHere.has(m[0])) err(`${rel(f)} ${where}/${k}: variable ${m[0]} is never defined (vanilla or this file)`);
        }
      }
      visit(v, where + '/' + k);
    }
  };
  visit(j, '');
}
info(`${refCount} control references and ${varCount} variable uses checked`);

// ---------- 3. texture paths ----------
section('3. texture paths referenced from RP/ui');
let texRefs = 0;
for (const f of ourUi) {
  const txt = JSON.stringify(parsed.get(f));
  for (const m of txt.matchAll(/"(textures\/[^"]+)"/g)) {
    texRefs++;
    const t = m[1].replace(/\.(png|tga|jpg)$/, '');
    const ok = ['.png', '.tga', '.jpg'].some((e) => fs.existsSync(path.join(RP, t + e)) || fs.existsSync(path.join(VAN, t + e)));
    if (!ok) err(`${rel(f)} references missing texture ${m[1]}`);
  }
}
info(`${texRefs} texture references checked`);

// ---------- 4. PNGs ----------
section('4. RP/textures/ui PNGs vs vanilla');
const pngs = walkFiles(path.join(RP, 'textures', 'ui'), (p) => p.endsWith('.png'));
let pngOk = 0;
for (const p of pngs) {
  const name = path.basename(p, '.png');
  const vp = path.join(VAN, 'textures', 'ui', name + '.png');
  let img;
  try { img = decodePng(fs.readFileSync(p)); } catch (e) { err(`${rel(p)} does not decode: ${e.message}`); continue; }
  if (!fs.existsSync(vp)) { warn(`${rel(p)} has no vanilla counterpart (new texture, overrides nothing)`); continue; }
  const v = decodePng(fs.readFileSync(vp));
  if (v.width !== img.width || v.height !== img.height) { err(`${rel(p)} is ${img.width}x${img.height}, vanilla is ${v.width}x${v.height}`); continue; }
  // alpha must be unchanged (shape of nine-slice borders / glyphs preserved)
  let alphaDiff = 0;
  for (let i = 3; i < img.data.length; i += 4) if (Math.abs(img.data[i] - v.data[i]) > 0 && !(TEXTURES[name] === 'button')) alphaDiff++;
  if (alphaDiff) err(`${rel(p)} changes alpha of ${alphaDiff} px`);
  const vs = path.join(VAN, 'textures', 'ui', name + '.json');
  const os = path.join(RP, 'textures', 'ui', name + '.json');
  if (fs.existsSync(vs)) {
    if (!fs.existsSync(os)) err(`${rel(p)} is missing the nine-slice sidecar ${name}.json`);
    else if (!fs.readFileSync(vs).equals(fs.readFileSync(os))) err(`${name}.json differs from the vanilla sidecar`);
    else {
      const sj = parseJsonc(fs.readFileSync(os, 'utf8'));
      const base = sj.base_size || [img.width, img.height];
      const kx = img.width / base[0], ky = img.height / base[1];
      const ns = Array.isArray(sj.nineslice_size) ? sj.nineslice_size : [sj.nineslice_size, sj.nineslice_size, sj.nineslice_size, sj.nineslice_size];
      // same size + byte-identical sidecar = identical nine-slice behaviour to vanilla; only note vanilla quirks
      if (sj.nineslice_size !== undefined && ((ns[0] + ns[2]) * kx > img.width || (ns[1] + ns[3]) * ky > img.height)) info(`${name}: nine-slice ${JSON.stringify(sj.nineslice_size)} overlaps on ${img.width}x${img.height} (vanilla quirk, unchanged)`);
    }
  } else if (fs.existsSync(os)) err(`${name}.json exists but vanilla has no sidecar`);
  if (!(name in TEXTURES)) warn(`${rel(p)} is not listed in dark_theme.mjs (hand-made or stale?)`);
  pngOk++;
}
for (const name of Object.keys(TEXTURES)) if (!fs.existsSync(path.join(RP, 'textures', 'ui', name + '.png'))) err(`dark_theme.mjs lists ${name} but RP/textures/ui/${name}.png is missing (run make_dark_ui.mjs)`);
for (const j of walkFiles(path.join(RP, 'textures', 'ui'), (p) => p.endsWith('.json'))) if (!fs.existsSync(j.replace(/\.json$/, '.png'))) err(`${rel(j)} is a sidecar without a PNG`);
info(`${pngOk}/${pngs.length} PNGs decode, match vanilla size/alpha and sidecar`);

// ---------- 5. global variables ----------
section('5. _global_variables.json');
const gvPath = path.join(RP, 'ui', '_global_variables.json');
if (!fs.existsSync(gvPath)) err('RP/ui/_global_variables.json missing');
else {
  const ours = parsed.get(gvPath);
  const changed = [];
  for (const [k, v] of Object.entries(globalVars)) {
    if (!(k in ours)) { err(`_global_variables.json drops vanilla variable ${k}`); continue; }
    if (JSON.stringify(ours[k]) !== JSON.stringify(v)) {
      changed.push(k);
      const nv = ours[k];
      if (!Array.isArray(nv) || nv.length !== (Array.isArray(v) ? v.length : -1) || nv.some((x) => typeof x !== 'number' || x < 0 || x > 1)) err(`${k} = ${JSON.stringify(nv)} is not a valid colour like vanilla ${JSON.stringify(v)}`);
    }
  }
  for (const k of Object.keys(ours)) if (!(k in globalVars)) err(`_global_variables.json adds unknown variable ${k}`);
  const expected = Object.keys(GLOBAL_VARS).sort().join(',');
  if (changed.sort().join(',') !== expected) err(`changed variables ${changed.join(',')} != dark_theme.mjs list`);
  info(`${Object.keys(ours).length} variables (vanilla has ${Object.keys(globalVars).length}); ${changed.length} changed:`);
  for (const k of changed) info(`  ${k.padEnd(44)} ${JSON.stringify(globalVars[k])} -> ${JSON.stringify(ours[k])}`);
}

// ---------- 6. server_form.json vs vanilla ----------
section('6. server_form.json element diff vs vanilla');
function diff(a, b, p, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) diff(a[k], b[k], p + (Array.isArray(a) ? `[${k}]` : `/${k}`), out);
  } else out.push(`${p}: ${a === undefined ? '(absent)' : JSON.stringify(a)} -> ${b === undefined ? '(absent)' : JSON.stringify(b)}`);
  return out;
}
const hashes = (o) => new Set((JSON.stringify(o).match(/#[A-Za-z0-9_]+/g) || []));
for (const f of ourUi) {
  const j = parsed.get(f);
  if (!j || !j.namespace || path.basename(f) === 'hud_screen.json') continue;
  const van = vanillaByNs.get(j.namespace) || new Map();
  info(`${rel(f)} (namespace ${j.namespace})`);
  for (const [k, def] of Object.entries(j)) {
    if (k === 'namespace') continue;
    const name = k.split('@')[0];
    const v = van.get(name);
    if (!v) { info(`  + ${k} (new control)`); continue; }
    if (v.key !== k) err(`${k}: key differs from vanilla "${v.key}" (inheritance would change)`);
    const d = diff(v.def, def, '', []);
    info(`  ~ ${k}: ${d.length ? d.length + ' change(s)' : 'identical'}`);
    for (const line of d) info(`      ${line}`);
    for (const h of hashes(v.def)) if (!hashes(def).has(h)) err(`${k}: vanilla binding ${h} missing`);
  }
}

// ---------- hud_screen untouched ----------
section('hud_screen.json (not restyled)');
const hud = path.join(RP, 'ui', 'hud_screen.json');
if (fs.existsSync(hud)) info(`present, parses=${parsed.has(hud)}, sha1 ${crypto.createHash('sha1').update(fs.readFileSync(hud)).digest('hex').slice(0, 12)}`);
else err('RP/ui/hud_screen.json missing');

// ---------- 7. contrast ----------
section('7. contrast ratio of colour-code text (WCAG, >=4.5 good, >=3 ok for large/bold)');
const bgs = {
  'vanilla btn': [198, 198, 198], 'dark btn': tint(BTN.fill),
  'vanilla hover': [33, 131, 6], 'dark hover': tint(BTN.hover),
  'dark pressed': tint(BTN.pressed), 'dark frame': tint(60),
};
const names = { f: 'white', 7: 'grey', a: 'green', b: 'aqua', e: 'yellow', 6: 'gold', d: 'pink', c: 'red', 9: 'blue', 2: 'dk green', 3: 'dk aqua', 5: 'purple', 4: 'dk red', 8: 'dk grey', 1: 'dk blue' };
const cols = Object.keys(bgs);
info('code          ' + cols.map((c) => c.padStart(13)).join(''));
for (const [code, label] of Object.entries(names)) {
  info(`§${code} ${label.padEnd(9)} ` + cols.map((c) => contrast(MC[code], bgs[c]).toFixed(1).padStart(13)).join(''));
}
const def = GLOBAL_VARS.$light_button_default_text_color.map((x) => Math.round(x * 255));
info(`default text ${JSON.stringify(def)} on dark btn: ${contrast(def, tint(BTN.fill)).toFixed(1)}  (vanilla 0.3 grey on 198: ${contrast([77, 77, 77], [198, 198, 198]).toFixed(1)})`);

// ---------- 8. preview ----------
section('8. preview');
try {
  const out = renderPreview({ vanillaDir: VAN, rpDir: RP, outFile: path.join(HERE, 'preview.png') });
  info('wrote ' + rel(out));
} catch (e) { err('preview failed: ' + e.stack); }

console.log(`\n${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
