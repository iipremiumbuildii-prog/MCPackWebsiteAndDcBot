// Validates tools/usg/catalog_b.json against vanilla-data 1.26.51 ids and functions.tsv,
// and cross-checks the whole pack: generator blocks vs function files vs the give-all list.
// If catalog_a.json exists it is included in the whole-pack coverage/duplicate checks.
// Usage: node tools/usg/validate_b.mjs   (exit code 1 on any error)
import fs from 'node:fs';
import path from 'node:path';
import { HERE, GIVE_ALL_FN, loadVanilla, loadFunctions, loadTsv, loadBlocks, loadGiveAll, isHalfB } from './lib_b.mjs';

const errors = [];
const err = (m) => errors.push(m);
const { blocks: VB, items: VI } = loadVanilla();
const functions = loadFunctions();
const tsv = loadTsv();
const genBlocks = loadBlocks();
const giveAll = loadGiveAll(functions);
const KEYS = ['usg', 'fn', 'command', 'name', 'block', 'item', 'kind', 'proposal', 'notes'];
const KINDS = ['full', 'shape', 'noitem', 'broken'];
console.log(`vanilla-data: ${VB.size} block ids, ${VI.size} item ids`);

function checkEntries(cat, label) {
  cat.forEach((x, i) => {
    const at = `${label}[${i}] ${x.fn}`;
    const keys = Object.keys(x);
    if (keys.join() !== KEYS.join()) err(`${at}: keys ${keys.join()} != ${KEYS.join()}`);
    if (typeof x.name !== 'string' || !x.name.trim()) err(`${at}: empty name`);
    if (typeof x.notes !== 'string') err(`${at}: notes must be a string`);
    if (x.block !== null && !VB.has(x.block)) err(`${at}: block ${x.block} not in MinecraftBlockTypes`);
    if (x.item !== null && !VI.has(x.item)) err(`${at}: item ${x.item} not in MinecraftItemTypes`);
    if (!KINDS.includes(x.kind)) err(`${at}: bad kind ${x.kind}`);
    const special = x.kind === 'noitem' || x.kind === 'broken';
    if (special) {
      const m = typeof x.proposal === 'string' && x.proposal.match(/^(minecraft:[a-z0-9_]+|none) - \S/);
      if (!m) err(`${at}: proposal must be "minecraft:<id> - reason" or "none - reason"`);
      else if (m[1] !== 'none' && !VI.has(m[1])) err(`${at}: proposal item ${m[1]} not in MinecraftItemTypes`);
    } else {
      if (x.proposal !== null) err(`${at}: proposal must be null for kind ${x.kind}`);
      if (x.item === null) err(`${at}: kind ${x.kind} needs an item`);
    }
    if (x.kind === 'noitem' && x.item !== null) err(`${at}: noitem entry has item ${x.item}`);
    const gb = genBlocks.get(x.usg);
    if (!gb) err(`${at}: usg ${x.usg} is not a generator block in bp/blocks`);
    else if (!gb.calls.some((c) => c.toLowerCase() === x.fn.toLowerCase())) err(`${at}: ${x.usg} does not run function ${x.fn} (runs ${gb.calls.join(', ')})`);
    if (tsv.get(x.fn) !== x.command) err(`${at}: command "${x.command}" != functions.tsv "${tsv.get(x.fn)}"`);
  });
}

// ---- catalog_b ----
const catB = JSON.parse(fs.readFileSync(path.join(HERE, 'catalog_b.json'), 'utf8'));
if (!Array.isArray(catB)) throw new Error('catalog_b.json must be an array');
checkEntries(catB, 'b');
const wantB = [...tsv.keys()].filter(isHalfB);
const seenFn = new Map();
for (const x of catB) seenFn.set(x.fn, (seenFn.get(x.fn) || 0) + 1);
for (const fn of wantB) if (seenFn.get(fn) !== 1) err(`fn ${fn}: present ${seenFn.get(fn) || 0} times (want exactly 1)`);
for (const fn of seenFn.keys()) if (!wantB.includes(fn)) err(`fn ${fn}: not an M-Z function in functions.tsv (extra)`);
const seenUsg = new Set();
for (const x of catB) { if (seenUsg.has(x.usg)) err(`duplicate usg ${x.usg}`); seenUsg.add(x.usg); }

// colour sanity: legacy data value in the command must match the colour in the name
const DV = { white: 0, orange: 1, magenta: 2, light_blue: 3, yellow: 4, lime: 5, pink: 6, gray: 7, light_gray: 8, cyan: 9, purple: 10, blue: 11, brown: 12, green: 13, red: 14, black: 15 };
for (const x of catB) {
  const m = x.command.match(/setblock \S+ (concrete_powder|stained_hardened_clay|stained_glass|stained_glass_pane)(?: (\d+))?$/);
  if (!m) continue;
  const colour = x.block.replace('minecraft:', '').replace(/_(concrete_powder|terracotta|stained_glass|stained_glass_pane)$/, '');
  if (DV[colour] !== Number(m[2] || 0)) err(`${x.fn}: legacy data ${m[2] || 0} is not ${colour} (${DV[colour]})`);
}

// ---- whole pack cross-check (both halves) ----
const allFns = [...functions.keys()].filter((f) => f !== GIVE_ALL_FN);
const tsvOnly = [...tsv.keys()].filter((k) => !functions.has(k));
const fileOnly = [...functions.keys()].filter((k) => !tsv.has(k));
const lowerFns = new Map(allFns.map((f) => [f.toLowerCase(), f]));
const called = new Set();
const cross = [];
for (const [id, b] of genBlocks) {
  if (!b.calls.length) cross.push(`block ${id} runs no function`);
  for (const c of b.calls) {
    if (functions.has(c)) called.add(c);
    else if (lowerFns.has(c.toLowerCase())) { called.add(lowerFns.get(c.toLowerCase())); cross.push(`block ${id} runs "function ${c}" but the file is "${lowerFns.get(c.toLowerCase())}" (case differs)`); }
    else cross.push(`block ${id} runs missing function "${c}"`);
  }
}
const noBlock = allFns.filter((f) => !called.has(f));
const byFn = new Map();
for (const [id, b] of genBlocks) for (const c of b.calls) { const k = c.toLowerCase(); byFn.set(k, [...(byFn.get(k) || []), id]); }
const multi = [...byFn].filter(([, ids]) => ids.length > 1);
const giveSet = new Set(giveAll);
const giveDup = giveAll.filter((g, i) => giveAll.indexOf(g) !== i);
const notGiven = [...genBlocks.keys()].filter((id) => !giveSet.has(id));
const giveUnknown = giveAll.filter((g) => !genBlocks.has(g));

console.log('\n== whole-pack cross-check ==');
console.log(`function files: ${functions.size} (${allFns.length} gens + give-all), functions.tsv rows: ${tsv.size}, generator blocks: ${genBlocks.size}, give-all entries: ${giveAll.length} (${giveSet.size} unique)`);
console.log(`half A (A-L): ${allFns.filter((f) => !isHalfB(f)).length} functions, half B (M-Z): ${wantB.length} functions`);
console.log(`tsv rows without a file: ${tsvOnly.join(', ') || 'none'}; files missing from tsv: ${fileOnly.join(', ') || 'none'}`);
console.log(`functions run by no generator block: ${noBlock.join(', ') || 'none'}`);
console.log(`functions run by 2+ blocks: ${multi.map(([f, ids]) => `${f} <- ${ids.join(' + ')}`).join('; ') || 'none'}`);
console.log(`block/function problems: ${cross.length ? '\n  ' + cross.join('\n  ') : 'none'}`);
console.log(`generator blocks missing from give-all: ${notGiven.join(', ') || 'none'}`);
console.log(`give-all ids that are not generator blocks: ${giveUnknown.join(', ') || 'none'}; duplicates in give-all: ${giveDup.join(', ') || 'none'}`);

// ---- optional union with catalog_a ----
const aFile = path.join(HERE, 'catalog_a.json');
let all = catB;
if (fs.existsSync(aFile)) {
  const catA = JSON.parse(fs.readFileSync(aFile, 'utf8'));
  checkEntries(catA, 'a');
  all = [...catA, ...catB];
  const fnsU = new Set(all.map((x) => x.fn));
  const miss = allFns.filter((f) => !fnsU.has(f));
  const usgU = new Set(all.map((x) => x.usg));
  const aliasText = all.map((x) => x.notes).join(' ');
  const uncovered = [...genBlocks.keys()].filter((id) => !usgU.has(id) && !aliasText.includes(`ALIAS BLOCK: ${id}`));
  const dupUsg = all.map((x) => x.usg).filter((u, i, arr) => arr.indexOf(u) !== i);
  console.log(`\n== a+b union: ${all.length} entries; functions missing: ${miss.join(', ') || 'none'}; generator blocks not covered (usg or ALIAS BLOCK note): ${uncovered.join(', ') || 'none'}; duplicate usg across a+b: ${dupUsg.join(', ') || 'none'}`);
  if (miss.length || uncovered.length || dupUsg.length) err('a+b union incomplete');
} else console.log('\n(catalog_a.json not present yet - union check skipped)');

// ---- shared products ----
const byItem = new Map();
for (const x of all) if (x.item) byItem.set(x.item, [...(byItem.get(x.item) || []), x.fn]);
const shared = [...byItem].filter(([, f]) => f.length > 1);
console.log(`\nitems given by 2+ gens (${all === catB ? 'b only' : 'a+b'}): ${shared.map(([i, f]) => `${i} <- ${f.join(', ')}`).join('; ') || 'none'}`);

// ---- summary ----
const kinds = {};
for (const x of catB) kinds[x.kind] = (kinds[x.kind] || 0) + 1;
console.log(`\n== catalog_b: ${catB.length} entries; by kind: ${KINDS.map((k) => `${k} ${kinds[k] || 0}`).join(', ')}`);
for (const x of catB.filter((x) => x.kind === 'noitem' || x.kind === 'broken')) console.log(`  ${x.kind} ${x.fn} (${x.block}): ${x.proposal}`);
const flagged = catB.filter((x) => /ORIGINAL (BROKEN|MISMATCH)/.test(x.notes));
console.log(`flagged originals: ${flagged.map((x) => `${x.fn} [${x.notes.match(/ORIGINAL (BROKEN|MISMATCH)/)[1]}]`).join(', ')}`);
if (errors.length) { console.log(`\nFAIL: ${errors.length} error(s)\n  ` + errors.join('\n  ')); process.exit(1); }
console.log('\nOK: catalog_b.json valid');
