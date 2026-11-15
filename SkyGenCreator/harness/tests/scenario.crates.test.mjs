// Scenario tests for crates/ and core/rewards_ui.js. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.crates.test.mjs
// NOT covered here: particles/sounds actually showing in game (the mock records nothing for them),
// the real engine's entity loading order after a chunk loads (the respawn grace is a guess at it),
// and floating_sync.js leaving crate labels alone (scenario.floating.test.mjs covers that side).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { CustomCommandSource, ItemStack, system, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const INDEX = fileURLToPath(new URL("../../BP/scripts/crates/index.js", import.meta.url));
if (!existsSync(INDEX)) {
    test("SKIP crates (no BP/scripts/crates/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney } = await import("../../BP/scripts/core/money.js");
    const { chanceOf, describeReward, giveReward, rollReward } = await import("../../BP/scripts/core/rewards.js");
    const { REWARD_EDITOR_BUTTONS: RB, editRewards } = await import("../../BP/scripts/core/rewards_ui.js");
    const { flow } = await import("../../BP/scripts/core/ui.js");
    await import("../../BP/scripts/crates/index.js");
    const store = await import("../../BP/scripts/crates/store.js");
    const { keyCrateOf, makeKey, KEY_TAG } = await import("../../BP/scripts/crates/keys.js");
    const { ADMIN_BUTTONS: AB, openCrateAdmin } = await import("../../BP/scripts/crates/admin.js");
    const { PREVIEW_BUTTONS: PB, openPreview } = await import("../../BP/scripts/crates/player.js");
    const { chancePercent, setCrateRandom } = await import("../../BP/scripts/crates/open.js");
    const { LABEL_ENTITY } = await import("../../BP/scripts/crates/labels.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    H.fireStartup();
    H.fireWorldLoad();
    getModule("crates").init();

    const dim = H.dimension();
    const settle = async () => {
        for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    };
    const noUnanswered = () => assert.equal(ui.takeUnansweredFailure(), null, "a form was shown that the test did not answer");
    const inv = (p) => p.getComponent("minecraft:inventory").container;
    const keysIn = (p, id) => {
        let n = 0;
        const c = inv(p);
        for (let i = 0; i < c.size; i++) if (keyCrateOf(c.getItem(i)) === id) n += c.getItem(i).amount;
        return n;
    };
    const labelsAt = (key) => dim.getEntities({ type: LABEL_ENTITY, tags: ["sgcrate", `sgcb:${key}`] });
    // mulberry32: a small seeded generator, so the distribution test is repeatable
    const seeded = (seed) => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // A crate with one money reward, standing on a chest - most tests only need this.
    function makeCrate(name, pos, rewards = [{ type: "money", amount: 100, weight: 1 }]) {
        const crate = store.createCrate(name);
        store.setRewards(crate.id, rewards);
        H.setBlock("minecraft:overworld", pos, "minecraft:chest");
        store.addCrateBlock(crate.id, dim, pos);
        return store.getCrate(crate.id);
    }
    function tap(player, pos, { sneaking = false } = {}) {
        player.isSneaking = sneaking;
        const held = inv(player).getItem(player.selectedSlotIndex);
        return H.fireBefore("playerInteractWithBlock", {
            player,
            block: dim.getBlock(pos),
            blockFace: "Up",
            faceLocation: pos,
            isFirstEvent: true,
            itemStack: held,
        });
    }

    const solo = makeCrate("Solo", { x: 10, y: 64, z: 10 });

    test("reward editor: add money / hand item / eggs / key, change chance and amount, move, delete - all through forms", async () => {
        const admin = H.addPlayer({ name: "CrateAdmin", op: true });
        inv(admin).setItem(0, new ItemStack("minecraft:diamond", 3));
        ui.pick(admin, AB.create);
        ui.respond(admin, { formValues: ["Vote", 0] });
        ui.pick(admin, AB.rewards);
        ui.pick(admin, RB.addMoney);
        ui.respond(admin, { formValues: ["500"] });
        ui.pick(admin, RB.addHand);
        ui.pick(admin, RB.addEggs);
        ui.respond(admin, { formValues: [0, 2] });
        ui.pick(admin, RB.addType("Crate key"));
        ui.respond(admin, { formValues: [0, "3", false] }); // crate 0 = Solo
        ui.respond(admin, { selection: 0 }); // the money reward
        ui.pick(admin, RB.chance);
        ui.respond(admin, { formValues: ["1"] });
        ui.pick(admin, RB.down); // money moves below the diamonds; the screen follows it
        ui.pick(admin, RB.amount);
        ui.respond(admin, { formValues: ["2k"] });
        ui.pick(admin, "§l« Back");
        ui.respond(admin, { selection: 2 }); // the egg reward
        ui.pick(admin, RB.remove);
        ui.respond(admin, { selection: 1 }); // confirm: Delete
        ui.respond(admin, { canceled: true });
        H.runCommand(admin, "crate");
        H.runTicks(1);
        await settle();
        noUnanswered();

        const vote = store.findCrate("vote");
        assert.ok(vote, "the crate was created from the form");
        const r = vote.rewards;
        assert.equal(r.length, 3, `expected diamonds, money, key - got ${JSON.stringify(r)}`);
        assert.equal(r[0].type, "item");
        assert.equal(r[0].item.typeId, "minecraft:diamond");
        assert.equal(r[0].item.amount, 3);
        assert.equal(r[0].weight, 10, "new rewards start at weight 10");
        assert.deepEqual({ type: r[1].type, amount: r[1].amount, weight: r[1].weight }, { type: "money", amount: 2000, weight: 1 });
        assert.deepEqual({ type: r[2].type, crate: r[2].crate, amount: r[2].amount }, { type: "key", crate: solo.id, amount: 3 });
        assert.equal(chanceOf(r, r[1]), "4.8%", "weight 1 of 21");
        // At the time of the change the list was money(1) + diamonds/eggs/keys(10 each): 1 of 31.
        assert.ok(admin.messages.some((m) => m.includes("Weight 1: now a 3.2% chance")), "the chance change reports the resulting %");
    });

    test("reward editor: every change calls save() with a fresh array; a non-admin cannot change anything", async () => {
        const admin = H.addPlayer({ name: "EditorAdmin", op: true });
        const saves = [];
        let source = [{ type: "money", amount: 5 }];
        ui.pick(admin, RB.addMoney);
        ui.respond(admin, { formValues: ["7"] });
        ui.respond(admin, { canceled: true });
        await editRewards(admin, { title: "T", rewards: () => source, save: (l) => saves.push((source = l)) });
        noUnanswered();
        assert.equal(saves.length, 1);
        assert.deepEqual(saves[0], [{ type: "money", amount: 5 }, { type: "money", amount: 7 }], "withChance off: no weights");

        const demoted = H.addPlayer({ name: "Demoted", op: false });
        ui.pick(demoted, RB.addMoney);
        await editRewards(demoted, { title: "T", rewards: () => source, save: (l) => saves.push(l) });
        noUnanswered();
        assert.equal(saves.length, 1, "a non-admin's tap must not reach save()");
        assert.ok(demoted.messages.some((m) => /not an admin/.test(m)));
    });

    test("weighted rolls follow the weights (seeded, 20000 rolls)", () => {
        const list = [
            { type: "money", amount: 1, weight: 70 },
            { type: "money", amount: 2, weight: 20 },
            { type: "money", amount: 3, weight: 10 },
            { type: "money", amount: 4, weight: 0 },
        ];
        const rng = seeded(1234);
        const counts = [0, 0, 0, 0];
        for (let i = 0; i < 20000; i++) counts[rollReward(list, rng).amount - 1]++;
        assert.equal(counts[3], 0, "weight 0 never rolls");
        for (const [i, want] of [[0, 0.7], [1, 0.2], [2, 0.1]]) {
            const got = counts[i] / 20000;
            assert.ok(Math.abs(got - want) < 0.015, `reward ${i}: ${got} vs ${want}`);
        }
        const crate = { rewards: list };
        assert.equal(Math.round(chancePercent(crate, list[2])), 10);
    });

    test("key detection: only the hidden last line makes a key", () => {
        const key = makeKey(solo, 5);
        assert.equal(keyCrateOf(key), solo.id);
        assert.equal(key.nameTag, "§6Solo Key");
        const lore = key.getLore();
        assert.ok(lore.length <= 20 && lore.every((l) => l.length <= 50));
        assert.equal(lore[lore.length - 1], `${KEY_TAG}${solo.id}`);

        const plain = new ItemStack("minecraft:tripwire_hook", 1);
        assert.equal(keyCrateOf(plain), undefined, "a plain tripwire hook");
        const renamed = new ItemStack("minecraft:tripwire_hook", 1);
        renamed.nameTag = "§6Solo Key";
        assert.equal(keyCrateOf(renamed), undefined, "an anvil-renamed hook");
        const buried = new ItemStack("minecraft:tripwire_hook", 1);
        buried.setLore([`${KEY_TAG}${solo.id}`, "§7something after it"]);
        assert.equal(keyCrateOf(buried), undefined, "the id line must be the LAST line");

        // Tapping the crate with the renamed hook shows the crate's form, takes nothing.
        const p = H.addPlayer({ name: "Faker" });
        inv(p).setItem(0, renamed);
        ui.respond(p, { canceled: true });
        const ev = tap(p, { x: 10, y: 64, z: 10 });
        assert.equal(ev.cancel, true, "the chest must not open");
        H.runTicks(60);
        assert.equal(inv(p).getItem(0)?.amount, 1);
        assert.equal(getMoney(p), 0);

        // A real key used on any other block is not placed (it would lose its hidden line).
        H.setBlock("minecraft:overworld", { x: 30, y: 64, z: 30 }, "minecraft:stone");
        inv(p).setItem(0, makeKey(solo, 1));
        assert.equal(tap(p, { x: 30, y: 64, z: 30 }).cancel, true);
        inv(p).setItem(0, new ItemStack("minecraft:tripwire_hook", 1));
        assert.equal(tap(p, { x: 30, y: 64, z: 30 }).cancel, false, "a plain hook still places");
        H.runTicks(1);
        noUnanswered();
    });

    test("opening takes exactly one key and gives exactly one reward, after the roll, on the action bar", () => {
        const p = H.addPlayer({ name: "Opener" });
        inv(p).setItem(0, makeKey(solo, 3));
        assert.equal(tap(p, { x: 10, y: 64, z: 10 }).cancel, true);
        H.runTicks(1);
        assert.equal(keysIn(p, solo.id), 2, "one key taken at once");
        assert.equal(getMoney(p), 0, "the reward waits for the roll");
        assert.ok(p.hud.actionBar, "the roll plays on the action bar");
        const ex = H.runTicks(60);
        assert.deepEqual(ex.map(String), []);
        assert.equal(getMoney(p), 100, "exactly one reward");
        assert.equal(keysIn(p, solo.id), 2);
        assert.equal(p.hud.title, undefined, "the title channel belongs to the scoreboard");
        assert.ok(p.messages.some((m) => m.includes("You won")));
        assert.equal(store.getCrate(solo.id).opened, 1);
    });

    test("a hotbar swap between the click and the next tick is refused - nothing taken, nothing given", () => {
        const p = H.addPlayer({ name: "Swapper" });
        inv(p).setItem(0, makeKey(solo, 5));
        inv(p).setItem(1, new ItemStack("minecraft:dirt", 1));
        tap(p, { x: 10, y: 64, z: 10 });
        p.selectedSlotIndex = 1; // swapped in the same tick
        H.runTicks(60);
        assert.equal(keysIn(p, solo.id), 5);
        assert.equal(getMoney(p), 0);

        // Same slot, different stack: keys moved away and something else put in the hand.
        p.selectedSlotIndex = 0;
        tap(p, { x: 10, y: 64, z: 10 });
        const keys = inv(p).getItem(0);
        inv(p).setItem(5, keys);
        inv(p).setItem(0, new ItemStack("minecraft:dirt", 1));
        H.runTicks(60);
        assert.equal(keysIn(p, solo.id), 5);
        assert.equal(getMoney(p), 0);
        assert.ok(p.messages.some((m) => /hand changed/.test(m)));
    });

    test("sneak + use opens up to 10 at once with one summary", () => {
        const p = H.addPlayer({ name: "Bulk" });
        inv(p).setItem(0, makeKey(solo, 15));
        tap(p, { x: 10, y: 64, z: 10 }, { sneaking: true });
        H.runTicks(1);
        assert.equal(keysIn(p, solo.id), 5);
        assert.equal(getMoney(p), 1000);
        assert.ok(p.messages.some((m) => /opened 10/.test(m) && m.includes("10×")), "one grouped summary");
        tap(p, { x: 10, y: 64, z: 10 }, { sneaking: true });
        H.runTicks(1);
        assert.equal(inv(p).getItem(0), undefined, "the last 5 were used");
        assert.equal(getMoney(p), 1500);
    });

    test("virtual keys: /givekey ... true, open one and several from the crate's form, /keys lists them", async () => {
        const admin = H.addPlayer({ name: "KeyAdmin", op: true });
        const p = H.addPlayer({ name: "Virtual" });
        H.runCommand(admin, "givekey solo 3 Virtual true");
        H.runTicks(1);
        assert.equal(store.virtualKeys(p, solo.id), 3);
        assert.equal(keysIn(p, solo.id), 0, "virtual keys are not items");

        ui.pick(p, PB.openOne(3));
        tap(p, { x: 10, y: 64, z: 10 });
        H.runTicks(1);
        await settle();
        H.runTicks(60);
        assert.equal(store.virtualKeys(p, solo.id), 2);
        assert.equal(getMoney(p), 100);

        ui.pick(p, PB.openMany(2));
        tap(p, { x: 10, y: 64, z: 10 });
        H.runTicks(1);
        await settle();
        assert.equal(store.virtualKeys(p, solo.id), 0);
        assert.equal(getMoney(p), 300);

        // Away from the crate (the player menu) virtual keys are not spendable unless the crate allows it.
        store.addVirtualKeys(p, solo.id, 1);
        const seen = ui.discover(p);
        flow(p, (pl) => openPreview(pl, solo.id, {}));
        const form = await seen;
        assert.ok(!form.buttons.some((b) => String(b.text).includes("Open with a virtual key")), "no open button away from the crate");
        H.runCommand(p, "keys");
        H.runTicks(1);
        assert.ok(p.messages.some((m) => m.includes("Solo") && m.includes("1")));
        noUnanswered();
    });

    test("a player cannot break a crate block; an admin must sneak; explosions skip it", () => {
        const pos = { x: 10, y: 64, z: 10 };
        const p = H.addPlayer({ name: "Breaker" });
        const ev = H.fireBefore("playerBreakBlock", { player: p, block: dim.getBlock(pos), dimension: dim });
        assert.equal(ev.cancel, true);
        const admin = H.addPlayer({ name: "BreakAdmin", op: true });
        assert.equal(H.fireBefore("playerBreakBlock", { player: admin, block: dim.getBlock(pos), dimension: dim }).cancel, true);
        admin.isSneaking = true;
        assert.equal(H.fireBefore("playerBreakBlock", { player: admin, block: dim.getBlock(pos), dimension: dim }).cancel, false);
        admin.isSneaking = false;

        H.setBlock("minecraft:overworld", { x: 11, y: 64, z: 10 }, "minecraft:stone");
        let kept;
        H.fireBefore("explosion", {
            dimension: dim,
            getImpactedBlocks: () => [dim.getBlock(pos), dim.getBlock({ x: 11, y: 64, z: 10 })],
            setImpactedBlocks: (b) => (kept = b),
        });
        assert.deepEqual(kept.map((b) => b.x), [11]);
        H.runTicks(1);
        assert.ok(p.messages.some((m) => /cannot be broken/.test(m)));
    });

    test("labels: one per crate block, respawned once after a kill, never duplicated, not in unloaded chunks", async () => {
        const admin = H.addPlayer({ name: "LabelAdmin", op: true });
        const crate = store.createCrate("Label");
        const pos = { x: 40, y: 64, z: 40 };
        H.setBlock("minecraft:overworld", pos, "minecraft:chest");
        H.setAimedBlock(admin, dim.getBlock(pos));
        ui.pick(admin, AB.makeBlock);
        ui.respond(admin, { canceled: true });
        flow(admin, (pl) => openCrateAdmin(pl, crate.id));
        await settle();
        noUnanswered();
        const key = `0,${pos.x},${pos.y},${pos.z}`;
        assert.equal(store.crateIdAt(dim, pos), crate.id);
        assert.equal(labelsAt(key).length, 1, "spawned at once for the admin");
        assert.ok(labelsAt(key)[0].hasTag(`sgcrate:${crate.id}`));
        assert.ok(labelsAt(key)[0].nameTag.includes("Label"));

        labelsAt(key)[0].remove();
        H.runTicks(20);
        assert.equal(labelsAt(key).length, 0, "waits out the grace first");
        H.runTicks(80);
        assert.equal(labelsAt(key).length, 1, "respawned");
        H.runTicks(300);
        assert.equal(labelsAt(key).length, 1, "and only once");

        // A stray duplicate (a chunk's entities arriving late) is removed.
        const extra = H.spawnEntity(LABEL_ENTITY, "minecraft:overworld", { x: 40.5, y: 66, z: 40.5 });
        for (const t of ["sgcrate", `sgcrate:${crate.id}`, `sgcb:${key}`]) extra.addTag(t);
        H.runTicks(40);
        assert.equal(labelsAt(key).length, 1);

        // Unloaded chunk: nothing is spawned until it loads again.
        labelsAt(key)[0].remove();
        H.markUnloaded("minecraft:overworld", 2, 2);
        H.runTicks(200);
        assert.equal(labelsAt(key).length, 0);
        H.markLoaded("minecraft:overworld", 2, 2);
        H.runTicks(100);
        assert.equal(labelsAt(key).length, 1);

        // A rename reaches the label; "stop using" takes it down.
        store.updateCrate(crate.id, { name: "Renamed" });
        H.runTicks(40);
        assert.ok(labelsAt(key)[0].nameTag.includes("Renamed"));
        ui.pick(admin, AB.stopBlock);
        ui.respond(admin, { canceled: true });
        flow(admin, (pl) => openCrateAdmin(pl, crate.id));
        await settle();
        noUnanswered();
        assert.equal(store.crateIdAt(dim, pos), undefined);
        assert.equal(labelsAt(key).length, 0);

        // An orphan of ours (block tag of a block that is no longer a crate) goes; an entity with no
        // block tag was not made here and is left alone.
        const orphan = H.spawnEntity(LABEL_ENTITY, "minecraft:overworld", { x: 40.5, y: 65.3, z: 40.5 });
        for (const t of ["sgcrate", `sgcrate:${crate.id}`, `sgcb:${key}`]) orphan.addTag(t);
        const foreign = H.spawnEntity(LABEL_ENTITY, "minecraft:overworld", { x: 41, y: 65, z: 41 });
        for (const t of ["sgcrate", "sgcrate:x"]) foreign.addTag(t);
        H.runTicks(40);
        assert.equal(orphan.isValid, false);
        assert.equal(foreign.isValid, true);
    });

    test("admin forms: settings (name, colour, key item, threshold, sound), give keys to a player, delete", async () => {
        const admin = H.addPlayer({ name: "SetAdmin", op: true });
        const target = H.addPlayer({ name: "Target" });
        const pos = { x: 70, y: 64, z: 70 };
        const crate = makeCrate("Setty", pos);
        const names = world.getAllPlayers().map((p) => p.name);
        ui.pick(admin, AB.settings);
        ui.respond(admin, { formValues: ["Shiny", 4, "blaze_rod", "", "2.5", "random.orb", true] });
        ui.pick(admin, AB.giveKeys);
        ui.respond(admin, { formValues: [names.indexOf("Target"), "4", false] });
        ui.respond(admin, { canceled: true });
        flow(admin, (pl) => openCrateAdmin(pl, crate.id));
        await settle();
        noUnanswered();
        const c = store.getCrate(crate.id);
        assert.deepEqual(
            [c.name, c.colour, c.key.item, c.broadcastBelow, c.openSound, c.remoteOpen],
            ["Shiny", "§b", "minecraft:blaze_rod", 2.5, "random.orb", true],
        );
        const held = inv(target).getItem(0);
        assert.equal(held?.typeId, "minecraft:blaze_rod");
        assert.equal(held?.nameTag, "§6Shiny Key");
        assert.equal(keysIn(target, crate.id), 4);
        assert.ok(target.messages.some((m) => m.includes("4x Shiny Key")));

        ui.pick(admin, AB.remove);
        ui.respond(admin, { selection: 1 });
        ui.respond(admin, { canceled: true }); // lands back on the crates list
        flow(admin, (pl) => openCrateAdmin(pl, crate.id));
        await settle();
        noUnanswered();
        assert.equal(store.getCrate(crate.id), undefined);
        assert.equal(store.crateIdAt(dim, pos), undefined, "its block is a normal block again");
    });

    test("an admin who breaks a crate block (sneaking) turns it back into a normal block", () => {
        const pos = { x: 50, y: 64, z: 50 };
        const crate = makeCrate("Breakable", pos);
        const admin = H.addPlayer({ name: "Remover", op: true });
        H.fireAfter("playerBreakBlock", { player: admin, block: dim.getBlock(pos), dimension: dim });
        assert.equal(store.crateIdAt(dim, pos), undefined);
        assert.deepEqual(store.getCrate(crate.id).blocks, []);
    });

    test("/givekey from a command block gives physical keys; an NPC button cannot", () => {
        const p = H.addPlayer({ name: "Steve" });
        const r = H.runCommand(undefined, "givekey Solo 2 Steve", { sourceType: CustomCommandSource.Block });
        assert.notEqual(r.status, 1, "accepted");
        H.runTicks(1);
        assert.equal(keysIn(p, solo.id), 2);
        H.runCommand(undefined, "givekey solo 50 Steve", { sourceType: CustomCommandSource.NPCDialogue });
        H.runTicks(1);
        assert.equal(keysIn(p, solo.id), 2, "an NPC origin is refused by core/cmd.js");
        const noCrate = H.getWarnings().length;
        H.runCommand(undefined, "givekey nope 1 Steve", { sourceType: CustomCommandSource.Block });
        H.runTicks(1);
        assert.ok(H.getWarnings().slice(noCrate).some((w) => /No crate called/.test(w)));
    });

    test("key rewards through giveReward(), as quests / redeem codes / daily rewards would use them", () => {
        const p = H.addPlayer({ name: "Quester" });
        assert.equal(giveReward(p, { type: "key", crate: solo.id, amount: 2 }), true);
        assert.equal(keysIn(p, solo.id), 2);
        assert.equal(giveReward(p, { type: "key", crate: solo.id, amount: 4, virtual: true }), true);
        assert.equal(store.virtualKeys(p, solo.id), 4);
        assert.equal(giveReward(p, { type: "key", crate: "gone", amount: 1 }), false, "a deleted crate gives nothing");
        assert.equal(describeReward({ type: "key", crate: solo.id, amount: 2 }), "§62x Solo Key");
        assert.ok(describeReward({ type: "key", crate: solo.id, amount: 1, virtual: true }).includes("virtual"));
    });

    test("a player who leaves during the roll gets the reward on their next join; rare wins are announced", () => {
        const p = H.addPlayer({ name: "Leaver" });
        inv(p).setItem(0, makeKey(solo, 1));
        tap(p, { x: 10, y: 64, z: 10 });
        H.runTicks(2);
        H.removePlayer(p);
        H.runTicks(60);
        assert.equal(getMoney(p), 0);
        H.rejoinPlayer(p);
        H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        assert.equal(getMoney(p), 100, "delivered on join");
        H.runTicks(60);
        assert.equal(getMoney(p), 100, "and only once");

        const rare = makeCrate("Rare", { x: 60, y: 64, z: 60 }, [
            { type: "money", amount: 1, weight: 99 },
            { type: "money", amount: 777, weight: 1 },
        ]);
        store.updateCrate(rare.id, { broadcastBelow: 5 });
        setCrateRandom(() => 0.999); // lands on the 1% reward
        const w = H.addPlayer({ name: "Lucky" });
        inv(w).setItem(0, makeKey(rare, 1));
        H.clearWorldMessages();
        tap(w, { x: 60, y: 64, z: 60 });
        H.runTicks(60);
        setCrateRandom();
        assert.equal(getMoney(w), 777);
        assert.ok(H.worldMessages().some((m) => m.includes("Lucky") && m.includes("1.0%")));
    });

    await run();
}
