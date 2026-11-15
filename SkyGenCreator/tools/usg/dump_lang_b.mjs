// Copies the game's en_US.lang (the copy in scratchpad/vanilla/rp/texts is 0 bytes, and the one in
// texts.brarchive is empty too) from the installed vanilla pack into tools/usg/vanilla_en_US.lang.
// Usage: node tools/usg/dump_lang_b.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = 'C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5101.0_x64__8wekyb3d8bbwe/data/resource_packs/vanilla/texts/en_US.lang';
const text = fs.readFileSync(src, 'utf8');
const out = path.join(here, 'vanilla_en_US.lang');
fs.writeFileSync(out, text);
console.log('wrote', out, text.split(/\r?\n/).length, 'lines from', src);
