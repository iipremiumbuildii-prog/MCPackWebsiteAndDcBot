// tools/review/fixart_list.mjs - lists every art / sound / light problem the 5 reviewers found (read-only).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const want = /art|sound|light|look/i;
for (let i = 1; i <= 5; i++) {
    const list = JSON.parse(readFileSync(DIR + `review_${i}.json`, "utf8"));
    for (const e of list) {
        const probs = (e.problems ?? []).filter((p) => want.test(String(p).slice(0, 30)));
        if (!probs.length) continue;
        console.log(`[${i}] ${e.id}`);
        for (const p of probs) console.log(`    - ${p}`);
        if (e.fix) console.log(`    fix: ${typeof e.fix === "string" ? e.fix : JSON.stringify(e.fix)}`);
    }
}
