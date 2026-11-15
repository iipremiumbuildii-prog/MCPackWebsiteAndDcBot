// Scenario tests for the crate spin on the label, buying keys, "coming soon", hit-to-preview and
// container crate blocks. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.crates_spin.test.mjs
// NOT covered: how a multi-line name tag is laid out in game (the spin lines sit under the crate's
// own lines in one name tag), sounds and particles actually playing (the mock records nothing for
// them), and pistons moving a crate block (2.1.0 has no before-event for pistons).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const INDEX = fileURLToPath(new URL("../../BP/scripts/crates/index.js", import.meta.url));
if (!existsSync(INDEX)) {
    test("SKIP crates (no BP/scripts/crates/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { describeReward } = await import("../../BP/scripts/core/rewards.js");
    const { flow } = await import("../../BP/scripts/core/ui.js");
    await import("../../BP/scripts/crates/index.js");
    const store = await import("../../BP/scripts/crates/store.js");
    const { makeKey } = await import("../../BP/scripts/crates/keys.js");
    const { PREVIEW_BUTTONS: PB, openPreview } = await import("../../BP/scripts/crates/player.js");
    const { openVirtual, setCrateRandom } = await import("../../BP/scripts/crates/open.js");
    const { LABEL_ENTITY, labelText, placeLabel, spinLinesAt } = await import("../../BP/scripts/crates/labels.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    H.fireStartup();
    H.fireWorldLoad();
    getModule("crates").init();

    const dim = H.dimension();
    const settle = async () => {
        for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
    };
    const noUnanswered = () => assert.equal(ui.takeUnansweredFailure(), null, "a form was shown that the test did not answer");
    const inv = (p) => p.getComponent("minecraft:inventory").container;
    const keyOf = (pos) => `0,${pos.x},${pos.y},${pos.z}`;
    const labelAt = (pos) => {
        const list = dim.getEntities({ type: LABEL_ENTITY, tags: ["sgcrate", `sgcb:${keyOf(pos)}`] });
        assert.equal(list.length, 1, "exactly one label over the block");
        return list[0];
    };
    const THREE = [
        { type: "money", amount: 111, weight: 1 },
        { type: "money", amount: 222, weight: 1 },
        { type: "money", amount: 333, weight: 1 },
    ];

    function makeCrate(name, pos, rewards = THREE, block = "minecraft:chest") {
        const crate = store.createCrate(name);
        store.setRewards(crate.id, rewards);
        H.setBlock("minecraft:overworld", pos, block);
        store.addCrateBlock(crate.id, dim, pos);
        placeLabel(dim, pos);
        return store.getCrate(crate.id);
    }
    function tap(player, pos, { sneaking = false, first = true } = {}) {
        player.isSneaking = sneaking;
        return H.fireBefore("playerInteractWithBlock", {
            player,
            block: dim.getBlock(pos),
            blockFace: "Up",
            faceLocation: pos,
            isFirstEvent: first,
            itemStack: inv(player).getItem(player.selectedSlotIndex),
        });
    }
    function hit(player, pos) {
        H.fireAfter("entityHitBlock", { damagingEntity: player, hitBlock: dim.getBlock(pos), blockFace: "Up" });
    }
    // Every name tag the label shows, one entry per tick.
    function watch(label, ticks) {
        const seen = [];
        for (let i = 0; i < ticks; i++) {
            H.runTicks(1);
            seen.push(label.nameTag);
        }
        return seen;
    }
    const extraLines = (tag, base) => tag.split("\n").slice(base.split("\n").length);

    test("the spin plays on the crate's label: it cycles, slows, lands on the real reward, then the label is the crate's again", () => {
        const pos = { x: 10, y: 64, z: 10 };
        const crate = makeCrate("Spinny", pos);
        const label = labelAt(pos);
        const base = label.nameTag;
        assert.equal(base, labelText(crate));
        const p = H.addPlayer({ name: "Spinner" });
        inv(p).setItem(0, makeKey(crate, 1));
        setCrateRandom(() => 0.5); // weight 1 of 3 each: 0.5 lands on the middle one ($222)
        tap(p, pos);
        const seen = watch(label, 120);
        setCrateRandom();
        const won = THREE[1];
        assert.equal(getMoney(p), 222, "the reward handed over is the one rolled");

        const lines = seen.map((t) => extraLines(t, base));
        assert.ok(seen.every((t) => t.startsWith(base)), "the crate's own label stays on top the whole time");
        assert.ok(lines.every((l) => l.length <= 1), "one spin = one line");
        const rolling = lines.filter((l) => l.length && l[0].includes("Spinner §8»")).map((l) => l[0]);
        const names = new Set(rolling.map((l) => THREE.find((r) => l.includes(describeReward(r)))?.amount));
        assert.ok(names.size >= 2, `the label cycles through the rewards (saw ${[...names]})`);
        assert.ok(!names.has(undefined), "every frame shows one of the crate's rewards");
        // Slowing down: count the ticks between line changes while rolling.
        const changes = [];
        for (let i = 1; i < lines.length; i++) if (lines[i][0] !== lines[i - 1][0] && lines[i][0]?.includes("»")) changes.push(i);
        const gaps = changes.slice(1).map((c, i) => c - changes[i]);
        assert.ok(gaps.length >= 4 && gaps[gaps.length - 1] > gaps[0], `frames slow down (gaps ${gaps})`);
        const landed = lines.filter((l) => l.length && l[0].includes("won")).map((l) => l[0]);
        assert.ok(landed.length >= 20, "the prize is held on the label for a while");
        assert.ok(landed.every((l) => l.includes("Spinner") && l.includes(describeReward(won))), "it lands on the actual reward");
        assert.equal(label.nameTag, base, "the label is restored");
        assert.deepEqual(spinLinesAt(dim, pos), []);
        assert.ok(p.hud.actionBar.includes(describeReward(won)), "the action bar roll still plays for the opener");
        assert.equal(p.hud.title, undefined, "the title channel belongs to the scoreboard");
    });

    test("two players spinning the same crate at once each get their own line; nothing mixes", () => {
        const pos = { x: 14, y: 64, z: 10 };
        const crate = makeCrate("Duo", pos);
        const label = labelAt(pos);
        const base = label.nameTag;
        const a = H.addPlayer({ name: "Alpha" });
        const b = H.addPlayer({ name: "Bravo" });
        inv(a).setItem(0, makeKey(crate, 1));
        inv(b).setItem(0, makeKey(crate, 1));
        const rolls = [0.1, 0.9]; // Alpha rolls first ($111), Bravo second ($333)
        let i = 0;
        setCrateRandom(() => rolls[i++ % 2]);
        tap(a, pos);
        tap(b, pos);
        const seen = watch(label, 120);
        setCrateRandom();
        assert.equal(getMoney(a), 111);
        assert.equal(getMoney(b), 333);
        let both = 0;
        for (const tag of seen) {
            const lines = extraLines(tag, base);
            for (const l of lines) assert.ok(l.includes("Alpha") !== l.includes("Bravo"), `each line belongs to one player: ${l}`);
            assert.ok(lines.filter((l) => l.includes("Alpha")).length <= 1 && lines.filter((l) => l.includes("Bravo")).length <= 1);
            if (lines.length === 2) {
                both++;
                assert.ok(lines[0].includes("Alpha") && lines[1].includes("Bravo"), "each spin keeps its own line");
            }
        }
        assert.ok(both >= 40, "both spins were on the label at the same time");
        const wonLines = seen.flatMap((t) => extraLines(t, base)).filter((l) => l.includes("won"));
        assert.ok(wonLines.some((l) => l.includes("Alpha") && l.includes(describeReward(THREE[0]))));
        assert.ok(wonLines.some((l) => l.includes("Bravo") && l.includes(describeReward(THREE[2]))));
        assert.ok(!wonLines.some((l) => (l.includes("Alpha") && l.includes(describeReward(THREE[2]))) || (l.includes("Bravo") && l.includes(describeReward(THREE[0])))));
        assert.equal(label.nameTag, base, "the label is restored after both");
    });

    test("a spin opened from a menu (no block) plays on the action bar only; sneak-open-10 flashes a summary", async () => {
        const pos = { x: 18, y: 64, z: 10 };
        const crate = makeCrate("Remote", pos);
        store.updateCrate(crate.id, { remoteOpen: true });
        const label = labelAt(pos);
        const base = label.nameTag;
        const p = H.addPlayer({ name: "Couch" });
        store.addVirtualKeys(p, crate.id, 1);
        ui.pick(p, PB.openOne(1));
        flow(p, (pl) => openPreview(pl, crate.id, {}));
        await settle();
        noUnanswered();
        const seen = watch(label, 60);
        assert.ok(seen.every((t) => t === base), "no crate label shows a menu spin");
        assert.ok(getMoney(p) > 0 && p.hud.actionBar, "the reward came, the action bar rolled");

        inv(p).setItem(0, makeKey(crate, 10));
        tap(p, pos, { sneaking: true });
        H.runTicks(1);
        assert.ok(extraLines(label.nameTag, base).some((l) => l.includes("Couch") && l.includes("opened 10")));
        H.runTicks(60);
        assert.equal(label.nameTag, base);
    });

    test("buying keys: exact money taken first, keys arrive virtual, too poor is refused, the label shows the price", async () => {
        const pos = { x: 22, y: 64, z: 10 };
        const crate = makeCrate("Shop", pos);
        store.updateCrate(crate.id, { keyPrice: 500 });
        H.runTicks(20); // a label sweep
        assert.ok(labelAt(pos).nameTag.includes("$500"), "the price is on the label while keys are for sale");

        const p = H.addPlayer({ name: "Buyer" });
        setMoney(p, 10000);
        ui.pick(p, PB.buy(1, 500));
        ui.respond(p, { selection: 1 }); // confirm: Buy
        ui.pick(p, PB.buy(10, 500)); // the form comes back after a purchase
        ui.respond(p, { selection: 1 });
        ui.respond(p, { canceled: true });
        tap(p, pos);
        H.runTicks(1);
        await settle();
        noUnanswered();
        assert.equal(getMoney(p), 10000 - 500 - 5000);
        assert.equal(store.virtualKeys(p, crate.id), 11);
        assert.ok(p.messages.some((m) => m.includes("Bought") && m.includes("10x Shop Key")));

        const poor = H.addPlayer({ name: "Poor" });
        setMoney(poor, 300);
        ui.pick(poor, PB.buy(1, 500)); // refused before any confirm screen
        ui.respond(poor, { canceled: true });
        tap(poor, pos);
        H.runTicks(1);
        await settle();
        noUnanswered();
        assert.equal(getMoney(poor), 300);
        assert.equal(store.virtualKeys(poor, crate.id), 0);
        assert.ok(poor.messages.some((m) => m.includes("costs $500")));
    });

    test("buying keys: a stale form is refused at the confirm (price changed, money gone, no longer for sale)", async () => {
        const pos = { x: 26, y: 64, z: 10 };
        const crate = makeCrate("Stale", pos);
        store.updateCrate(crate.id, { keyPrice: 500 });
        const buyWhile = async (player, change) => {
            ui.pick(player, PB.buy(1, 500));
            // The confirm screen is answered only after the world changed under it.
            ui.respond(player, {
                get selection() {
                    change();
                    return 1;
                },
            });
            ui.respond(player, { canceled: true });
            tap(player, pos);
            H.runTicks(1);
            await settle();
            noUnanswered();
        };
        const p = H.addPlayer({ name: "Slowpoke" });
        setMoney(p, 10000);
        await buyWhile(p, () => store.updateCrate(crate.id, { keyPrice: 900 }));
        assert.equal(getMoney(p), 10000);
        assert.equal(store.virtualKeys(p, crate.id), 0);
        assert.ok(p.messages.some((m) => m.includes("price changed")));

        store.updateCrate(crate.id, { keyPrice: 500 });
        await buyWhile(p, () => setMoney(p, 100));
        assert.equal(getMoney(p), 100, "takeMoney refused: nothing taken");
        assert.equal(store.virtualKeys(p, crate.id), 0);

        setMoney(p, 10000);
        await buyWhile(p, () => store.updateCrate(crate.id, { comingSoon: true }));
        assert.equal(getMoney(p), 10000);
        assert.equal(store.virtualKeys(p, crate.id), 0);

        // Not for sale (price 0, or opened with codes only): no buy buttons at all.
        store.updateCrate(crate.id, { comingSoon: false, keyPrice: 0 });
        let seen = ui.discover(p);
        flow(p, (pl) => openPreview(pl, crate.id, {}));
        assert.ok(!(await seen).buttons.some((b) => String(b.text).includes("Buy")));
        store.updateCrate(crate.id, { keyPrice: 500, openWith: "code" });
        seen = ui.discover(p);
        flow(p, (pl) => openPreview(pl, crate.id, {}));
        assert.ok(!(await seen).buttons.some((b) => String(b.text).includes("Buy")));
        await settle();
    });

    test("coming soon: the label says so, keys and virtual keys are refused politely, the form still shows the rewards", async () => {
        const pos = { x: 30, y: 64, z: 10 };
        const crate = makeCrate("Pet Crate", pos);
        store.updateCrate(crate.id, { comingSoon: true, keyPrice: 500, openWith: "either" });
        H.runTicks(20);
        assert.equal(labelAt(pos).nameTag, "§6§lPet Crate§r §7(Coming Soon)");

        const p = H.addPlayer({ name: "Eager" });
        inv(p).setItem(0, makeKey(crate, 2));
        store.addVirtualKeys(p, crate.id, 3);
        assert.equal(tap(p, pos).cancel, true);
        H.runTicks(60);
        assert.equal(inv(p).getItem(0)?.amount, 2, "the key was not taken");
        assert.equal(getMoney(p), 0);
        assert.ok(p.messages.some((m) => m.includes("coming soon")));
        assert.equal(openVirtual(p, crate.id, 1, { dimension: dim, location: pos }), false);
        assert.equal(store.virtualKeys(p, crate.id), 3);

        inv(p).setItem(0, undefined);
        const seen = ui.discover(p);
        tap(p, pos);
        H.runTicks(1);
        const form = await seen;
        assert.ok(String(form.body).includes("Coming soon") && String(form.body).includes(describeReward(THREE[0])), "the rewards preview is still there");
        const texts = form.buttons.map((b) => String(b.text));
        assert.ok(!texts.some((t) => t.includes("virtual key") || t.includes("Buy") || t.includes("code")), `no way to open it: ${texts}`);
        await settle();
        noUnanswered();
    });

    test("hitting a crate block shows its rewards and chances; using it still opens it; tools keep their own click", async () => {
        const pos = { x: 34, y: 64, z: 10 };
        const crate = makeCrate("Hitme", pos);
        const p = H.addPlayer({ name: "Hitter" });
        let seen = ui.discover(p);
        hit(p, pos);
        const form = await seen;
        assert.equal(form.title, store.displayName(crate));
        assert.ok(String(form.body).includes("Rewards") && String(form.body).includes("33%"));
        await settle();
        hit(p, pos); // a held click reports more hits: no second form right away
        await settle();
        noUnanswered();
        H.runTicks(25);
        seen = ui.discover(p);
        hit(p, pos);
        assert.equal((await seen).title, store.displayName(crate), "after the cooldown a hit previews again");
        await settle();

        H.runTicks(25);
        inv(p).setItem(0, new ItemStack("sg:wand", 1));
        hit(p, pos); // no form queued: showing one would fail the test
        H.setBlock("minecraft:overworld", { x: 35, y: 64, z: 10 }, "minecraft:stone");
        inv(p).setItem(0, undefined);
        hit(p, { x: 35, y: 64, z: 10 });
        await settle();
        noUnanswered();

        // A code-only crate previews on a hit too (use asks for the code).
        store.updateCrate(crate.id, { openWith: "code" });
        seen = ui.discover(p);
        hit(p, pos);
        assert.equal((await seen).title, store.displayName(crate));
        await settle();
    });

    test("a shulker-box crate never opens its inventory for anyone and cannot be broken or blown up", async () => {
        const pos = { x: 38, y: 64, z: 10 };
        const crate = makeCrate("Shulk", pos, THREE, "minecraft:purple_shulker_box");
        assert.ok(dim.getBlock(pos).getComponent("minecraft:inventory"), "it really is a container");
        const p = H.addPlayer({ name: "Curious" });
        const admin = H.addPlayer({ name: "ShulkAdmin", op: true });
        const cases = [
            [p, undefined, false, true],
            [p, new ItemStack("minecraft:dirt", 4), true, true],
            [p, new ItemStack("sg:sell_wand", 1), false, true],
            [p, undefined, false, false], // a held button repeating
            [admin, undefined, false, true],
            [admin, undefined, true, true],
        ];
        for (const [who, item, sneaking, first] of cases) {
            inv(who).setItem(0, item);
            const seen = first ? ui.discover(who) : undefined;
            assert.equal(tap(who, pos, { sneaking, first }).cancel, true, `${who.name} ${item?.typeId ?? "empty hand"} sneak=${sneaking} first=${first}`);
            H.runTicks(1);
            // What shows is the crate's own form, never the box's inventory.
            if (seen) assert.equal((await seen).title, store.displayName(crate));
            await settle();
            noUnanswered();
        }
        inv(p).setItem(0, makeKey(crate, 1));
        assert.equal(tap(p, pos).cancel, true, "with its key: the crate opens, not the box");
        H.runTicks(60);
        assert.ok(getMoney(p) > 0);

        assert.equal(H.fireBefore("playerBreakBlock", { player: p, block: dim.getBlock(pos), dimension: dim }).cancel, true);
        admin.isSneaking = false;
        assert.equal(H.fireBefore("playerBreakBlock", { player: admin, block: dim.getBlock(pos), dimension: dim }).cancel, true);
        let kept;
        H.fireBefore("explosion", { dimension: dim, getImpactedBlocks: () => [dim.getBlock(pos)], setImpactedBlocks: (b) => (kept = b) });
        assert.deepEqual(kept, []);
        H.runTicks(1);
        assert.equal(store.crateIdAt(dim, pos), crate.id, "still the crate");
    });

    await run();
}
