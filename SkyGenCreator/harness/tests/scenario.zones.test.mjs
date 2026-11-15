// Scenario tests for the "Protected Zones" admin section (world/zones.js + world/zones_menu.js)
// and the protection it turns on through world/regions.js + world/protect.js. SKIPs cleanly if the
// module has not been written yet. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.zones.test.mjs      (from ROOT)
//
// Every menu flow here is driven through the real forms (__uiHarness.pick/respond): an unanswered
// form fails the test, so a screen that quietly stopped existing cannot pass.
//
// NOT covered here (time-boxed out of this pass, verified only by reading):
//   - the particle outline actually appearing: player.spawnParticle is a no-op stub in the mock,
//     so only "it is scheduled, it does not throw, and it expires" is tested.
//   - "Teleport there" landing on the surface: Dimension.getTopmostBlock is modelled, but the
//     fallback path (unloaded chunk) is not exercised.
//   - the enter/leave message flags reaching a player (protect.js's 10-tick sweep owns that; they
//     are only asserted to be stored here).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const ZONES_MENU = fileURLToPath(new URL("../../BP/scripts/world/zones_menu.js", import.meta.url));
if (!existsSync(ZONES_MENU)) {
    test("SKIP zones (no BP/scripts/world/zones_menu.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    await import("../../BP/scripts/world/index.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const { boxAround, listZones } = await import("../../BP/scripts/world/zones.js");
    const { blockedLine, openZones } = await import("../../BP/scripts/world/zones_menu.js");
    const { setPos1, setPos2 } = await import("../../BP/scripts/we/selection.js");
    const { makeGenEgg } = await import("../../BP/scripts/gens/registry.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();

    const dim = __harness.dimension();

    // The exact button/label text an owner sees. Spelled out rather than matched loosely, so a
    // reworded screen shows up here instead of silently skipping a step.
    const NEW_ZONE = "§aNew zone";
    // This path takes the Zone Wand's box first and falls back to the WorldEdit selection, which is
    // what select() below makes (scenario.zonewand covers the Zone Wand side and the fallback order).
    const FROM_SELECTION = "From my wand selection\n§r§8two Zone Wand clicks";
    const AROUND_ME = "Around me\n§r§8a square around you";
    const WHOLE_WORLD = "Whole world\n§r§8outside plots and zones";
    // The New Zone form, in order: sky-to-void, then the seven rules
    // (build, doors, containers, pvp, can-be-hurt, explosions, gens).
    const LOCKED_DOWN = [true, false, true, true, true, true, false, false];

    const admin = __harness.addPlayer({ name: "ZoneAdmin", op: true, location: { x: 1000, y: 65, z: 1000 } });
    const player = __harness.addPlayer({ name: "Zoner", op: false, location: { x: 1000, y: 65, z: 1000 } });

    async function flush() {
        for (let i = 0; i < 40; i++) await Promise.resolve(); // menu()/modal()/show() chains
    }

    // Answer queues are per player and survive a test, so each flow starts from a clean slate and
    // is checked for a form nobody answered.
    function begin() {
        __uiHarness.clear();
        __harness.clearExceptions();
    }
    async function drive(opener) {
        await opener();
        await flush();
        const ex = __harness.getExceptions();
        assert.deepEqual(ex, [], `a Protected Zones flow threw: ${ex[0]?.stack ?? ex[0]}`);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    }

    function select(p, a, b) {
        setPos1(p, a);
        setPos2(p, b);
    }
    function rowText(name) {
        return `${name}\n§r§8${blockedLine(regions.getRegion(name))}`;
    }
    function breakBlocked(p, pos) {
        dim.setBlockType(pos, "minecraft:stone");
        const ev = __harness.fireBefore("playerBreakBlock", { player: p, block: dim.getBlock(pos), dimension: dim });
        return ev.cancel === true;
    }
    // There is no before-place event in the stable API (SPEC rule 3): protect.js reads a placement
    // as "something in hand, clicked on the face below", so that is what a test has to fire.
    // `item` is an item id or a ready-made stack (a gen egg is a block item carrying lore).
    function clickWith(p, pos, item) {
        const under = { x: pos.x, y: pos.y - 1, z: pos.z };
        dim.setBlockType(under, "minecraft:stone");
        return __harness.fireBefore("playerInteractWithBlock", {
            player: p,
            block: dim.getBlock(under),
            blockFace: "Up",
            itemStack: typeof item === "string" ? new ItemStack(item, 1) : item,
            isFirstEvent: true,
        });
    }
    function placeBlocked(p, pos) {
        return clickWith(p, pos, "minecraft:stone").cancel === true;
    }

    // ---------------------------------------------------------------------------------------------
    // Making a zone
    // ---------------------------------------------------------------------------------------------

    test("a zone made from a wand selection protects immediately: no breaking, no placing, inside", async () => {
        select(admin, { x: 1000, y: 64, z: 1000 }, { x: 1010, y: 66, z: 1010 });
        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, FROM_SELECTION);
        __uiHarness.respond(admin, { formValues: ["spawn", ...LOCKED_DOWN] });
        __uiHarness.respond(admin, { canceled: true }); // the new zone's own screen, opened on success
        await drive(() => openZones(admin, undefined));

        assert.ok(regions.getRegion("spawn"), "the zone should exist after the form");
        assert.equal(breakBlocked(player, { x: 1005, y: 65, z: 1005 }), true, "breaking inside is stopped");
        assert.equal(placeBlocked(player, { x: 1005, y: 65, z: 1005 }), true, "placing inside is stopped");
        assert.equal(breakBlocked(player, { x: 1050, y: 65, z: 1050 }), false, "outside the zone nothing changed");

        const creative = __harness.addPlayer({ name: "ZoneCreative", op: true, location: { x: 1005, y: 65, z: 1005 } });
        creative.setGameMode(GameMode.Creative);
        assert.equal(breakBlocked(creative, { x: 1005, y: 65, z: 1005 }), false, "an admin in creative still builds");
    });

    test("sky to void protects far above and far below the two corners that were clicked", () => {
        const region = regions.getRegion("spawn");
        assert.equal(region.min.y, dim.heightRange.min, "the zone reaches the bottom of the world");
        assert.equal(region.max.y, dim.heightRange.max - 1, "and the top");
        assert.equal(breakBlocked(player, { x: 1005, y: 200, z: 1005 }), true, "the air well above the clicks is protected");
        assert.equal(breakBlocked(player, { x: 1005, y: -40, z: 1005 }), true, "and the ground well below them");
    });

    test('"Around me" gives a square of the right size around the admin, with nothing typed', async () => {
        admin.location = { x: 2000, y: 65, z: 2000 };
        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, AROUND_ME);
        __uiHarness.respond(admin, { formValues: [12] }); // the radius slider
        __uiHarness.respond(admin, { formValues: ["mine", false, false, true, true, true, true, false, false] });
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => openZones(admin, undefined));

        const region = regions.getRegion("mine");
        assert.ok(region, "the zone should exist");
        assert.deepEqual(region.min, { x: 1988, y: 53, z: 1988 }, "radius 12 means 12 blocks each way");
        assert.deepEqual(region.max, { x: 2012, y: 77, z: 2012 });
        assert.deepEqual(
            boxAround(dim, admin.location, 12),
            { min: region.min, max: region.max },
            "the menu and the maths behind it agree",
        );
    });

    test('"Whole world" flips the outside-zone build default from one switch', async () => {
        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, WHOLE_WORLD);
        __uiHarness.respond(admin, { formValues: [false] });
        __uiHarness.respond(admin, { canceled: true }); // back on the zone list
        await drive(() => openZones(admin, undefined));

        assert.equal(regions.getGlobalBuild(), false);
        assert.equal(breakBlocked(player, { x: 9000, y: 65, z: 9000 }), true, "nowhere outside a zone is buildable now");
        regions.setGlobalBuild(true);
    });

    test("with no selection, one screen explains the wand - and hands over a wand", async () => {
        const newbie = __harness.addPlayer({ name: "ZoneNewbie", op: true, location: { x: 5000, y: 65, z: 5000 } });
        begin();
        __uiHarness.pick(newbie, NEW_ZONE);
        __uiHarness.pick(newbie, FROM_SELECTION);
        __uiHarness.respond(newbie, { canceled: true }); // the "No selection yet" screen
        await drive(() => openZones(newbie, undefined));

        const container = newbie.getComponent("minecraft:inventory").container;
        let found = false;
        for (let i = 0; i < container.size; i++) if (container.getItem(i)?.typeId === "sg:zone_wand") found = true;
        assert.equal(found, true, "an admin who has never held the Zone Wand is given one there and then");
    });

    // ---------------------------------------------------------------------------------------------
    // Editing one
    // ---------------------------------------------------------------------------------------------

    test('turning "Players can break and place blocks" back on in Rules lets them build again', async () => {
        const row = rowText("spawn");
        assert.match(row, /no building|\d+ things blocked/, "sanity: the list row says what the zone stops");
        begin();
        __uiHarness.pick(admin, row);
        __uiHarness.pick(admin, "Rules");
        // build, doors, containers, PvP, can-be-hurt, explosions, gens, enter message, leave message
        __uiHarness.respond(admin, { formValues: [true, true, true, true, true, false, false, "Welcome to spawn", ""] });
        __uiHarness.respond(admin, { canceled: true }); // back on the zone's own screen
        await drive(() => openZones(admin, undefined));

        assert.equal(breakBlocked(player, { x: 1005, y: 65, z: 1005 }), false, "the rule change takes effect at once");
        assert.equal(regions.getRegion("spawn").flags.enterMessage, "Welcome to spawn", "the typed message is stored");
    });

    test("a zone with gens turned off still stops gen eggs, even where building is allowed", () => {
        const spot = { x: 1006, y: 65, z: 1006 };
        assert.equal(regions.getRegion("spawn").flags.gens, false, "sanity: gens are still off in spawn");
        const before = player.messages.length;
        clickWith(player, spot, "sg:gen_cobblestone"); // a legacy egg item still counts as an egg
        __harness.runTicks(1);
        assert.ok(
            player.messages.slice(before).some((m) => /Gens cannot be placed in this zone/i.test(m)),
            "the toggle must actually do something, not just be stored",
        );
        // Today's egg is the gen block's own item (sg:genblock_cobblestone with the hidden type line). Vanilla
        // would place it as a bare gen block if the zone rule let it through, so the click must be cancelled.
        const egg = makeGenEgg("cobblestone", 1);
        assert.equal(egg.typeId, "sg:genblock_cobblestone", "sanity: the egg is a real block item");
        const eggBefore = player.messages.length;
        const ev = clickWith(player, spot, egg);
        __harness.runTicks(1);
        assert.equal(ev.cancel, true, "a block-item egg in a no-gens zone must not be placed by vanilla either");
        assert.ok(player.messages.slice(eggBefore).some((m) => /Gens cannot be placed in this zone/i.test(m)), player.messages.join(" | "));
        // The same gen block with no lore (taken from the creative menu) is an egg all the same.
        const bareBefore = player.messages.length;
        const bare = clickWith(player, spot, "sg:genblock_cobblestone");
        __harness.runTicks(1);
        assert.equal(bare.cancel, true, "a creative-menu gen block in a no-gens zone is refused too");
        assert.ok(player.messages.slice(bareBefore).some((m) => /Gens cannot be placed in this zone/i.test(m)), player.messages.join(" | "));

        // Public gen mode (admins stocking "public mines" inside spawn) was removed at the owner's
        // request, and its bypass with it: an admin placing a gen in a no-gens zone is refused too.
        const genAdmin = __harness.addPlayer({ name: "ZoneGenAdmin", op: true, location: { x: 1006, y: 65, z: 1006 } });
        const adminBefore = genAdmin.messages.length;
        clickWith(genAdmin, { x: 1007, y: 65, z: 1007 }, "sg:gen_cobblestone");
        __harness.runTicks(1);
        assert.ok(
            genAdmin.messages.slice(adminBefore).some((m) => /Gens cannot be placed in this zone/i.test(m)),
            "no public-gen bypass any more",
        );
    });

    test('a player added under "Who can build here" can build inside', async () => {
        const inside = { x: 2000, y: 65, z: 2000 };
        assert.equal(breakBlocked(player, inside), true, "sanity: the mine zone is locked down to start with");
        begin();
        __uiHarness.pick(admin, rowText("mine"));
        __uiHarness.pick(admin, "Who can build here");
        __uiHarness.pick(admin, "§aAllow Zoner");
        __uiHarness.respond(admin, { canceled: true }); // the refreshed allow-list
        await drive(() => openZones(admin, undefined));

        assert.ok(regions.getRegion("mine").ownerNames.includes("Zoner"), "the name is stored for the remove button");
        assert.equal(breakBlocked(player, inside), false, "and they can build there now");
    });

    test('"Show outline" schedules a private outline and does not throw', async () => {
        begin();
        admin.location = { x: 2000, y: 65, z: 2000 };
        __uiHarness.pick(admin, rowText("mine"));
        __uiHarness.pick(admin, "Show outline");
        __uiHarness.respond(admin, { canceled: true }); // back on the zone's own screen
        const before = admin.messages.length;
        await drive(() => openZones(admin, undefined));

        assert.ok(
            admin.messages.slice(before).some((m) => /Only you can see them/i.test(m)),
            "the admin is told it is theirs alone",
        );
        __harness.runTicks(20); // the drawing interval runs; particles are a no-op stub in the mock
        assert.deepEqual(__harness.getExceptions(), [], "drawing must never throw out of the interval");
    });

    // ---------------------------------------------------------------------------------------------
    // The list, bad names, and deleting
    // ---------------------------------------------------------------------------------------------

    test("plot spaces are hidden from the zone list and counted instead", async () => {
        regions.createRegion("plot_77", dim, { x: 3000, y: 60, z: 3000 }, { x: 3010, y: 70, z: 3010 });
        assert.equal(listZones().some((r) => r.name === "plot_77"), false, "listZones() leaves them out");

        begin();
        const discovered = __uiHarness.discover(admin);
        await openZones(admin, undefined);
        const declared = await discovered;
        const texts = (declared.buttons ?? []).map((b) => b?.text ?? "");
        assert.equal(texts.some((t) => t.startsWith("plot_77")), false, "and so does the menu");
        assert.match(String(declared.body), /1 plot space\(s\) are hidden/, "they are counted on one line instead");
    });

    test("an empty or duplicate zone name is refused with a clear message, and nothing is created", async () => {
        select(admin, { x: 4000, y: 64, z: 4000 }, { x: 4005, y: 66, z: 4005 });
        const before = listZones().length;

        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, FROM_SELECTION);
        __uiHarness.respond(admin, { formValues: ["spawn", ...LOCKED_DOWN] }); // already taken
        __uiHarness.respond(admin, { canceled: true }); // dropped back on the New Zone screen
        let from = admin.messages.length;
        await drive(() => openZones(admin, undefined));
        assert.ok(admin.messages.slice(from).some((m) => /already exists/i.test(m)), "the admin is told why");

        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, FROM_SELECTION);
        __uiHarness.respond(admin, { formValues: ["   ", ...LOCKED_DOWN] }); // nothing but spaces
        __uiHarness.respond(admin, { canceled: true });
        from = admin.messages.length;
        await drive(() => openZones(admin, undefined));
        assert.ok(admin.messages.slice(from).some((m) => /name/i.test(m)), "an empty name is refused too");

        assert.equal(listZones().length, before, "neither attempt created anything");
    });

    test("deleting a zone lifts its protection on the very next break (the index cache is dropped)", async () => {
        const inside = { x: 4100, y: 65, z: 4100 };
        select(admin, { x: 4095, y: 64, z: 4095 }, { x: 4105, y: 66, z: 4105 });
        begin();
        __uiHarness.pick(admin, NEW_ZONE);
        __uiHarness.pick(admin, FROM_SELECTION);
        __uiHarness.respond(admin, { formValues: ["arena", ...LOCKED_DOWN] });
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => openZones(admin, undefined));
        assert.equal(breakBlocked(player, inside), true, "sanity: a brand-new zone protects straight away");

        begin();
        __uiHarness.pick(admin, rowText("arena"));
        __uiHarness.pick(admin, "§cDelete this zone");
        __uiHarness.respond(admin, { selection: 1 }); // the confirm box
        __uiHarness.respond(admin, { canceled: true }); // back on the zone list
        await drive(() => openZones(admin, undefined));

        assert.equal(regions.getRegion("arena"), undefined, "the region record is gone");
        assert.equal(regions.regionAt(dim, inside), undefined, "the per-dimension index was invalidated, not left stale");
        assert.equal(breakBlocked(player, inside), false, "and protection is lifted at once, not on the next reload");
    });

    await run();
}
