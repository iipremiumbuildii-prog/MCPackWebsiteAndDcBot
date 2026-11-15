// Scenario tests for the Zone Wand (world/zonewand.js) and the Protected Zones screens it drives
// (world/zones_menu.js). SKIPs cleanly if the wand has not been written yet. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.zonewand.test.mjs      (from ROOT)
//
// Every form is answered through __uiHarness.pick/respond: an unanswered form fails the test, so a
// click that quietly opened nothing (or opened one screen too many) cannot pass.
//
// NOT covered here (verified only by reading):
//   - particles actually appearing: player.spawnParticle is a no-op stub in the mock, so the test
//     counts the calls and checks where they would land, nothing more.
//   - the order the real game fires itemUse vs playerInteractWithBlock for one tap on a block. Both
//     orders are guarded (recent-click stamps + a view raycast); only "use in the air" and "use
//     aimed at a block" are driven here.
//   - real reach distance for the "aimed at a block" raycast (the mock returns what a test sets).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { CustomCommandStatus, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const WAND_FILE = fileURLToPath(new URL("../../BP/scripts/world/zonewand.js", import.meta.url));
if (!existsSync(WAND_FILE)) {
    test("SKIP zonewand (no BP/scripts/world/zonewand.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    // Only the pieces this feature is made of: protect.js turns zone flags into cancels, and
    // zones_menu.js pulls the wand in exactly as it does in the pack (world/index.js -> commands.js
    // -> zones_menu.js -> zonewand.js). Not the whole world module, so holograms/warps changes
    // elsewhere cannot break this file.
    await import("../../BP/scripts/world/protect.js");
    const { openZones } = await import("../../BP/scripts/world/zones_menu.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const wand = await import("../../BP/scripts/world/zonewand.js");
    const { getSelection, setPos1, setPos2 } = await import("../../BP/scripts/we/selection.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();

    const dim = __harness.dimension();
    const nether = __harness.dimension("minecraft:nether");
    const TOP = dim.heightRange.max - 1;
    const BOTTOM = dim.heightRange.min;

    // The exact text an admin sees, spelled out so a reworded screen shows up here.
    const WAND_ID = "sg:zone_wand";
    const NEW_ZONE = "§aNew zone";
    const FROM_SELECTION = "From my wand selection\n§r§8two Zone Wand clicks";
    const CREATE_FROM_WAND = "New zone from selection";
    // The New Zone form after name + sky-to-void: build, doors, containers, PvP, can-be-hurt,
    // explosions, gens - the protective defaults.
    const RULES = [false, true, true, true, true, false, false];

    const admin = __harness.addPlayer({ name: "WandAdmin", op: true, location: { x: 6000, y: 65, z: 6000 } });
    const player = __harness.addPlayer({ name: "WandPlayer", op: false, location: { x: 6000, y: 65, z: 6000 } });

    // --- helpers ------------------------------------------------------------------------------

    async function flush() {
        for (let i = 0; i < 100; i++) await Promise.resolve(); // flow()/menu()/modal()/show() chains
    }
    function begin() {
        __uiHarness.clear();
        __harness.clearExceptions();
    }
    function settled() {
        const ex = __harness.getExceptions();
        assert.deepEqual(ex, [], `a Zone Wand flow threw: ${ex[0]?.stack ?? ex[0]}`);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    }
    async function drive(opener) {
        await opener();
        await flush();
        settled();
    }
    function hold(p, item = WAND_ID) {
        p.getComponent("minecraft:inventory").container.setItem(0, item ? new ItemStack(item, 1) : undefined);
        p.selectedSlotIndex = 0;
    }
    function held(p) {
        return p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
    }
    function wandsIn(p) {
        const c = p.getComponent("minecraft:inventory").container;
        let n = 0;
        for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === WAND_ID) n++;
        return n;
    }
    function stone(pos, d) {
        d.setBlockType(pos, "minecraft:stone");
        return d.getBlock(pos);
    }
    // Survival left click: the before-break event, with whatever is in hand.
    function leftBreak(p, pos, d = dim) {
        const ev = __harness.fireBefore("playerBreakBlock", { player: p, block: stone(pos, d), dimension: d, itemStack: held(p) });
        __harness.runTicks(1);
        return ev;
    }
    // Creative left click: the wand cannot break blocks there, so only entityHitBlock arrives.
    function leftHit(p, pos, d = dim) {
        __harness.fireAfter("entityHitBlock", { damagingEntity: p, hitBlock: stone(pos, d), blockFace: "Up" });
        __harness.runTicks(1);
    }
    function rightClick(p, pos, { sneak = false, d = dim, first = true } = {}) {
        p.isSneaking = sneak;
        const ev = __harness.fireBefore("playerInteractWithBlock", {
            player: p,
            block: stone(pos, d),
            blockFace: "Up",
            faceLocation: pos,
            itemStack: held(p),
            isFirstEvent: first,
        });
        __harness.runTicks(1);
        p.isSneaking = false;
        return ev;
    }
    function useInAir(p, { sneak = false } = {}) {
        __harness.runTicks(5); // past the "that use was really a click on a block" window
        p.isSneaking = sneak;
        const ev = __harness.fireBefore("itemUse", { source: p, itemStack: held(p) });
        __harness.runTicks(1);
        p.isSneaking = false;
        return ev;
    }
    function mark(p, a, b, d = dim) {
        __harness.runTicks(10); // no dedupe carry-over from an earlier click
        leftBreak(p, a, d);
        rightClick(p, b, { d });
    }
    function bar(p) {
        return String(p.hud.actionBar ?? "").replace(/§./g, "");
    }
    function breakBlocked(p, pos) {
        const ev = __harness.fireBefore("playerBreakBlock", { player: p, block: stone(pos, dim), dimension: dim });
        return ev.cancel === true;
    }
    function texts(declared) {
        return (declared.buttons ?? []).map((b) => b?.text ?? String(b));
    }

    // ---------------------------------------------------------------------------------------------
    // Corners
    // ---------------------------------------------------------------------------------------------

    test("left-click (break event) sets corner 1 and cancels the break; the same click as entityHitBlock is ignored", () => {
        hold(admin);
        const c = { x: 6000, y: 64, z: 6000 };
        const ev = leftBreak(admin, c);
        assert.equal(ev.cancel, true, "the wand never breaks the block it marks");
        assert.equal(bar(admin), "Corner 1 set - right-click the opposite corner");
        admin.hud.actionBar = undefined;
        leftHit(admin, c); // one left click arriving a second time
        assert.equal(admin.hud.actionBar, undefined, "the duplicate hit is deduped, not announced twice");
        assert.equal(wand.getZoneSelection(admin), undefined, "one corner is not a selection yet");
    });

    test("a creative left click (entityHitBlock alone) sets corner 1; a break right after it is cancelled but not counted twice", () => {
        __harness.runTicks(10);
        const c = { x: 5990, y: 64, z: 5990 };
        leftHit(admin, c);
        assert.equal(bar(admin), "Corner 1 set - right-click the opposite corner");
        admin.hud.actionBar = undefined;
        const ev = leftBreak(admin, c);
        assert.equal(ev.cancel, true);
        assert.equal(admin.hud.actionBar, undefined, "deduped the other way round too");
    });

    test("right-click sets corner 2, cancels the interaction, and the action bar gives the size", () => {
        const ev = rightClick(admin, { x: 6011, y: 66, z: 6008 });
        assert.equal(ev.cancel, true, "a wand click on a door or chest must not also use it");
        const sel = wand.getZoneSelection(admin);
        assert.deepEqual(sel.min, { x: 5990, y: 64, z: 5990 }, "corner 1 is the creative click's block");
        assert.deepEqual(sel.max, { x: 6011, y: 66, z: 6008 });
        assert.equal(bar(admin), "Zone selection 22 x 3 x 19 - sneak + use the wand to make it a zone");

        const held = rightClick(admin, { x: 6050, y: 64, z: 6050 }, { first: false }); // button held down
        assert.equal(held.cancel, true, "every repeat of a held click is cancelled");
        assert.deepEqual(wand.getZoneSelection(admin).max, { x: 6011, y: 66, z: 6008 }, "but only the first one moves a corner");
    });

    // ---------------------------------------------------------------------------------------------
    // Making, opening and resizing zones with the wand
    // ---------------------------------------------------------------------------------------------

    test("sneak + right-click away from any zone opens the create form; sky to void on covers the whole column and protects at once", async () => {
        begin();
        __uiHarness.respond(admin, { formValues: ["wandspawn", true, ...RULES] });
        rightClick(admin, { x: 6100, y: 64, z: 6100 }, { sneak: true });
        await flush();
        settled(); // also proves no follow-up screen opened: it would have gone unanswered

        const r = regions.getRegion("wandspawn");
        assert.ok(r, "the zone exists");
        assert.deepEqual(r.min, { x: 5990, y: BOTTOM, z: 5990 });
        assert.deepEqual(r.max, { x: 6011, y: TOP, z: 6008 });
        assert.equal(breakBlocked(player, { x: 6000, y: 65, z: 6000 }), true, "a normal player's break is stopped straight away");
        assert.equal(breakBlocked(player, { x: 6000, y: 250, z: 6000 }), true, "far above the clicks too");
        assert.equal(breakBlocked(player, { x: 6050, y: 65, z: 6050 }), false, "outside, nothing changed");
        assert.equal(wand.getZoneSelection(admin), undefined, "the selection is used up");
    });

    test("with sky to void off the zone is exactly the box between the corners, and the preview remembers that", async () => {
        mark(admin, { x: 6200, y: 70, z: 6200 }, { x: 6205, y: 72, z: 6210 });
        begin();
        __uiHarness.respond(admin, { formValues: ["wandbox", false, ...RULES] });
        rightClick(admin, { x: 6300, y: 64, z: 6300 }, { sneak: true });
        await flush();
        settled();

        const r = regions.getRegion("wandbox");
        assert.deepEqual(r.min, { x: 6200, y: 70, z: 6200 });
        assert.deepEqual(r.max, { x: 6205, y: 72, z: 6210 });
        assert.equal(breakBlocked(player, { x: 6202, y: 71, z: 6205 }), true);
        assert.equal(breakBlocked(player, { x: 6202, y: 75, z: 6205 }), false, "above the box is not protected");
        assert.equal(wand.wantsFullHeight(admin), false, "the preview follows the admin's answer");
        wand.rememberFullHeight(admin, true);
    });

    test("sneak + right-click with nothing marked explains what to do and opens nothing", async () => {
        begin();
        rightClick(admin, { x: 6300, y: 64, z: 6300 }, { sneak: true });
        await flush();
        settled();
        assert.equal(bar(admin), "Mark the area first - left-click one corner, right-click the opposite corner");
    });

    test("sneak + right-click inside a zone opens that zone's own menu", async () => {
        begin();
        const seen = __uiHarness.discover(admin);
        rightClick(admin, { x: 6000, y: 64, z: 6000 }, { sneak: true });
        await flush();
        const declared = await seen;
        settled();
        assert.equal(declared.title, "wandspawn");
        assert.ok(texts(declared).includes("Resize to my selection"), texts(declared).join(" | "));
        assert.ok(texts(declared).includes("Rules") && texts(declared).includes("§cDelete this zone"), "the existing per-zone menu");
    });

    test('"Resize to my selection" moves the zone onto the new box, keeps sky to void, and uses the box up', async () => {
        mark(admin, { x: 5980, y: 64, z: 5980 }, { x: 5995, y: 64, z: 5996 });
        begin();
        __uiHarness.pick(admin, "Resize to my selection");
        __uiHarness.respond(admin, { canceled: true }); // the zone's own screen, shown again
        rightClick(admin, { x: 6000, y: 64, z: 6000 }, { sneak: true }); // still inside the old box
        await flush();
        settled();

        const r = regions.getRegion("wandspawn");
        assert.deepEqual(r.min, { x: 5980, y: BOTTOM, z: 5980 });
        assert.deepEqual(r.max, { x: 5995, y: TOP, z: 5996 });
        assert.equal(wand.getZoneSelection(admin), undefined);
        assert.equal(breakBlocked(player, { x: 5985, y: 65, z: 5985 }), true, "the new area is protected");
        assert.equal(breakBlocked(player, { x: 6005, y: 65, z: 6005 }), false, "the old area is free again");
    });

    test("use in the air opens Protected Zones with the create button first, and that button makes the zone", async () => {
        mark(admin, { x: 6400, y: 64, z: 6400 }, { x: 6404, y: 64, z: 6404 });
        begin();
        const seen = __uiHarness.discover(admin);
        useInAir(admin);
        await flush();
        const declared = await seen;
        settled();
        assert.equal(declared.title, "Protected Zones");
        assert.equal(texts(declared)[0], CREATE_FROM_WAND);
        assert.match(String(declared.body), /Zone Wand selection: §f5 x 1 x 5/);

        begin();
        __harness.setAimedBlock(admin, dim.getBlock({ x: 6401, y: 64, z: 6401 }));
        const aimed = useInAir(admin);
        await flush();
        settled(); // a use aimed at a block is a click, not the menu: nothing may open
        assert.equal(aimed.cancel, true);
        __harness.setAimedBlock(admin, undefined);

        begin();
        __uiHarness.pick(admin, CREATE_FROM_WAND);
        __uiHarness.respond(admin, { formValues: ["wandair", true, ...RULES] });
        __uiHarness.respond(admin, { canceled: true }); // the new zone's own screen
        const ev = useInAir(admin, { sneak: true });
        assert.equal(ev.cancel, true);
        await flush();
        settled();
        const r = regions.getRegion("wandair");
        assert.deepEqual(r.min, { x: 6400, y: BOTTOM, z: 6400 });
        assert.deepEqual(r.max, { x: 6404, y: TOP, z: 6404 });
        assert.equal(wand.getZoneSelection(admin), undefined);

        begin();
        const again = __uiHarness.discover(admin);
        await drive(() => openZones(admin, undefined));
        assert.equal(texts(await again)[0], NEW_ZONE, "no selection, no create button");
    });

    // ---------------------------------------------------------------------------------------------
    // Everyone else, the command, and the menu's fallback
    // ---------------------------------------------------------------------------------------------

    test("a non-admin holding the wand gets nothing, and their ordinary break and clicks are not cancelled", async () => {
        hold(player);
        const calls = [];
        const orig = player.spawnParticle;
        player.spawnParticle = (id, loc) => (calls.push(id), orig(id, loc));
        try {
            const pos = { x: 6500, y: 64, z: 6500 };
            assert.equal(leftBreak(player, pos).cancel, false, "their block break goes ahead");
            leftHit(player, pos);
            assert.equal(rightClick(player, { x: 6501, y: 64, z: 6501 }).cancel, false);
            assert.equal(rightClick(player, { x: 6502, y: 64, z: 6502 }, { sneak: true }).cancel, false);
            begin();
            assert.equal(useInAir(player).cancel, false);
            await flush();
            settled(); // any form opening here would be unanswered
            assert.equal(wand.getZoneSelection(player), undefined);
            assert.equal(player.hud.actionBar, undefined, "not even an action-bar hint");
            __harness.runTicks(30);
            assert.equal(calls.length, 0, "and no preview is drawn for them");
            const res = __harness.runCommand(player, "zonewand");
            assert.equal(res.status, CustomCommandStatus.Failure, "/zonewand is admin-only");
        } finally {
            player.spawnParticle = orig;
            hold(player, undefined);
        }
    });

    test("/zonewand hands an admin the wand", () => {
        const before = wandsIn(admin);
        const res = __harness.runCommand(admin, "zonewand");
        __harness.runTicks(1);
        assert.equal(res.status, CustomCommandStatus.Success);
        assert.equal(wandsIn(admin), before + 1);
    });

    test('"From my wand selection" takes the Zone Wand box first, falls back to WorldEdit, and hands over a Zone Wand when neither exists', async () => {
        const builder = __harness.addPlayer({ name: "WandBuilder", op: true, location: { x: 7000, y: 65, z: 7000 } });
        setPos1(builder, { x: 7000, y: 64, z: 7000 });
        setPos2(builder, { x: 7003, y: 65, z: 7003 });
        begin();
        __uiHarness.pick(builder, NEW_ZONE);
        __uiHarness.pick(builder, FROM_SELECTION);
        __uiHarness.respond(builder, { formValues: ["fromwe", false, ...RULES] });
        __uiHarness.respond(builder, { canceled: true }); // the new zone's own screen
        await drive(() => openZones(builder, undefined));
        assert.deepEqual(regions.getRegion("fromwe").min, { x: 7000, y: 64, z: 7000 }, "the WorldEdit selection is the fallback");
        assert.deepEqual(regions.getRegion("fromwe").max, { x: 7003, y: 65, z: 7003 });

        hold(builder);
        mark(builder, { x: 7100, y: 64, z: 7100 }, { x: 7102, y: 64, z: 7102 });
        begin();
        __uiHarness.pick(builder, NEW_ZONE);
        __uiHarness.pick(builder, FROM_SELECTION);
        __uiHarness.respond(builder, { formValues: ["fromwand", false, ...RULES] });
        __uiHarness.respond(builder, { canceled: true });
        await drive(() => openZones(builder, undefined));
        assert.deepEqual(regions.getRegion("fromwand").min, { x: 7100, y: 64, z: 7100 }, "the Zone Wand box wins over WorldEdit");
        assert.deepEqual(regions.getRegion("fromwand").max, { x: 7102, y: 64, z: 7102 });
        assert.equal(wand.getZoneSelection(builder), undefined, "the Zone Wand box is used up");
        assert.ok(getSelection(builder), "the WorldEdit selection is left alone");

        const fresh = __harness.addPlayer({ name: "WandFresh", op: true, location: { x: 7200, y: 65, z: 7200 } });
        const zonesBefore = regions.listRegions().length;
        begin();
        __uiHarness.pick(fresh, NEW_ZONE);
        __uiHarness.pick(fresh, FROM_SELECTION);
        __uiHarness.respond(fresh, { canceled: true }); // the one "No selection yet" screen
        await drive(() => openZones(fresh, undefined));
        assert.equal(wandsIn(fresh), 1, "a Zone Wand is handed over there and then");
        assert.equal(regions.listRegions().length, zonesBefore, "and nothing was created");
    });

    // ---------------------------------------------------------------------------------------------
    // Dimensions, leaving, and the preview
    // ---------------------------------------------------------------------------------------------

    test("a selection belongs to its dimension and is dropped when the admin leaves", async () => {
        const traveller = __harness.addPlayer({ name: "WandTraveller", op: true, location: { x: 8000, y: 65, z: 8000 } });
        hold(traveller);
        mark(traveller, { x: 8000, y: 64, z: 8000 }, { x: 8003, y: 64, z: 8003 });
        assert.ok(wand.getZoneSelection(traveller), "sanity: marked in the overworld");

        traveller.teleport({ x: 8000, y: 64, z: 8000 }, { dimension: nether });
        assert.equal(wand.getZoneSelection(traveller), undefined, "not offered in the nether");
        begin();
        rightClick(traveller, { x: 8001, y: 64, z: 8001 }, { sneak: true, d: nether });
        await flush();
        settled(); // no create form for an overworld box
        assert.match(bar(traveller), /^Mark the area first/);
        begin();
        const seen = __uiHarness.discover(traveller);
        useInAir(traveller);
        await flush();
        assert.equal(texts(await seen)[0], NEW_ZONE, "no create button in the nether either");
        settled();
        __harness.runTicks(10);
        leftBreak(traveller, { x: 8001, y: 64, z: 8001 }, nether);
        assert.equal(bar(traveller), "Corner 1 set - right-click the opposite corner", "the nether gets its own box");

        traveller.teleport({ x: 8000, y: 64, z: 8000 }, { dimension: dim });
        assert.deepEqual(wand.getZoneSelection(traveller)?.max, { x: 8003, y: 64, z: 8003 }, "the portal trip did not wipe the overworld box");

        wand.rememberFullHeight(traveller, false);
        __harness.fireAfter("playerLeave", { playerId: traveller.id, playerName: traveller.name });
        __harness.removePlayer(traveller);
        __harness.rejoinPlayer(traveller);
        assert.equal(wand.getZoneSelection(traveller), undefined, "gone after leaving");
        assert.equal(wand.wantsFullHeight(traveller), true, "and the sky-to-void answer is back to its default");
    });

    test("while held, the preview is capped, shows sky to void as a column only when that is on, and stops when the wand is put away", () => {
        // A crowd of small zones around the admin, and a huge selection, to push every cap.
        for (let i = 0; i < 10; i++) {
            regions.createRegion(`near${i}`, dim, { x: 5960 + i * 6, y: 60, z: 5960 }, { x: 5963 + i * 6, y: 70, z: 5963 });
        }
        admin.location = { x: 5990.5, y: 65, z: 5990.5 };
        hold(admin);
        mark(admin, { x: 5700, y: 64, z: 5700 }, { x: 6300, y: 64, z: 6300 });
        wand.rememberFullHeight(admin, true);

        const calls = [];
        const orig = admin.spawnParticle;
        admin.spawnParticle = (id, loc) => (calls.push({ id, loc }), orig(id, loc));
        try {
            __harness.runTicks(10); // exactly one refresh
            const box = calls.filter((c) => c.id === "minecraft:endrod");
            const zones = calls.filter((c) => c.id !== "minecraft:endrod");
            assert.ok(calls.length <= wand.MAX_PARTICLES, `${calls.length} particles in one refresh`);
            assert.ok(box.length > 0 && box.length <= wand.SELECTION_PARTICLES, `selection: ${box.length}`);
            assert.ok(zones.length > 0 && zones.length <= wand.NEARBY_PARTICLES, `nearby zones: ${zones.length}`);
            assert.ok(box.some((c) => c.loc.y > 80) && box.some((c) => c.loc.y < 50), "sky to void on: the corner posts run up and down");
            assert.ok(zones.every((c) => c.loc.x < 6100), "zones more than ~48 blocks away are not drawn");

            wand.rememberFullHeight(admin, false);
            calls.length = 0;
            __harness.runTicks(10);
            const flat = calls.filter((c) => c.id === "minecraft:endrod");
            assert.ok(flat.length > 0);
            assert.ok(flat.every((c) => c.loc.y >= 64 && c.loc.y <= 65), "sky to void off: only the box between the corners");

            hold(admin, "minecraft:stick");
            calls.length = 0;
            __harness.runTicks(30);
            assert.equal(calls.length, 0, "nothing is drawn once the wand is put away");

            hold(admin);
            __harness.runTicks(10);
            assert.ok(calls.length > 0, "and it comes back when the wand is in hand again");
            assert.deepEqual(__harness.getExceptions(), [], "drawing never throws out of the interval");
        } finally {
            admin.spawnParticle = orig;
            wand.rememberFullHeight(admin, true);
        }
    });

    await run();
}
