// scenario.anticheat_blocks_plots - plots building must stay smooth with every BLOCKS check on
// (anticheat/blocks.js): the owner builds and clears a floor in their own placed plot at the fastest
// honest pace through the real world / plots / gens protection chain, and a visitor's refused clicks
// are left to plot protection (no anti-cheat VL piled on top). Loads world + gens + social + plots.
import { addPlayer, assert, block, H, ItemStack, look, S, setBlock, setupAntiCheat, ticks, vl, placeAfter } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat({ also: ["world", "gens", "social", "plots"] });
const B = await import(`${S}anticheat/blocks.js`);
const plots = await import(`${S}plots/plots.js`);
const claim = await import(`${S}plots/claim.js`);
const grid = await import(`${S}plots/grid.js`);
const IDS = [B.NUKER, B.FAST_BREAK, B.REACH, B.FAST_PLACE, B.SCAFFOLD, B.BREAK_ANGLE];

plots.setCfg("size", { x: 20, y: 15, z: 20 });
const dim = H.dimension();
const space = grid.createSpaceAt(dim, { x: 1000, y: 64, z: 1000 }, 0).plot;
assert.ok(space, "the fixture space must exist");
const owner = addPlayer("PlotOwner", { location: { x: 0.5, y: 65, z: 0.5 } });
const loaded = claim.requestLoad(owner, space);
assert.equal(loaded.ok, true, loaded.error);
ticks(60);
assert.equal(space.ownerId, owner.id, "the plot should be placed");

const at = (off) => ({ x: space.min.x + off.x, y: space.min.y + off.y, z: space.min.z + off.z });
const stone = () => new ItemStack("minecraft:stone", 1);
const pick = () => new ItemStack("minecraft:netherite_pickaxe", 1);
const total = (p) => IDS.reduce((n, id) => n + vl(p, id), 0);

// Stand in the middle of the plot on a floor at y offset 5; build on the 7x7 around (not the
// player's own column), two layers high - everything within reach and aimed at.
const centre = at({ x: 10, y: 6, z: 10 });
const cells = [];
for (const dy of [6, 7]) {
    for (let dx = 7; dx <= 13; dx++) {
        for (let dz = 7; dz <= 13; dz++) if (dx !== 10 || dz !== 10) cells.push(at({ x: dx, y: dy, z: dz }));
    }
}

function aimAt(p, point) {
    const eye = p.getHeadLocation();
    look(p, { x: point.x - eye.x, y: point.y - eye.y, z: point.z - eye.z });
}

/** One honest right click on the top of the block under `target`: interact, place, then the block lands. */
function build(p, target) {
    const support = { x: target.x, y: target.y - 1, z: target.z };
    aimAt(p, { x: support.x + 0.5, y: support.y + 1, z: support.z + 0.5 });
    const use = H.fireBefore("playerInteractWithBlock", { player: p, block: block(support), dimension: dim, itemStack: stone(), blockFace: "Up", isFirstEvent: true });
    if (use.cancel) return "use cancelled";
    const ev = H.fireBefore("playerPlaceBlock", {
        player: p,
        block: block(target),
        dimension: dim,
        face: "Up",
        faceLocation: { x: 0.5, y: 1, z: 0.5 },
        permutationToPlace: { type: { id: "minecraft:stone" }, typeId: "minecraft:stone" },
    });
    if (ev.cancel) return "place cancelled";
    placeAfter(p, target, "minecraft:stone");
    return block(target).typeId === "minecraft:stone" ? "" : "removed again";
}

test("plots: the owner builds two layers at the honest maximum (1 a tick, jitter 2) - nothing cancelled or flagged", () => {
    owner.location = { x: centre.x + 0.5, y: centre.y, z: centre.z + 0.5 };
    for (let dx = 6; dx <= 14; dx++) for (let dz = 6; dz <= 14; dz++) setBlock(at({ x: dx, y: 5, z: dz }), "minecraft:stone");
    const jitter = [1, 2, 0, 1];
    let k = 0;
    for (let t = 0; k < cells.length; t++) {
        for (let i = 0; i < jitter[t % jitter.length] && k < cells.length; i++) {
            const target = cells[k++];
            assert.equal(build(owner, target), "", `block ${k} at ${JSON.stringify(target)}`);
        }
        ticks(1);
    }
    assert.equal(total(owner), 0, JSON.stringify(A.core.vlOf(owner)));
});

test("plots: the owner clears it again with an instant pickaxe - nothing cancelled or flagged", () => {
    const jitter = [1, 2, 0, 1];
    let k = cells.length;
    for (let t = 0; k > 0; t++) {
        for (let i = 0; i < jitter[t % jitter.length] && k > 0; i++) {
            const pos = cells[--k]; // top layer first
            aimAt(owner, { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
            const ev = H.fireBefore("playerBreakBlock", { player: owner, block: block(pos), dimension: dim, itemStack: pick() });
            assert.equal(ev.cancel, false, `break ${k}`);
            dim.setBlockType(pos, "minecraft:air");
        }
        ticks(1);
    }
    assert.equal(total(owner), 0, JSON.stringify(A.core.vlOf(owner)));
});

test("plots: a visitor spam-clicking the owner's build is refused by plot protection, not piled with VL", () => {
    const visitor = addPlayer("Visitor", { location: { x: centre.x + 0.5, y: centre.y, z: centre.z + 0.5 } });
    let refused = 0;
    for (let t = 0; t < 40; t++) {
        for (let i = 0; i < 2; i++) {
            const target = cells[(t * 2 + i) % 24];
            const support = { x: target.x, y: target.y - 1, z: target.z };
            aimAt(visitor, { x: support.x + 0.5, y: support.y + 1, z: support.z + 0.5 });
            const ev = H.fireBefore("playerInteractWithBlock", { player: visitor, block: block(support), dimension: dim, itemStack: stone(), blockFace: "Up", isFirstEvent: true });
            if (ev.cancel) refused++;
        }
        ticks(1);
    }
    assert.equal(refused, 80, "protection refuses every click");
    assert.equal(total(visitor), 0);
});

await run();
