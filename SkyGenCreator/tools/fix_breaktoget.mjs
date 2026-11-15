// Diamond Block and Emerald Block were slowed (220 / 130 ticks) to keep them in line with the
// ore ladder; the other three keep the old 100-tick dropper interval.
import { readFileSync, writeFileSync } from "node:fs";
const f = "harness/tests/scenario.breaktoget.test.mjs";
let t = readFileSync(f, "utf8");
const a = 'assert.equal(t.delay, 100, "its own respawn time is the old 100-tick interval");';
if (!t.includes(a)) throw new Error("anchor missing");
t = t.replace(a, 'const own = { diamond_dropper: 220, emerald_dropper: 130 }[id] ?? 100;\n        assert.equal(t.delay, own, `${id}: its own respawn time (diamond and emerald blocks were slowed for balance)`);');
writeFileSync(f, t);
console.log("patched");
