// Negative test for validate_a.mjs: writes a deliberately corrupted copy (catalog_a_neg.json) that the
// validator must reject with one error per corruption. Delete the copy afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const cat = JSON.parse(fs.readFileSync(path.join(here, 'catalog_a.json'), 'utf8'));
const f = fn => cat.find(e => e.fn === fn);
f('Andesite').block = 'minecraft:andesite_block';            // unknown block id
f('Allium').item = 'minecraft:alium';                         // unknown item id
f('Granite').block = 'minecraft:diorite';                     // decode mismatch without explanation
f('Fire').proposal = null;                                    // noitem without proposal
f('Glass').proposal = 'x';                                    // proposal on a full entry
f('Dirt').usg = 'skygenhub:generator_stonev4';                // wrong usg id
delete f('Clay').notes;                                       // schema key missing
cat.push({ ...f('Cobblestone') });                            // duplicate fn + usg
cat.splice(cat.findIndex(e => e.fn === 'Lever'), 1);          // missing fn
fs.writeFileSync(path.join(here, 'catalog_a_neg.json'), JSON.stringify(cat, null, 2));
console.log('wrote catalog_a_neg.json (expect errors: Andesite, Allium, Granite, Fire, Glass, Dirt, Clay, Cobblestone dup fn+usg, missing Lever)');
