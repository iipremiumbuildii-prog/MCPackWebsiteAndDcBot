// Extracts every vanilla behavior-pack entity (all vanilla_* layers) into wraith_diag/ent/<pack>/<name>
// and writes the newest layer per identifier into wraith_diag/latest/<id>.json.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readArchive } from "../vanilla/brarchive.mjs";

const SRC = "C:/XboxGames/Minecraft for Windows_1/Content/data/behavior_packs";
const OUT = import.meta.dirname;

const version = (n) => (n === "vanilla" ? [0] : n.replace(/^[a-z_]+?_(?=\d)/, "").split(".").map(Number));
function cmp(a, b) {
    const x = version(a), y = version(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] ?? 0) - (y[i] ?? 0);
        if (d) return d;
    }
    return 0;
}
const packs = readdirSync(SRC).filter((n) => n === "vanilla" || /^vanilla_\d/.test(n)).sort(cmp);
const latest = {};
let n = 0;
for (const p of packs) {
    const arc = join(SRC, p, "__brarchive", "entities.brarchive");
    if (!existsSync(arc)) continue;
    const dir = join(OUT, "ent", p);
    mkdirSync(dir, { recursive: true });
    for (const e of readArchive(arc)) {
        const name = e.name.replace(/[\\/]/g, "__");
        writeFileSync(join(dir, name), e.data);
        latest[name] = { pack: p, data: e.data };
        n++;
    }
}
mkdirSync(join(OUT, "latest"), { recursive: true });
for (const [name, { pack, data }] of Object.entries(latest)) writeFileSync(join(OUT, "latest", name), data);
console.log(`extracted ${n} entries from ${packs.length} packs; ${Object.keys(latest).length} latest`);
