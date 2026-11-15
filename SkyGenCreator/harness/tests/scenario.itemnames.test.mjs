// Every data-driven item (BP/items/*.json) names itself with "minecraft:display_name". Without one
// the game shows the raw key ("item.sg:crusader_battleaxe"): a lang line like "item.sg:x.name=" is
// not the key it looks up for a data-driven item. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.itemnames.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const ITEMS = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../BP/items");
const files = fs.readdirSync(ITEMS, { recursive: true }).filter((f) => String(f).endsWith(".json"));

test("there are item files to check", () => {
    assert.ok(files.length > 0, ITEMS);
});

test("every BP/items/*.json item has a non-empty minecraft:display_name", () => {
    const bad = [];
    for (const f of files) {
        let json;
        try {
            json = JSON.parse(fs.readFileSync(path.join(ITEMS, f), "utf8"));
        } catch (e) {
            bad.push(`${f}: not valid JSON (${e.message})`);
            continue;
        }
        const item = json["minecraft:item"];
        const id = item?.description?.identifier ?? f;
        const name = item?.components?.["minecraft:display_name"]?.value;
        if (typeof name !== "string" || !name.trim()) bad.push(`${f} (${id}): no minecraft:display_name value`);
    }
    assert.deepEqual(bad, []);
});

await run();
