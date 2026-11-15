// Pure geometry. Every generator yields block positions; nothing here touches the world, so the
// shapes can be counted for a size estimate before an edit is allowed to start.

function ellipsoidInside(dx, dy, dz, rx, ry, rz) {
    const nx = dx / (rx + 0.5);
    const ny = dy / (ry + 0.5);
    const nz = dz / (rz + 0.5);
    return nx * nx + ny * ny + nz * nz <= 1;
}

/** Sphere / ellipsoid centred on `center`. Hollow keeps only the shell. */
export function* spherePoints(center, rx, ry, rz, hollow) {
    for (let dx = -rx; dx <= rx; dx++) {
        for (let dy = -ry; dy <= ry; dy++) {
            for (let dz = -rz; dz <= rz; dz++) {
                if (!ellipsoidInside(dx, dy, dz, rx, ry, rz)) continue;
                if (hollow) {
                    const shell =
                        !ellipsoidInside(dx + 1, dy, dz, rx, ry, rz) ||
                        !ellipsoidInside(dx - 1, dy, dz, rx, ry, rz) ||
                        !ellipsoidInside(dx, dy + 1, dz, rx, ry, rz) ||
                        !ellipsoidInside(dx, dy - 1, dz, rx, ry, rz) ||
                        !ellipsoidInside(dx, dy, dz + 1, rx, ry, rz) ||
                        !ellipsoidInside(dx, dy, dz - 1, rx, ry, rz);
                    if (!shell) continue;
                }
                yield { x: center.x + dx, y: center.y + dy, z: center.z + dz };
            }
        }
    }
}

export function sphereCount(rx, ry, rz, hollow) {
    const full = (4 / 3) * Math.PI * (rx + 0.5) * (ry + 0.5) * (rz + 0.5);
    if (!hollow) return Math.ceil(full);
    const inner = (4 / 3) * Math.PI * Math.max(0, rx - 0.5) * Math.max(0, ry - 0.5) * Math.max(0, rz - 0.5);
    return Math.ceil(Math.max(full - inner, 1));
}

function discInside(dx, dz, radius) {
    const nx = dx / (radius + 0.5);
    const nz = dz / (radius + 0.5);
    return nx * nx + nz * nz <= 1;
}

/** Vertical cylinder whose bottom layer sits at `base.y`. Negative height grows downwards. */
export function* cylPoints(base, radius, height, hollow) {
    const h = Math.abs(height) || 1;
    const dir = height < 0 ? -1 : 1;
    for (let i = 0; i < h; i++) {
        const y = base.y + i * dir;
        for (let dx = -radius; dx <= radius; dx++) {
            for (let dz = -radius; dz <= radius; dz++) {
                if (!discInside(dx, dz, radius)) continue;
                if (hollow) {
                    const edge =
                        !discInside(dx + 1, dz, radius) ||
                        !discInside(dx - 1, dz, radius) ||
                        !discInside(dx, dz + 1, radius) ||
                        !discInside(dx, dz - 1, radius);
                    const cap = i === 0 || i === h - 1;
                    if (!edge && !cap) continue;
                }
                yield { x: base.x + dx, y, z: base.z + dz };
            }
        }
    }
}

export function cylCount(radius, height, hollow) {
    const h = Math.abs(height) || 1;
    const area = Math.PI * (radius + 0.5) * (radius + 0.5);
    if (!hollow) return Math.ceil(area * h);
    const ring = 2 * Math.PI * (radius + 0.5);
    return Math.ceil(ring * h + area * 2);
}

/** Square pyramid with a `size` x `size` base at `base.y`, narrowing by one ring per layer. */
export function* pyramidPoints(base, size, hollow) {
    for (let i = 0; i < size; i++) {
        const half = size - 1 - i;
        const y = base.y + i;
        for (let dx = -half; dx <= half; dx++) {
            for (let dz = -half; dz <= half; dz++) {
                if (hollow && i > 0 && Math.abs(dx) !== half && Math.abs(dz) !== half) continue;
                yield { x: base.x + dx, y, z: base.z + dz };
            }
        }
    }
}

export function pyramidCount(size, hollow) {
    let n = 0;
    for (let i = 0; i < size; i++) {
        const side = 2 * (size - 1 - i) + 1;
        n += hollow && i > 0 ? Math.max(1, side * 4 - 4) : side * side;
    }
    return n;
}

/** Flat disc - how you get a floor under your feet when the world is empty sky. */
export function* discPoints(center, radius) {
    for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
            if (!discInside(dx, dz, radius)) continue;
            yield { x: center.x + dx, y: center.y, z: center.z + dz };
        }
    }
}

export function discCount(radius) {
    return Math.ceil(Math.PI * (radius + 0.5) * (radius + 0.5));
}

/** 3D Bresenham between two block positions, inclusive of both ends. */
export function* linePoints(a, b) {
    let x = a.x;
    let y = a.y;
    let z = a.z;
    const dx = Math.abs(b.x - x);
    const dy = Math.abs(b.y - y);
    const dz = Math.abs(b.z - z);
    const sx = b.x > x ? 1 : -1;
    const sy = b.y > y ? 1 : -1;
    const sz = b.z > z ? 1 : -1;
    if (dx >= dy && dx >= dz) {
        let ey = 2 * dy - dx;
        let ez = 2 * dz - dx;
        for (let i = 0; i <= dx; i++) {
            yield { x, y, z };
            if (ey >= 0) {
                y += sy;
                ey -= 2 * dx;
            }
            if (ez >= 0) {
                z += sz;
                ez -= 2 * dx;
            }
            ey += 2 * dy;
            ez += 2 * dz;
            x += sx;
        }
    } else if (dy >= dx && dy >= dz) {
        let ex = 2 * dx - dy;
        let ez = 2 * dz - dy;
        for (let i = 0; i <= dy; i++) {
            yield { x, y, z };
            if (ex >= 0) {
                x += sx;
                ex -= 2 * dy;
            }
            if (ez >= 0) {
                z += sz;
                ez -= 2 * dy;
            }
            ex += 2 * dx;
            ez += 2 * dz;
            y += sy;
        }
    } else {
        let ex = 2 * dx - dz;
        let ey = 2 * dy - dz;
        for (let i = 0; i <= dz; i++) {
            yield { x, y, z };
            if (ex >= 0) {
                x += sx;
                ex -= 2 * dz;
            }
            if (ey >= 0) {
                y += sy;
                ey -= 2 * dz;
            }
            ex += 2 * dx;
            ey += 2 * dy;
            z += sz;
        }
    }
}

/** Every block position in a cuboid, in x/y/z order. */
export function* cuboidPoints(min, max) {
    for (let x = min.x; x <= max.x; x++) {
        for (let y = min.y; y <= max.y; y++) {
            for (let z = min.z; z <= max.z; z++) yield { x, y, z };
        }
    }
}

/** The shell of a cuboid: `walls` skips the top and bottom, `faces` keeps them. */
export function* shellPoints(min, max, includeCaps) {
    for (let x = min.x; x <= max.x; x++) {
        for (let y = min.y; y <= max.y; y++) {
            for (let z = min.z; z <= max.z; z++) {
                const side = x === min.x || x === max.x || z === min.z || z === max.z;
                const cap = y === min.y || y === max.y;
                if (side || (includeCaps && cap)) yield { x, y, z };
            }
        }
    }
}

export function boundsOfPoints(points) {
    let min;
    let max;
    for (const p of points) {
        if (!min) {
            min = { ...p };
            max = { ...p };
            continue;
        }
        if (p.x < min.x) min.x = p.x;
        if (p.y < min.y) min.y = p.y;
        if (p.z < min.z) min.z = p.z;
        if (p.x > max.x) max.x = p.x;
        if (p.y > max.y) max.y = p.y;
        if (p.z > max.z) max.z = p.z;
    }
    return min ? { min, max } : undefined;
}
