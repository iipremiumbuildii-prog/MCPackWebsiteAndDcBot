// Read-only de-stringing of the Vex bundle for a feature inventory.
// It parses the string table as data and computes the table rotation with its own
// tiny arithmetic parser. Nothing from the bundle is ever evaluated or executed.
// Output: vex_scan/decoded.js (strings inlined) and vex_scan/strings_resolved.txt
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const OUT = path.join(HERE, "vex_scan");
let code = fs.readFileSync(path.join(OUT, "bundle_shrunk.js"), "utf8");

// ---------- 1. parse the string table (data only) ----------
const ARR_START = "function V_0x1333(){const _0x3ab699=[";
const ARR_END = "];V_0x1333=function(){return _0x3ab699;};return V_0x1333();}";
const a0 = code.indexOf(ARR_START);
const a1 = code.indexOf(ARR_END, a0);
if (a0 < 0 || a1 < 0) throw new Error("string table not found");
const arrText = code.slice(a0 + ARR_START.length, a1);

function unescapeJs(s) {
  return s.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|[\s\S])/g, (m, e) => {
    if (e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === "u" && e[1] === "{") return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e[0] === "u" && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" }[e] ?? e;
  });
}
function readStringList(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const q = text[i];
    if (q === "'" || q === '"' || q === "`") {
      let j = i + 1, s = "";
      while (text[j] !== q) {
        if (text[j] === "\\") { s += text[j] + text[j + 1]; j += 2; continue; }
        s += text[j]; j++;
      }
      out.push(unescapeJs(s));
      i = j + 1;
    } else i++;
  }
  return out;
}
const table = readStringList(arrText);
console.log("table size", table.length);

// ---------- 2. offset of the accessor ----------
// accessor: _0x31dbb9=_0x31dbb9-(EXPR);
const accM = code.match(/function V_0x5701\(_0x[0-9a-f]+,_0x[0-9a-f]+\)\{const _0x[0-9a-f]+=V_0x1333\(\);return V_0x5701=function\((_0x[0-9a-f]+),_0x[0-9a-f]+\)\{\1=\1-\(([^)]*)\);/);
if (!accM) throw new Error("accessor not found");

// ---------- tiny arithmetic parser (numbers, + - * /, parens, parseInt(str)) ----------
function arith(src, lookup) {
  let p = 0;
  const peek = () => src[p];
  function num() {
    const m = /^(0x[0-9a-fA-F]+|\d+(\.\d+)?)/.exec(src.slice(p));
    if (!m) throw new Error("num at " + src.slice(p, p + 30));
    p += m[0].length;
    return Number(m[0]);
  }
  function primary() {
    if (peek() === "(") { p++; const v = expr(); if (src[p] !== ")") throw new Error(") expected"); p++; return v; }
    if (peek() === "-") { p++; return -primary(); }
    if (peek() === "+") { p++; return +primary(); }
    if (src.startsWith("parseInt(", p)) {
      p += 9;
      const m = /^([A-Za-z_$0-9]+)\(([^)]*)\)\)/.exec(src.slice(p));
      if (!m) throw new Error("parseInt arg");
      p += m[0].length;
      return parseInt(lookup(m[1], m[2]));
    }
    return num();
  }
  function term() {
    let v = primary();
    while (peek() === "*" || peek() === "/") { const op = src[p++]; const r = primary(); v = op === "*" ? v * r : v / r; }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = src[p++]; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  const v = expr();
  if (p !== src.length) throw new Error("trailing: " + src.slice(p, p + 40));
  return v;
}
const OFFSET = arith(accM[2]);
console.log("offset", OFFSET);

// ---------- 3. object-literal index maps: const V_0xNAME={_0xk:0x12,...} ----------
const objMaps = new Map();
for (const m of code.matchAll(/(?:const |,)((?:V_)?_?0x[0-9a-f]+)=\{((?:_0x[0-9a-f]+:(?:0x[0-9a-f]+|\d+),?)+)\}/g)) {
  const map = {};
  for (const kv of m[2].split(",")) { if (!kv) continue; const [k, v] = kv.split(":"); map[k] = Number(v); }
  const prev = objMaps.get(m[1]);
  objMaps.set(m[1], prev ? Object.assign(prev, map) : map);
}
console.log("index objects", objMaps.size);

function argValue(arg) {
  arg = arg.trim();
  if (/^(0x[0-9a-fA-F]+|\d+)$/.test(arg)) return Number(arg);
  const m = /^((?:V_)?_?0x[0-9a-f]+)\.(_0x[0-9a-f]+)$/.exec(arg);
  if (m && objMaps.has(m[1]) && objMaps.get(m[1])[m[2]] !== undefined) return objMaps.get(m[1])[m[2]];
  return undefined;
}

// ---------- 4. find the rotation ----------
const rotM = code.match(/\(function\(_0x[0-9a-f]+,_0x[0-9a-f]+\)\{const (V_0x[0-9a-f]+)=\{[^}]*\},((?:_0x[0-9a-f]+=V_0x5701,)+)_0x[0-9a-f]+=_0x[0-9a-f]+\(\);while\(!!\[\]\)\{try\{const _0x[0-9a-f]+=(.*?);if\(_0x[0-9a-f]+===_0x[0-9a-f]+\)break;.*?\}\(V_0x1333,([^)]*)\)\);/);
if (!rotM) throw new Error("rotation IIFE not found");
const TARGET = arith(rotM[4]);
const rotExpr = rotM[3];
let rot = -1;
for (let k = 0; k < table.length; k++) {
  const t = table.slice(k).concat(table.slice(0, k));
  try {
    const v = arith(rotExpr, (fn, arg) => t[argValue(arg) - OFFSET]);
    if (v === TARGET) { rot = k; break; }
  } catch (e) { /* NaN path -> continue like the original try/catch */ }
}
if (rot < 0) throw new Error("rotation not found");
const T = table.slice(rot).concat(table.slice(0, rot));
console.log("rotation", rot);

// ---------- 5. accessor aliases ----------
const aliases = new Set(["V_0x5701"]);
let grew = true;
while (grew) {
  grew = false;
  for (const m of code.matchAll(/((?:V_)?_?0x[0-9a-f]+)=((?:V_)?_?0x[0-9a-f]+)(?=[,;)])/g)) {
    if (aliases.has(m[2]) && !aliases.has(m[1])) { aliases.add(m[1]); grew = true; }
  }
}
console.log("aliases", aliases.size);

// ---------- 6. inline strings ----------
const q = (s) => "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "\\r") + "'";
let replaced = 0, missed = 0;
code = code.replace(/((?:V_)?_?0x[0-9a-f]+)\(((?:0x[0-9a-f]+|\d+)|(?:(?:V_)?_?0x[0-9a-f]+\._0x[0-9a-f]+))\)/g, (all, fn, arg) => {
  if (!aliases.has(fn)) return all;
  const v = argValue(arg);
  if (v === undefined) { missed++; return all; }
  const s = T[v - OFFSET];
  if (s === undefined) { missed++; return all; }
  replaced++;
  return q(s);
});
console.log("inlined", replaced, "missed", missed);

// ---------- 7. fold 'a'+'b' ----------
const litRe = /'((?:[^'\\]|\\.)*)'\+'((?:[^'\\]|\\.)*)'/g;
for (let pass = 0; pass < 30; pass++) {
  const before = code.length;
  code = code.replace(litRe, (m, a, b) => "'" + a + b + "'");
  if (code.length === before) break;
}
// drop the raw table itself so the dumps only hold resolved strings
{
  const s0 = code.indexOf(ARR_START), s1 = code.indexOf(ARR_END, s0);
  code = code.slice(0, s0) + "function V_0x1333(){return [];}" + code.slice(s1 + ARR_END.length);
}
code = code.replace(/'((?:[^'\\]|\\.)*)'/g, (m, s) => "'" + s.replace(/\\x20/g, " ").replace(/\\x0a/g, "\\n") + "'");
fs.writeFileSync(path.join(OUT, "decoded.js"), code);

// ---------- 8. dump resolved strings ----------
const lits = [];
for (const m of code.matchAll(/'((?:[^'\\]|\\.)*)'/g)) lits.push(m[1]);
const uniq = [...new Set(lits)];
fs.writeFileSync(path.join(OUT, "strings_resolved.txt"), uniq.join("\n"));
console.log("resolved literal strings", uniq.length);
