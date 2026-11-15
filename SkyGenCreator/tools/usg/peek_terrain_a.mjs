// Prints vanilla terrain_texture.json variant arrays (legacy data-value order) for the families we decode.
import fs from 'node:fs';
const R = 'C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5101.0_x64__8wekyb3d8bbwe/data/resource_packs/vanilla';
const tt = JSON.parse(fs.readFileSync(R + '/textures/terrain_texture.json', 'utf8')).texture_data;
function stripComments(s) { // drop // and /* */ comments outside strings
  let out = '', inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { out += c; if (c === '\\') { out += s[++i]; } else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2) + 1; continue; }
    out += c;
  }
  return out;
}
const bj = JSON.parse(stripComments(fs.readFileSync(R + '/blocks.json', 'utf8')));
const keys = process.argv.slice(2);
for (const blk of keys) {
  const b = bj[blk];
  if (!b) { console.log(blk, ': not in blocks.json'); continue; }
  const t = typeof b.textures === 'string' ? b.textures : (b.textures.side || b.textures.up || Object.values(b.textures)[0]);
  const arr = tt[t]?.textures;
  const list = Array.isArray(arr) ? arr.map(x => (typeof x === 'string' ? x : x.path).replace('textures/blocks/', '')) : [arr];
  console.log(`${blk} (${t}):`, list.map((x, i) => `${i}=${x}`).join(' '));
}
