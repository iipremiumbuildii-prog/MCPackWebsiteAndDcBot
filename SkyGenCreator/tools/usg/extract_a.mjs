// Extract fn -> usg block id (from each block's on_tick "function X"), lang names, give-all list.
// Prints a report; writes extract_a.json (A-L half) next to this script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCR = path.resolve(here, '..', '..', '..');
const USG = path.join(SCR, 'usg');

const tsv = fs.readFileSync(path.join(USG, 'functions.tsv'), 'utf8').split(/\r?\n/).filter(Boolean)
  .map(l => { const i = l.indexOf('\t'); return { fn: l.slice(0, i), command: l.slice(i + 1) }; });

const blockDir = path.join(USG, 'bp', 'blocks');
const fnToIds = new Map();
for (const f of fs.readdirSync(blockDir)) {
  const j = JSON.parse(fs.readFileSync(path.join(blockDir, f), 'utf8'));
  const b = j['minecraft:block'];
  const id = b.description.identifier;
  const cmds = b.events?.on_tick?.run_command?.command ?? [];
  const fns = cmds.map(c => (c.match(/^\s*function\s+(\S+)/) || [])[1]).filter(Boolean);
  if (fns.length !== 1) console.log('WARN block', f, 'on_tick cmds', JSON.stringify(cmds));
  for (const fn of fns) { if (!fnToIds.has(fn)) fnToIds.set(fn, []); fnToIds.get(fn).push(id); }
}

const lang = new Map();
for (const l of fs.readFileSync(path.join(USG, 'rp', 'texts', 'en_US.lang'), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^tile\.(skygenhub:[^=]+?)\.name=(.*)$/);
  if (m) lang.set(m[1], m[2].trim());
}

const give = fs.readFileSync(path.join(USG, 'bp', 'functions', 'Ultimate_SkyGen_Generator_Pack_V2.mcfunction'), 'utf8')
  .split(/\r?\n/).map(l => (l.match(/give @s (\S+)/) || [])[1]).filter(Boolean);
const giveSet = new Set(give);
console.log('give-all entries', give.length, 'unique', giveSet.size);

// fn names whose file is missing / functions with no block
const fnSet = new Set(tsv.map(t => t.fn));
for (const [fn, ids] of fnToIds) if (!fnSet.has(fn)) console.log('WARN block runs unknown function', fn, ids);
const allIds = [...fnToIds.values()].flat();
for (const id of give) if (!allIds.includes(id)) console.log('WARN give-all id has no block', id);
for (const id of allIds) if (!giveSet.has(id)) console.log('WARN block not in give-all', id);

const half = tsv.filter(t => /^[a-l]/i.test(t.fn) && t.fn !== 'Ultimate_SkyGen_Generator_Pack_V2');
const out = [];
for (const t of half) {
  const ids = fnToIds.get(t.fn) || [];
  if (ids.length !== 1) console.log('WARN fn', t.fn, 'has block ids', ids);
  out.push({ fn: t.fn, usg: ids[0] ?? null, allIds: ids, command: t.command.trim(), lang: lang.get(ids[0]) ?? null, inGive: giveSet.has(ids[0]) });
}
console.log('A-L functions:', half.length);
for (const o of out) if (!o.inGive) console.log('not in give-all:', o.fn, o.usg);
fs.writeFileSync(path.join(here, 'extract_a.json'), JSON.stringify(out, null, 1));
console.log('wrote extract_a.json');
