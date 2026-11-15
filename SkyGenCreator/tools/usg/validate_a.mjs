// Validates a USG catalog half.  Usage: node validate_a.mjs [catalog_a.json] [A-L]
// Checks: exact schema; every function in the letter range present exactly once (functions.tsv), no extras;
// usg id = the block whose on_tick runs that function; command matches TSV; block/item ids exist in the
// vanilla-data 1.26.51 MinecraftBlockTypes / MinecraftItemTypes enums; kind/proposal rules; and a legacy-decode
// cross-check (Bedrock data-value semantics) that flags any block that differs from what the command places
// unless the notes explain it ("ORIGINAL MISMATCH:" / "ORIGINAL BROKEN:").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCR = path.resolve(here, '..', '..', '..');
const USG = path.join(SCR, 'usg');
const VD = path.join(SCR, 'skygen', 'check', 'node_modules', '@minecraft', 'vanilla-data', 'lib');
const file = path.resolve(here, process.argv[2] || 'catalog_a.json');
const [lo, hi] = (process.argv[3] || 'A-L').toLowerCase().split('-');

const errors = [], warns = [];
const err = m => errors.push(m), warn = m => warns.push(m);

// ---- vanilla id sets: only the enum bodies ----
function enumIds(f, enumName) {
  const src = fs.readFileSync(path.join(VD, f), 'utf8');
  const start = src.indexOf(`export declare enum ${enumName} {`);
  if (start < 0) throw new Error('enum not found ' + enumName);
  const body = src.slice(start, src.indexOf('}', start));
  return new Set([...body.matchAll(/=\s*"(minecraft:[a-z0-9_]+)"/g)].map(m => m[1]));
}
const BLOCKS = enumIds('mojang-block.d.ts', 'MinecraftBlockTypes');
const ITEMS = enumIds('mojang-item.d.ts', 'MinecraftItemTypes');

// ---- source data ----
const tsv = fs.readFileSync(path.join(USG, 'functions.tsv'), 'utf8').split(/\r?\n/).filter(Boolean)
  .map(l => { const i = l.indexOf('\t'); return { fn: l.slice(0, i), command: l.slice(i + 1).trim() }; });
const inRange = fn => { const c = fn[0].toLowerCase(); return c >= lo && c <= hi; };
const wanted = tsv.filter(t => inRange(t.fn) && t.fn !== 'Ultimate_SkyGen_Generator_Pack_V2');
const fnToBlock = new Map();
for (const f of fs.readdirSync(path.join(USG, 'bp', 'blocks'))) {
  const b = JSON.parse(fs.readFileSync(path.join(USG, 'bp', 'blocks', f), 'utf8'))['minecraft:block'];
  for (const c of b.events?.on_tick?.run_command?.command ?? []) {
    const m = c.match(/^\s*function\s+(\S+)/);
    if (m) { if (!fnToBlock.has(m[1])) fnToBlock.set(m[1], []); fnToBlock.get(m[1]).push(b.description.identifier); }
  }
}
const give = new Set(fs.readFileSync(path.join(USG, 'bp', 'functions', 'Ultimate_SkyGen_Generator_Pack_V2.mcfunction'), 'utf8')
  .split(/\r?\n/).map(l => (l.match(/give @s (\S+)/) || [])[1]).filter(Boolean));

// ---- Bedrock legacy data-value decode ----
const COL = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const WOOD = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];
const SLAB1 = ['smooth_stone', 'sandstone', 'petrified_oak', 'cobblestone', 'brick', 'stone_brick', 'quartz', 'nether_brick'];
const SLAB2 = ['red_sandstone', 'purpur', 'prismarine', 'dark_prismarine', 'prismarine_brick', 'mossy_cobblestone', 'smooth_sandstone', 'red_nether_brick'];
const T = {
  stone: ['stone', 'granite', 'polished_granite', 'diorite', 'polished_diorite', 'andesite', 'polished_andesite'],
  dirt: ['dirt', 'coarse_dirt'], sand: ['sand', 'red_sand'],
  planks: WOOD.map(w => w + '_planks'), sapling: WOOD.map(w => w + '_sapling'), wood: WOOD.map(w => w + '_wood'),
  leaves: WOOD.slice(0, 4).map(w => w + '_leaves'), leaves2: ['acacia_leaves', 'dark_oak_leaves'],
  wooden_slab: WOOD.map(w => w + '_slab'), double_wooden_slab: WOOD.map(w => w + '_double_slab'),
  stone_block_slab: SLAB1.map(s => s + '_slab'), double_stone_block_slab: SLAB1.map(s => s + '_double_slab'),
  stone_block_slab2: SLAB2.map(s => s + '_slab'), double_stone_block_slab2: SLAB2.map(s => s + '_double_slab'),
  red_flower: ['poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley'],
  double_plant: ['sunflower', 'lilac', 'tall_grass', 'large_fern', 'rose_bush', 'peony'],
  tallgrass: ['short_grass', 'short_grass', 'fern', 'short_grass'],
  monster_egg: ['infested_stone', 'infested_cobblestone', 'infested_stone_bricks', 'infested_mossy_stone_bricks', 'infested_cracked_stone_bricks', 'infested_chiseled_stone_bricks'],
  stonebrick: ['stone_bricks', 'mossy_stone_bricks', 'cracked_stone_bricks', 'chiseled_stone_bricks', 'smooth_stone_bricks'],
  quartz_block: ['quartz_block', 'chiseled_quartz_block', 'quartz_pillar', 'smooth_quartz'],
  sandstone: ['sandstone', 'chiseled_sandstone', 'cut_sandstone', 'smooth_sandstone'],
  red_sandstone: ['red_sandstone', 'chiseled_red_sandstone', 'cut_red_sandstone', 'smooth_red_sandstone'],
  prismarine: ['prismarine', 'dark_prismarine', 'prismarine_bricks'],
  purpur_block: ['purpur_block', 'purpur_block', 'purpur_pillar'],
  cobblestone_wall: ['cobblestone_wall', 'mossy_cobblestone_wall'],
  concrete_powder: COL.map(c => c + '_concrete_powder'), stained_hardened_clay: COL.map(c => c + '_terracotta'),
  stained_glass: COL.map(c => c + '_stained_glass'), stained_glass_pane: COL.map(c => c + '_stained_glass_pane'),
};
T.sponge = ['sponge', 'wet_sponge'];
const RENAME = { grass: 'grass_block', yellow_flower: 'dandelion', skull: 'skeleton_skull' };
function decode(command) {
  const m = command.match(/^setblock\s+\S+\s+([a-z0-9_]+)(?:\s+(\d+))?\s*$/);
  if (!m) return null;
  const [, id, d] = m, data = d ? +d : 0;
  if (T[id]) return T[id][data] ?? `${id}#${data}?`;
  if (d && data !== 0) return `${id}#${data}?`;
  return RENAME[id] ?? id;
}

// ---- checks ----
const cat = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(cat)) { console.error('catalog is not an array'); process.exit(1); }
const KEYS = ['usg', 'fn', 'command', 'name', 'block', 'item', 'kind', 'proposal', 'notes'];
const KINDS = new Set(['full', 'shape', 'noitem', 'broken']);
const seenFn = new Map(), seenUsg = new Map();
const byKind = {};
for (const e of cat) {
  const tag = e.fn ?? JSON.stringify(e).slice(0, 60);
  const keys = Object.keys(e);
  if (keys.length !== KEYS.length || KEYS.some(k => !keys.includes(k))) err(`${tag}: keys ${keys.join(',')} != ${KEYS.join(',')}`);
  seenFn.set(e.fn, (seenFn.get(e.fn) || 0) + 1);
  seenUsg.set(e.usg, (seenUsg.get(e.usg) || 0) + 1);
  const src = wanted.find(t => t.fn === e.fn);
  if (!src) { err(`${tag}: not an in-range function in functions.tsv`); continue; }
  if (src.command !== e.command) err(`${tag}: command "${e.command}" != tsv "${src.command}"`);
  const ids = fnToBlock.get(e.fn) || [];
  // blocks whose on_tick names this function with different letter case (only Wallmountedbanner in USG)
  const ciIds = [...fnToBlock].filter(([k]) => k !== e.fn && k.toLowerCase() === e.fn.toLowerCase()).flatMap(([, v]) => v);
  if (ciIds.length) warn(`${tag}: block(s) ${ciIds.join(', ')} run "${[...fnToBlock.keys()].find(k => k !== e.fn && k.toLowerCase() === e.fn.toLowerCase())}" (case differs from the function file)`);
  if (!ids.includes(e.usg) && !ciIds.includes(e.usg)) err(`${tag}: usg ${e.usg} is not a block running function ${e.fn} (${ids.join(',')})`);
  if (ids.length + ciIds.length !== 1) warn(`${tag}: ${ids.length + ciIds.length} blocks run this function: ${[...ids, ...ciIds].join(', ')}`);
  if (!give.has(e.usg)) err(`${tag}: ${e.usg} missing from the give-all function`);
  if (typeof e.name !== 'string' || !e.name.trim() || /[_:]/.test(e.name)) err(`${tag}: bad name "${e.name}"`);
  if (!KINDS.has(e.kind)) err(`${tag}: bad kind ${e.kind}`);
  byKind[e.kind] = (byKind[e.kind] || 0) + 1;
  if (e.block !== null && !BLOCKS.has(e.block)) err(`${tag}: block ${e.block} not in MinecraftBlockTypes`);
  if (e.item !== null && !ITEMS.has(e.item)) err(`${tag}: item ${e.item} not in MinecraftItemTypes`);
  if (typeof e.notes !== 'string') err(`${tag}: notes must be a string`);
  if (e.kind === 'full' || e.kind === 'shape') {
    if (e.item === null) err(`${tag}: ${e.kind} entry needs an item`);
    if (e.block === null) err(`${tag}: ${e.kind} entry needs a block`);
    if (e.proposal !== null) err(`${tag}: proposal must be null for ${e.kind}`);
  } else {
    if (e.item !== null) err(`${tag}: ${e.kind} entry must have item null`);
    if (typeof e.proposal !== 'string' || !/^(minecraft:[a-z0-9_]+|none) - ./.test(e.proposal)) err(`${tag}: proposal must be "minecraft:<id> - reason" or "none - reason"`);
    const pid = (String(e.proposal ?? '').match(/^(minecraft:[a-z0-9_]+)/) || [])[1];
    if (pid && !ITEMS.has(pid)) err(`${tag}: proposal item ${pid} not in MinecraftItemTypes`);
  }
  if (e.kind === 'broken' && e.block !== null && !BLOCKS.has(e.block)) err(`${tag}: broken block id invalid`);
  // legacy decode cross-check
  const dec = decode(e.command);
  const blk = e.block ? e.block.replace('minecraft:', '') : null;
  const explained = /^ORIGINAL (MISMATCH|BROKEN):/.test(e.notes ?? '');
  if (dec === null) { if (!explained) err(`${tag}: command not a setblock and notes do not start with ORIGINAL BROKEN:`); }
  else if (dec !== blk && !explained) err(`${tag}: command decodes to ${dec} but block is ${blk} (explain with ORIGINAL MISMATCH:)`);
  else if (dec === blk && /^ORIGINAL MISMATCH:/.test(e.notes ?? '')) err(`${tag}: marked MISMATCH but decode agrees (${dec})`);
  if (dec && dec !== blk && explained) warn(`${tag}: by-name mapping ${blk} (command places ${dec})`);
}
for (const t of wanted) if (!seenFn.has(t.fn)) err(`missing function ${t.fn}`);
for (const [fn, n] of seenFn) if (n > 1) err(`function ${fn} appears ${n} times`);
for (const [u, n] of seenUsg) if (n > 1) err(`usg ${u} appears ${n} times`);

// shared products (informational)
const byItem = new Map();
for (const e of cat) { const k = e.item ?? (e.proposal || '').split(' ')[0]; if (!k || k === 'none') continue; if (!byItem.has(k)) byItem.set(k, []); byItem.get(k).push(e.fn); }
const shared = [...byItem].filter(([, v]) => v.length > 1);

console.log(`file: ${path.basename(file)}  range ${lo.toUpperCase()}-${hi.toUpperCase()}  entries ${cat.length}  expected ${wanted.length}`);
console.log(`vanilla-data ids: ${BLOCKS.size} blocks, ${ITEMS.size} items`);
console.log('by kind:', JSON.stringify(byKind));
console.log('shared item/proposal within this file:', shared.length ? shared.map(([k, v]) => `${k} <- ${v.join(', ')}`).join(' | ') : 'none');
for (const w of warns) console.log('WARN', w);
if (errors.length) { for (const x of errors) console.log('ERROR', x); console.log(`FAIL: ${errors.length} error(s)`); process.exit(1); }
console.log('OK: all checks passed');
