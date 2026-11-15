// Shared loaders for the USG catalog (half B) builder and validator.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SP = path.resolve(HERE, '../../..'); // scratchpad root
export const USG = path.join(SP, 'usg');
export const VD = path.join(SP, 'skygen/check/node_modules/@minecraft/vanilla-data/lib');
export const GIVE_ALL_FN = 'Ultimate_SkyGen_Generator_Pack_V2';

// Ids inside one `export declare enum <name> { ... }` body only (later parts of the file hold state keys).
function enumIds(file, enumName) {
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf(`export declare enum ${enumName} {`);
  if (start < 0) throw new Error(`enum ${enumName} not found in ${file}`);
  const end = src.indexOf('\n}', start);
  const body = src.slice(start, end);
  return new Set([...body.matchAll(/=\s*"(minecraft:[a-z0-9_.]+)"/g)].map((m) => m[1]));
}
export function loadVanilla() {
  return {
    blocks: enumIds(path.join(VD, 'mojang-block.d.ts'), 'MinecraftBlockTypes'),
    items: enumIds(path.join(VD, 'mojang-item.d.ts'), 'MinecraftItemTypes'),
  };
}

export const tidy = (s) => s.replace(/\s+/g, ' ').trim();

// name -> command (from the real .mcfunction files)
export function loadFunctions() {
  const dir = path.join(USG, 'bp/functions');
  const out = new Map();
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.mcfunction')) continue;
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).map(tidy).filter((l) => l && !l.startsWith('#'));
    out.set(f.slice(0, -'.mcfunction'.length), lines.join(' ; '));
  }
  return out;
}

// name -> command (from the summary TSV)
export function loadTsv() {
  const out = new Map();
  for (const line of fs.readFileSync(path.join(USG, 'functions.tsv'), 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    out.set(line.slice(0, i), tidy(line.slice(i + 1)));
  }
  return out;
}

// block id -> { file, calls: [function names run by its events] }
export function loadBlocks() {
  const dir = path.join(USG, 'bp/blocks');
  const out = new Map();
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const b = j['minecraft:block'];
    const id = b.description.identifier;
    const calls = [...JSON.stringify(b.events || {}).matchAll(/function\s+([^"\\\s]+)/g)].map((m) => m[1]);
    out.set(id, { file: f, calls });
  }
  return out;
}

// block ids given by the give-all function, in order
export function loadGiveAll(functions) {
  const cmd = functions.get(GIVE_ALL_FN) || '';
  return [...cmd.matchAll(/give\s+@s\s+([a-z0-9_:]+)/gi)].map((m) => m[1]);
}

// generator display names from the pack's own lang
export function loadUsgLang() {
  const out = new Map();
  const src = fs.readFileSync(path.join(USG, 'rp/texts/en_US.lang'), 'utf8');
  for (const m of src.matchAll(/^tile\.([^=\r\n]+)\.name=([^\r\n]*)/gm)) out.set(m[1], m[2].trim());
  return out;
}

export const isHalfB = (fn) => fn !== GIVE_ALL_FN && fn[0].toLowerCase() >= 'm';
