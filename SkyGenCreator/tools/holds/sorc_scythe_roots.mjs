// tools/holds/sorc_scythe_roots.mjs - read-only survey: for every attachable geometry in RP/models/entity (and the
// vanilla attachables with a binding), does the bone that carries the "binding" own any geometry of its own?
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./bbox.mjs";

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
const dir = path.join(ROOT, "RP/models/entity");
for (const f of walk(dir).filter((f) => f.endsWith(".json") && !f.includes(`${path.sep}bosses${path.sep}`))) {
    let j;
    try {
        j = JSON.parse(readFileSync(f, "utf8"));
    } catch {
        continue;
    }
    for (const g of j["minecraft:geometry"] ?? []) {
        const bones = g.bones ?? [];
        const bound = bones.filter((b) => b.binding);
        const roots = bones.filter((b) => !b.parent);
        for (const b of bound.length ? bound : roots) {
            const own = (b.cubes?.length ?? 0) + (b.texture_meshes?.length ?? 0) + (b.poly_mesh ? 1 : 0);
            console.log(`${path.relative(ROOT, f).padEnd(52)} ${g.description.identifier.padEnd(28)} ${b.binding ? "bound" : "UNBOUND root"} bone "${b.name}": ${own ? `${own} own cube(s)` : "EMPTY"}${b.rotation ? ` rest rotation ${JSON.stringify(b.rotation)}` : ""}`);
        }
    }
}
