// Groups `V_x['key']=<literal>` assignments per object from the decoded Vex bundle
// (text parsing only) so command tables and config defaults can be read as lists.
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const OUT = path.join(HERE, "vex_scan");
const code = fs.readFileSync(path.join(OUT, "decoded.js"), "utf8");

function numExpr(s) {
  // only a readable hint: hex arithmetic like -0x1+0x2*0x3 -> number (own tiny parser)
  if (!/^[-+*()0-9a-fx]+$/.test(s)) return null;
  let p = 0;
  const prim = () => {
    if (s[p] === "(") { p++; const v = ex(); p++; return v; }
    if (s[p] === "-") { p++; return -prim(); }
    const m = /^(0x[0-9a-f]+|\d+)/.exec(s.slice(p)); if (!m) throw 0; p += m[0].length; return Number(m[0]);
  };
  const te = () => { let v = prim(); while (s[p] === "*") { p++; v *= prim(); } return v; };
  const ex = () => { let v = te(); while (s[p] === "+" || s[p] === "-") { const o = s[p++]; const r = te(); v = o === "+" ? v + r : v - r; } return v; };
  try { const v = ex(); return p === s.length ? v : null; } catch { return null; }
}

const objs = new Map();
const re = /((?:V_)?_?0x[0-9a-f]+)\['([A-Za-z0-9_$ ]+)'\]=('(?:[^'\\]|\\.)*'|\[(?:'(?:[^'\\]|\\.)*',?)*\]|!\([^)]*\)|-?\(?[-+*0-9a-fx()]+\)?)(?=[,;)}])/g;
for (const m of code.matchAll(re)) {
  let v = m[3];
  if (v.startsWith("!(")) { const n = numExpr(v.slice(2, -1)); v = n === null ? v : String(!n); }
  else if (!v.startsWith("'") && !v.startsWith("[")) { const n = numExpr(v); if (n !== null) v = String(n); }
  if (!objs.has(m[1])) objs.set(m[1], []);
  objs.get(m[1]).push([m[2], v]);
}

const cmds = [], cfg = [];
for (const [name, kv] of objs) {
  const keys = kv.map((x) => x[0]);
  const line = kv.map(([k, v]) => `${k}=${v}`).join(" | ");
  if (keys.includes("description") || keys.includes("aliases")) cmds.push(line);
  else if (kv.length >= 2) cfg.push(`${name}: ${line}`);
}
fs.writeFileSync(path.join(OUT, "commands.txt"), cmds.join("\n"));
fs.writeFileSync(path.join(OUT, "objects.txt"), cfg.join("\n"));
console.log("objects", objs.size, "command-like", cmds.length, "other", cfg.length);
