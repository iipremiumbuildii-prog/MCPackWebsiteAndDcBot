// Read-only text extraction from the Vex bundle (data parsing only; never evaluates it).
// Usage: node vex_scan_extract.mjs
import fs from "node:fs";
import path from "node:path";

const SRC = "C:/Users/Jordan/AppData/Roaming/Minecraft Bedrock/Users/Shared/games/com.mojang/behavior_packs/VEX-ESSENT(1)/VEX ESSENTIALS BP V5.9.9/scripts/scripts/items/items/.main.js";
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "vex_scan");

const raw = fs.readFileSync(SRC, "utf8");
const lines = raw.split("\n");
let code = lines[lines.length - 1].length > 1e6 ? lines[lines.length - 1] : lines.reduce((a, b) => (b.length > a.length ? b : a), "");
// shrink the giant identifier prefix
code = code.replace(/VEX_\d+_ESSENTIALS_V5__[A-Za-z0-9_$]*?___0x/g, "V_0x");
fs.writeFileSync(path.join(OUT, "bundle_shrunk.js"), code);

// tokenise string literals (single, double, template) without evaluating anything
const strs = [];
let i = 0;
const n = code.length;
while (i < n) {
  const c = code[i];
  if (c === "'" || c === '"' || c === "`") {
    let j = i + 1;
    let s = "";
    while (j < n && code[j] !== c) {
      if (code[j] === "\\") { s += code[j] + code[j + 1]; j += 2; continue; }
      s += code[j];
      j++;
    }
    strs.push(s);
    i = j + 1;
    continue;
  }
  // skip regex-ish / comments crudely: not needed for obfuscator output
  i++;
}
fs.writeFileSync(path.join(OUT, "strings_all.txt"), strs.join("\n"));
const uniq = [...new Set(strs)];
fs.writeFileSync(path.join(OUT, "strings_uniq.txt"), uniq.join("\n"));
console.log("code length", code.length, "strings", strs.length, "unique", uniq.length);
