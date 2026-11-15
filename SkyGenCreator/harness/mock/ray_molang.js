// harness/mock/ray_molang.js - two small pieces of the @minecraft/server mock, kept out of server.js (already long):
//   blockFromRay()      the body of Dimension.getBlockFromRay, over the mock dimension's sparse block map
//   MolangVariableMap   the real class's setters, recording what a script hands to Dimension.spawnParticle
// server.js wires both in (its makeDimension() and its exports).

// Blocks a raycast passes through unless includePassableBlocks (the mock's stand-in for the engine's "passable" flag).
const PASSABLE_RE =
    /:(short_grass|tall_grass|fern|large_fern|dead_bush|seagrass|kelp|vine|.*_vines?|.*torch|.*sapling|.*_rail|rail|.*button|lever|.*pressure_plate|.*carpet|.*_sign|.*flower.*|dandelion|poppy|.*tulip|.*orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|sugar_cane|wheat|carrots|potatoes|beetroot|redstone_wire|tripwire|web|brown_mushroom|red_mushroom)$/;
const LIQUID_RE = /:(flowing_)?(water|lava)$/;
// entering a cell along +x crosses its West face, along -x its East face (and so on)
const ENTER = { x: ["East", "West"], y: ["Up", "Down"], z: ["South", "North"] };

/**
 * Dimension.getBlockFromRay: the first block the ray enters that stops it, walked cell by cell (Amanatides-Woo)
 * within options.maxDistance. Air never stops it; liquids only with includeLiquidBlocks; passable blocks only with
 * includePassableBlocks; includeTypes / excludeTypes filter the rest. A ray that starts inside a stopping block hits
 * that block. Cells out of the height range or in unloaded chunks let it pass.
 *   cellAt(cell) -> the block permutation stored there (undefined = air / not loaded); view(cell) -> the Block
 */
export function blockFromRay(location, direction, options, { cellAt, view, normId }) {
    const len = Math.hypot(direction.x, direction.y, direction.z);
    if (!(len > 0)) throw new Error("[mock] Dimension.getBlockFromRay: the direction has no length");
    const d = { x: direction.x / len, y: direction.y / len, z: direction.z / len };
    const max = options.maxDistance ?? 128;
    const inc = options.includeTypes?.map(normId);
    const exc = options.excludeTypes?.map(normId);
    const stops = (typeId) => {
        if (LIQUID_RE.test(typeId)) return !!options.includeLiquidBlocks;
        if (PASSABLE_RE.test(typeId) && !options.includePassableBlocks) return false;
        return (!inc || inc.includes(typeId)) && (!exc || !exc.includes(typeId));
    };
    const cell = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
    const step = {};
    const tMax = {};
    const tDelta = {};
    for (const k of ["x", "y", "z"]) {
        step[k] = Math.sign(d[k]);
        tMax[k] = d[k] ? ((d[k] > 0 ? cell[k] + 1 : cell[k]) - location[k]) / d[k] : Infinity;
        tDelta[k] = d[k] ? Math.abs(1 / d[k]) : Infinity;
    }
    let t = 0;
    let face = d.y > 0 ? "Down" : "Up";
    for (let n = 0; n < 4096; n++) {
        const perm = cellAt(cell);
        if (perm && stops(perm.typeId)) {
            const hit = { x: location.x + d.x * t, y: location.y + d.y * t, z: location.z + d.z * t };
            return { block: view({ ...cell }), face, faceLocation: { x: hit.x - cell.x, y: hit.y - cell.y, z: hit.z - cell.z } };
        }
        const k = tMax.x <= tMax.y && tMax.x <= tMax.z ? "x" : tMax.y <= tMax.z ? "y" : "z";
        t = tMax[k];
        if (t > max) return undefined;
        cell[k] += step[k];
        tMax[k] += tDelta[k];
        face = ENTER[k][step[k] > 0 ? 1 : 0];
    }
    return undefined;
}

const num = (v, what) => {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`[mock] MolangVariableMap: ${what} must be a finite number`);
    return v;
};

/** The real MolangVariableMap's setters; __vars holds "variable.name.x"-style keys -> numbers, as Molang reads them. */
export class MolangVariableMap {
    constructor() {
        this.__vars = {};
    }
    setFloat(variableName, number) {
        this.__vars[variableName] = num(number, variableName);
    }
    setVector3(variableName, vector) {
        for (const k of ["x", "y", "z"]) this.__vars[`${variableName}.${k}`] = num(vector?.[k], `${variableName}.${k}`);
    }
    setSpeedAndDirection(variableName, speed, direction) {
        this.__vars[`${variableName}.speed`] = num(speed, `${variableName}.speed`);
        for (const k of ["x", "y", "z"]) this.__vars[`${variableName}.direction_${k}`] = num(direction?.[k], `${variableName}.direction_${k}`);
    }
    setColorRGB(variableName, color) {
        for (const k of ["red", "green", "blue"]) this.__vars[`${variableName}.${k[0]}`] = num(color?.[k], `${variableName}.${k}`);
    }
    setColorRGBA(variableName, color) {
        for (const k of ["red", "green", "blue", "alpha"]) this.__vars[`${variableName}.${k[0]}`] = num(color?.[k], `${variableName}.${k}`);
    }
}
