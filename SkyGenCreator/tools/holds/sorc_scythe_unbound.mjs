// tools/holds/sorc_scythe_unbound.mjs - read-only: the screenshot puts the eye at about (0, 22.5, 0) of the scythe's
// OWN model space, looking exactly along -Z (see sorc_scythe_shot.mjs). If the game drew the item unbound and without
// its hold rotation, what would each hand-held attachable put in front of that eye? For each geometry: model AABB,
// whether the eye point is inside any cube (or within 2 units of one), and the nearest cube in the -Z half-space.
import { loadGeo, points, aabb, fmt } from "./bbox.mjs";

const EYE = [0, Number(process.argv[2] ?? 22.55), 0];
const list = [
    ["RP/models/entity/sorc/sorc_scythe.geo.json"],
    ["RP/models/entity/sorc/sorc_axe.geo.json"],
    ["RP/models/entity/sorc/sorc_blade.geo.json"],
    ["RP/models/entity/sorc/sorc_bow.geo.json"],
    ["RP/models/entity/sorc/sorc_staff.geo.json"],
    ["RP/models/entity/attachable/crusader_battleaxe.geo.json"],
    ["RP/models/entity/attachable/crusader_sword.geo.json"],
    ["RP/models/entity/attachable/crusader_spear.geo.json"],
];
for (const [rel] of list) {
    const geo = loadGeo(rel);
    const { byBone, pts } = points(geo);
    const box = aabb(pts);
    let inside = 0, near = 0, ahead = Infinity;
    for (const [bone, ps] of Object.entries(byBone))
        for (let i = 0; i < ps.length; i += 8) {
            const b = aabb(ps.slice(i, i + 8));
            const dx = Math.max(b.lo[0] - EYE[0], 0, EYE[0] - b.hi[0]);
            const dy = Math.max(b.lo[1] - EYE[1], 0, EYE[1] - b.hi[1]);
            const dz = Math.max(b.lo[2] - EYE[2], 0, EYE[2] - b.hi[2]);
            const d = Math.hypot(dx, dy, dz);
            if (d === 0) inside++;
            else if (d < 2) near++;
            if (b.lo[2] < EYE[2]) ahead = Math.min(ahead, d);
        }
    console.log(`${rel.split("/").pop().padEnd(28)} lo ${fmt(box.lo)} hi ${fmt(box.hi)}  eye inside ${inside} cube(s), within 2 units of ${near} more; nearest cube ahead ${ahead.toFixed(2)}`);
}
