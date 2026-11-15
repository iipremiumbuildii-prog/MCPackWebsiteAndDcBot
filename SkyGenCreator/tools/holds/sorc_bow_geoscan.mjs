// tools/holds/sorc_bow_geoscan.mjs - read-only: per-geometry oddities that could draw a "stretched texture column"
// independent of the hold pose (biggest cubes, faces whose UV rectangle is far thinner than the face, zero-size
// faces, inflate, unusual keys). Run: node tools/holds/sorc_bow_geoscan.mjs <geo.json relative to the pack root>...
import { loadGeo } from "./bbox.mjs";

const FACES = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
for (const rel of process.argv.slice(2)) {
    const g = loadGeo(rel);
    let cubes = 0;
    const big = [], thin = [], odd = new Set(), keys = new Set();
    for (const b of g.bones) {
        for (const k of Object.keys(b)) keys.add(`bone.${k}`);
        for (const c of b.cubes ?? []) {
            cubes++;
            for (const k of Object.keys(c)) keys.add(`cube.${k}`);
            const vol = c.size[0] * c.size[1] * c.size[2];
            big.push({ b: b.name, size: c.size, origin: c.origin, rot: c.rotation, inflate: c.inflate, vol, long: Math.max(...c.size) });
            if (c.size.some((s) => s < 0)) odd.add(`${b.name}: negative size ${c.size}`);
            if (c.inflate) odd.add(`${b.name}: inflate ${c.inflate}`);
            if (c.uv && !Array.isArray(c.uv)) {
                for (const [f, u] of Object.entries(c.uv)) {
                    const [i, j] = FACES[f] ?? [0, 1];
                    const w = c.size[i], h = c.size[j];
                    if (w * h === 0) continue;
                    const uw = Math.abs(u.uv_size?.[0] ?? 0), vh = Math.abs(u.uv_size?.[1] ?? 0);
                    const sx = uw / w, sy = vh / h;
                    if (Math.min(sx, sy) < 0.2 && Math.max(w, h) >= 4) thin.push(`${b.name} ${f} face ${w}x${h} uv ${uw}x${vh}`);
                }
            }
        }
    }
    big.sort((a, b) => b.long - a.long);
    console.log(`== ${rel}: ${g.bones.length} bones, ${cubes} cubes; keys ${[...keys].join(" ")}`);
    console.log(`   longest cubes: ${big.slice(0, 5).map((c) => `${c.b} size ${JSON.stringify(c.size)} at ${JSON.stringify(c.origin)}${c.rot ? ` rot ${JSON.stringify(c.rot)}` : ""}`).join("\n                  ")}`);
    console.log(`   faces textured from a sliver (uv < 20% of the face, face >= 4): ${thin.length}${thin.length ? "\n     " + thin.slice(0, 12).join("\n     ") : ""}`);
    if (odd.size) console.log(`   odd: ${[...odd].join("; ")}`);
}
