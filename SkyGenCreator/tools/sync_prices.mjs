// Copies tools/out_prices.json (written by `node tools/gen_roster.mjs --write`) into the
// DEFAULT_PRICES table of BP/scripts/eco/price_table.js (eco/prices.js re-exports it). Run it after
// every roster regeneration.
//
// When eco/prices.js PRICE_VERSION has gone up and eco/price_history.js has no
// OLD_DEFAULT_PRICES_V<version-1> yet, the table being replaced is saved there under that name
// first, so migrateEconomy() can tell an untouched old default (moved to the new price) from a
// price an admin set (kept). Prices may have cents; each must be a whole number of cents above 0.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ECO = ROOT + "BP/scripts/eco/";
const prices = JSON.parse(readFileSync(ROOT + "tools/out_prices.json", "utf8"));
for (const [id, v] of Object.entries(prices)) {
    if (!/^minecraft:[a-z0-9_]+$/.test(id)) throw new Error(`bad item id ${id}`);
    if (!(typeof v === "number" && v > 0 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6)) throw new Error(`${id}: ${v} is not a price in cents`);
}

const version = Number(/const PRICE_VERSION = (\d+);/.exec(readFileSync(ECO + "prices.js", "utf8"))?.[1]);
if (!Number.isInteger(version) || version < 2) throw new Error("PRICE_VERSION not found in eco/prices.js");
const tableText = readFileSync(ECO + "price_table.js", "utf8");
const start = tableText.indexOf("export const DEFAULT_PRICES = {");
const end = tableText.indexOf("\n};\n", start);
if (start < 0 || end < 0) throw new Error("DEFAULT_PRICES block not found in eco/price_table.js");

// the outgoing table becomes history once per version - packed several prices a line, so the
// history file stays under the 500-line limit however many ladders it keeps
const oldName = `OLD_DEFAULT_PRICES_V${version - 1}`;
let history = readFileSync(ECO + "price_history.js", "utf8");
if (!history.includes(`export const ${oldName} = {`)) {
    const entries = [...tableText.slice(start, end).matchAll(/^\s*("minecraft:[a-z0-9_]+": [0-9.]+),$/gm)].map((m) => m[1]);
    if (entries.length !== (tableText.slice(start, end).match(/"minecraft:/g) ?? []).length) throw new Error("could not read every price of the outgoing table");
    const packed = [];
    for (const e of entries) {
        const last = packed.length - 1;
        if (last >= 0 && packed[last].length + e.length + 2 <= 116) packed[last] += `, ${e}`;
        else packed.push(`    ${e}`);
    }
    const outgoing = `export const ${oldName} = {\n${packed.map((l) => l + ",").join("\n")}\n};\n`;
    const cut = history.indexOf("\n\n") + 2; // newest first, right under the file's header comment
    if (cut < 2) throw new Error("eco/price_history.js has no header comment followed by a blank line");
    history = history.slice(0, cut) + `// The defaults of ladder V${version - 1}.\n` + outgoing + "\n" + history.slice(cut);
    writeFileSync(ECO + "price_history.js", history);
    console.log(`saved the outgoing table as ${oldName} in eco/price_history.js`);
}

// A product the new table no longer prices (it cannot be obtained in survival: tools/roster_data.mjs
// UNOBTAINABLE_GENS) keeps its last default in price_history.js DROPPED_DEFAULT_PRICES, so
// eco/prices.js migrateDroppedPrices() can take that untouched default out of old worlds.
const outgoing = [...tableText.slice(start, end).matchAll(/^\s*"(minecraft:[a-z0-9_]+)": ([0-9.]+),$/gm)].map((m) => [m[1], Number(m[2])]);
const dropped = outgoing.filter(([id]) => !(id in prices));
if (dropped.length) {
    const HEAD = "export const DROPPED_DEFAULT_PRICES = {";
    const text = readFileSync(ECO + "price_history.js", "utf8");
    const at = text.indexOf(HEAD);
    const known = at < 0 ? [] : [...text.slice(at, text.indexOf("\n};", at)).matchAll(/"(minecraft:[a-z0-9_]+)": ([0-9.]+)/g)].map((m) => [m[1], Number(m[2])]);
    const all = Object.entries({ ...Object.fromEntries(known), ...Object.fromEntries(dropped) });
    const rows = [];
    for (const [k, v] of all) {
        const e = `"${k}": ${v}`;
        if (rows.length && rows[rows.length - 1].length + e.length + 2 <= 116) rows[rows.length - 1] += `, ${e}`;
        else rows.push(`    ${e}`);
    }
    const block = `${HEAD}\n${rows.map((l) => l + ",").join("\n")}\n};\n`;
    const note = "// Products that lost their default price (unobtainable in survival), with their last default.\n";
    writeFileSync(ECO + "price_history.js", at < 0 ? `${text}\n${note}${block}` : text.slice(0, at) + block + text.slice(text.indexOf("\n};", at) + 4));
    console.log(`recorded ${dropped.length} dropped default price(s) in eco/price_history.js DROPPED_DEFAULT_PRICES`);
}

const body = Object.entries(prices).map(([k, v]) => `    "${k}": ${v},`).join("\n");
writeFileSync(ECO + "price_table.js", tableText.slice(0, start) + `export const DEFAULT_PRICES = {\n${body}\n};\n`);
console.log(`synced ${Object.keys(prices).length} prices into eco/price_table.js`);
