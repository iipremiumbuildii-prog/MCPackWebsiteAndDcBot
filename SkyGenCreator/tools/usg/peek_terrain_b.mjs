// Prints vanilla terrain_texture.json entries (arrays are in legacy data-value order)
// Usage: node peek_terrain_b.mjs key1 key2 ...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const SP = path.resolve(here, '../../..');
const tt = JSON.parse(fs.readFileSync(path.join(SP, 'vanilla/rp/terrain_texture.json'), 'utf8'));
const data = tt.texture_data;
for (const k of process.argv.slice(2)) {
  const re = new RegExp(k);
  for (const key of Object.keys(data)) {
    if (!re.test(key)) continue;
    const t = data[key].textures;
    const list = Array.isArray(t) ? t.map((x) => (typeof x === 'string' ? x : x.path || JSON.stringify(x))) : [typeof t === 'string' ? t : JSON.stringify(t)];
    console.log(key + ': ' + list.map((x, i) => i + '=' + String(x).replace('textures/blocks/', '')).join(' | '));
  }
}
