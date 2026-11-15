// Scenario tests for crates opened with codes (crates/codes.js, redeem.js, admin_codes.js). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.crates_codes.test.mjs
// NOT covered: the content log itself (console.warn is captured by the mock, not written to a file),
// and a server crash between the code's use being written and the win being delivered (both are
// flushed to dynamic properties before the spin; what the real engine keeps after a crash is its own).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const INDEX = fileURLToPath(new URL("../../BP/scripts/crates/index.js", import.meta.url));
if (!existsSync(INDEX)) {
    test("SKIP crates (no BP/scripts/crates/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney } = await import("../../BP/scripts/core/money.js");
    const { flow } = await import("../../BP/scripts/core/ui.js");
    await import("../../BP/scripts/crates/index.js");
    const store = await import("../../BP/scripts/crates/store.js");
    const codes = await import("../../BP/scripts/crates/codes.js");
    const { makeKey } = await import("../../BP/scripts/crates/keys.js");
    const { ADMIN_BUTTONS: AB, openCrateAdmin } = await import("../../BP/scripts/crates/admin.js");
    const { CODE_BUTTONS: CB, openCodesAdmin } = await import("../../BP/scripts/crates/admin_codes.js");
    const { PREVIEW_BUTTONS: PB } = await import("../../BP/scripts/crates/player.js");
    const { placeLabel, spinLinesAt } = await import("../../BP/scripts/crates/labels.js");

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
    const said = (p, re) => p.messages.some((m) => re.test(m));
    let clockOffset = 0;
    codes.setCodeClock(() => Date.now() + clockOffset);

    function makeCrate(name, pos, openWith = "code", rewards = [{ type: "money", amount: 100, weight: 1 }]) {
        const crate = store.createCrate(name);
        store.setRewards(crate.id, rewards);
        store.updateCrate(crate.id, { openWith });
        H.setBlock("minecraft:overworld", pos, "minecraft:chest");
        store.addCrateBlock(crate.id, dim, pos);
        placeLabel(dim, pos);
        return store.getCrate(crate.id);
    }
    function tap(player, pos) {
        return H.fireBefore("playerInteractWithBlock", {
            player,
            block: dim.getBlock(pos),
            blockFace: "Up",
            faceLocation: pos,
            isFirstEvent: true,
            itemStack: inv(player).getItem(player.selectedSlotIndex),
        });
    }
    // Use the crate block with an empty hand and type `text` into the code box it asks for.
    async function typeAt(player, pos, text) {
        ui.respond(player, { formValues: [text] });
        tap(player, pos);
        H.runTicks(1);
        await settle();
        noUnanswered();
    }
    const spinOut = () => H.runTicks(60);

    const VIP = { x: 10, y: 64, z: 10 };
    const MVP = { x: 14, y: 64, z: 10 };
    const vip = makeCrate("VIP", VIP);
    const mvp = makeCrate("MVP", MVP, "code", [{ type: "money", amount: 5000, weight: 1 }]);
    const admin = H.addPlayer({ name: "CodeAdmin", op: true });

    test("admin: add an own code and generate a batch through the forms; the batch goes to the content log one per line", async () => {
        ui.pick(admin, AB.codes);
        ui.pick(admin, CB.add);
        ui.respond(admin, { formValues: ["Summer-Fun", "0", true, "0"] });
        ui.pick(admin, CB.generate);
        ui.respond(admin, { formValues: ["5", "vip", "0"] });
        ui.pick(admin, CB.done); // the "5 new codes" screen, back to the list
        ui.respond(admin, { canceled: true });
        H.clearWarnings();
        flow(admin, (pl) => openCrateAdmin(pl, vip.id));
        await settle();
        noUnanswered();

        const own = codes.findCode(vip.id, "summer-fun");
        assert.ok(own, "the typed code exists, case-insensitive");
        assert.deepEqual([own.code, own.max, own.once === true, own.expires ?? 0], ["SUMMER-FUN", 0, true, 0]);
        const batch = codes.listCodes(vip.id).filter((c) => c.batch);
        assert.equal(batch.length, 5);
        for (const c of batch) {
            assert.match(c.code, /^VIP-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/, "unambiguous characters only");
            assert.equal(c.max, 1, "single use");
        }
        const warnings = H.getWarnings();
        for (const c of batch) assert.ok(warnings.includes(c.code), `${c.code} is on a content-log line of its own`);
        assert.ok(admin.messages.some((m) => m.includes("content log")), "the admin is told where to copy them from");
        assert.equal(codes.findCode(mvp.id, batch[0].code), undefined, "codes are stored per crate");
    });

    test("a valid code opens exactly once (any capitals), at the block, and the spin plays on its label", async () => {
        const code = codes.generateCodes(vip.id, 1, { prefix: "vip" }).codes[0];
        const p = H.addPlayer({ name: "Winner" });
        await typeAt(p, VIP, `  ${code.toLowerCase()} `);
        H.runTicks(3);
        assert.equal(spinLinesAt(dim, VIP).length, 1, "the spin is on the crate's label");
        spinOut();
        assert.equal(getMoney(p), 100);
        assert.equal(codes.findCode(vip.id, code).uses, 1);

        await typeAt(p, VIP, code);
        const q = H.addPlayer({ name: "Second" });
        await typeAt(q, VIP, code);
        spinOut();
        assert.equal(getMoney(p), 100, "not twice");
        assert.equal(getMoney(q), 0);
        assert.ok(said(q, /already been used/));
        assert.equal(codes.lockedFor(q), 0, "a real but used code is not counted as a guess");
    });

    test("once-per-player codes, total-use limits and expiry", async () => {
        const p = H.addPlayer({ name: "Promo1" });
        const q = H.addPlayer({ name: "Promo2" });
        await typeAt(p, VIP, "SUMMER-FUN");
        spinOut();
        await typeAt(p, VIP, "summer-fun");
        spinOut();
        assert.equal(getMoney(p), 100, "a once-per-player code works once per player");
        assert.ok(said(p, /already used that code/));
        await typeAt(q, VIP, "Summer-Fun");
        spinOut();
        assert.equal(getMoney(q), 100, "and still works for the next player");

        assert.ok(codes.createCode(vip.id, "LIMIT2", { max: 2 }).ok);
        const users = [0, 1, 2].map((i) => H.addPlayer({ name: `Limit${i}` }));
        for (const u of users) {
            await typeAt(u, VIP, "limit2");
            spinOut();
        }
        assert.deepEqual(users.map(getMoney), [100, 100, 0]);
        assert.ok(said(users[2], /used up/));

        assert.ok(codes.createCode(vip.id, "BRIEF", { days: 1 }).ok);
        clockOffset = 2 * 86400000;
        const late = H.addPlayer({ name: "Late" });
        await typeAt(late, VIP, "brief");
        spinOut();
        clockOffset = 0;
        assert.equal(getMoney(late), 0);
        assert.ok(said(late, /expired/));
        assert.equal(codes.findCode(vip.id, "BRIEF").uses, 0);
    });

    test("a code for one crate never opens another, even where the same text exists in both", async () => {
        assert.ok(codes.createCode(mvp.id, "MVP-ONLY", { max: 1 }).ok);
        const p = H.addPlayer({ name: "Crosser" });
        await typeAt(p, VIP, "mvp-only");
        spinOut();
        assert.equal(getMoney(p), 0);
        assert.ok(said(p, /does not work on this crate/));
        assert.equal(codes.findCode(mvp.id, "MVP-ONLY").uses, 0, "the MVP code was not spent");

        assert.ok(codes.createCode(vip.id, "SAME", { max: 1 }).ok);
        assert.ok(codes.createCode(mvp.id, "SAME", { max: 1 }).ok);
        const q = H.addPlayer({ name: "Samer" });
        await typeAt(q, VIP, "same");
        spinOut();
        assert.equal(getMoney(q), 100, "the VIP one opened VIP");
        assert.equal(codes.findCode(mvp.id, "SAME").uses, 0, "the MVP one is untouched");
    });

    test("every check runs again at submit: a code used by someone else while the box was open is refused", async () => {
        const code = codes.generateCodes(vip.id, 1).codes[0];
        const p = H.addPlayer({ name: "Slow" });
        const fast = H.addPlayer({ name: "Fast" });
        ui.respond(p, {
            formValues: {
                get 0() {
                    assert.equal(codes.useCode(fast, vip.id, code).ok, true); // Fast gets there first
                    return code;
                },
            },
        });
        tap(p, VIP);
        H.runTicks(1);
        await settle();
        noUnanswered();
        spinOut();
        assert.equal(getMoney(p), 0);
        assert.ok(said(p, /already been used/));

        // The crate switched to "coming soon" while the box was open.
        const code2 = codes.generateCodes(vip.id, 1).codes[0];
        ui.respond(p, {
            formValues: {
                get 0() {
                    store.updateCrate(vip.id, { comingSoon: true });
                    return code2;
                },
            },
        });
        tap(p, VIP);
        H.runTicks(1);
        await settle();
        noUnanswered();
        store.updateCrate(vip.id, { comingSoon: false });
        spinOut();
        assert.equal(getMoney(p), 0);
        assert.equal(codes.findCode(vip.id, code2).uses, 0, "nothing was spent");
    });

    test("brute-force brake: 5 wrong codes in 10 minutes lock code entry, even for a right code, until it wears off", async () => {
        const good = codes.generateCodes(vip.id, 1).codes[0];
        const p = H.addPlayer({ name: "Guesser" });
        for (let i = 0; i < 5; i++) await typeAt(p, VIP, `WRONG-${i}AB`);
        assert.ok(said(p, /1 try left/));
        assert.ok(said(p, /Too many wrong codes/));
        tap(p, VIP); // locked: refused before any text box (none queued - one showing would fail)
        H.runTicks(1);
        await settle();
        noUnanswered();
        assert.equal(codes.useCode(p, vip.id, good).ok, false, "a right code is refused while locked out");
        assert.equal(codes.findCode(vip.id, good).uses, 0);
        H.runCommand(p, "crate redeem vip");
        H.runTicks(1);
        await settle();
        noUnanswered();

        clockOffset = 10 * 60000 + 1000;
        await typeAt(p, VIP, good);
        spinOut();
        clockOffset = 0;
        assert.equal(getMoney(p), 100, "the lockout wore off");
    });

    test("\"key or code\" accepts either; \"code\" refuses a key and takes nothing", async () => {
        const pos = { x: 18, y: 64, z: 10 };
        const either = makeCrate("Either", pos, "either");
        assert.ok(codes.createCode(either.id, "EITHER-OK", { max: 5 }).ok);
        const p = H.addPlayer({ name: "Flexible" });
        inv(p).setItem(0, makeKey(either, 1));
        tap(p, pos);
        spinOut();
        assert.equal(getMoney(p), 100, "a key opens it");
        assert.equal(inv(p).getItem(0), undefined);
        ui.pick(p, PB.enterCode);
        ui.respond(p, { formValues: ["either-ok"] });
        tap(p, pos); // empty hand: the crate's form, with "Enter a code"
        H.runTicks(1);
        await settle();
        noUnanswered();
        spinOut();
        assert.equal(getMoney(p), 200, "and so does a code");

        const q = H.addPlayer({ name: "KeyOnCode" });
        inv(q).setItem(0, makeKey(vip, 3));
        tap(q, VIP); // nothing queued: no form may show
        H.runTicks(1);
        await settle();
        noUnanswered();
        spinOut();
        assert.equal(inv(q).getItem(0)?.amount, 3, "the key was not taken");
        assert.equal(getMoney(q), 0);
        assert.ok(said(q, /opens with a code, not a key/));
    });

    test("/crate redeem <crate> asks for the code anywhere; the spin plays on the action bar only", async () => {
        const code = codes.generateCodes(vip.id, 1).codes[0];
        const p = H.addPlayer({ name: "Remote" });
        ui.respond(p, { formValues: [code] });
        H.runCommand(p, "crate redeem VIP");
        H.runTicks(1);
        await settle();
        noUnanswered();
        H.runTicks(3);
        assert.deepEqual(spinLinesAt(dim, VIP), [], "no block, no label spin");
        assert.ok(p.hud.actionBar, "the action bar rolls");
        spinOut();
        assert.equal(getMoney(p), 100);

        H.runCommand(p, "crate redeem nosuchcrate");
        H.runTicks(1);
        assert.ok(said(p, /No crate called/));
    });

    test("a reward that cannot be given hands the code back", async () => {
        const pos = { x: 22, y: 64, z: 10 };
        const broken = makeCrate("Broken", pos, "code", [{ type: "egg", gen: "no_such_gen", amount: 1, weight: 1 }]);
        assert.ok(codes.createCode(broken.id, "ONE-SHOT", { max: 1 }).ok);
        const p = H.addPlayer({ name: "Unlucky" });
        await typeAt(p, pos, "one-shot");
        spinOut();
        assert.ok(said(p, /your code was not used up/));
        assert.equal(codes.findCode(broken.id, "ONE-SHOT").uses, 0);
    });

    test("admin: the opening form sets opens-with, key price and coming soon; a bad price changes nothing", async () => {
        const pos = { x: 30, y: 64, z: 10 };
        const crate = makeCrate("Setup", pos, "key");
        ui.pick(admin, AB.opening);
        ui.respond(admin, { formValues: [2, "1.5k", true] });
        ui.pick(admin, AB.opening);
        ui.respond(admin, { formValues: [1, "-5", false] });
        ui.respond(admin, { canceled: true });
        flow(admin, (pl) => openCrateAdmin(pl, crate.id));
        await settle();
        noUnanswered();
        const c = store.getCrate(crate.id);
        assert.deepEqual([c.openWith, c.keyPrice, c.comingSoon], ["either", 1500, true], "the second, bad form changed nothing");
        assert.ok(said(admin, /key price must be/));
        const fresh = store.createCrate("Defaults");
        assert.deepEqual([fresh.openWith, fresh.keyPrice, fresh.comingSoon], ["key", 0, false], "the defaults");
    });

    test("admin: each code shows its uses and can be deleted; deleting a crate drops its codes", async () => {
        const code = codes.generateCodes(vip.id, 1).codes[0];
        const p = H.addPlayer({ name: "User" });
        await typeAt(p, VIP, code);
        spinOut();
        const seen = ui.discover(admin);
        flow(admin, (pl) => openCodesAdmin(pl, vip.id));
        const list = await seen;
        const idx = list.buttons.findIndex((b) => String(b.text).startsWith(`§f${code}\n`));
        assert.ok(idx >= 0);
        assert.ok(String(list.buttons[idx].text).includes("1/1 used") && String(list.buttons[idx].text).includes("used up"));
        await settle();

        ui.respond(admin, { selection: idx });
        ui.pick(admin, CB.remove);
        ui.respond(admin, { selection: 1 }); // confirm: Delete
        ui.respond(admin, { canceled: true }); // back on the list
        flow(admin, (pl) => openCodesAdmin(pl, vip.id));
        await settle();
        noUnanswered();
        assert.equal(codes.findCode(vip.id, code), undefined);

        const gone = makeCrate("Gone", { x: 26, y: 64, z: 10 });
        assert.ok(codes.createCode(gone.id, "BYE-BYE").ok);
        ui.pick(admin, AB.remove);
        ui.respond(admin, { selection: 1 });
        ui.respond(admin, { canceled: true });
        flow(admin, (pl) => openCrateAdmin(pl, gone.id));
        await settle();
        noUnanswered();
        assert.equal(store.getCrate(gone.id), undefined);
        assert.deepEqual(codes.listCodes(gone.id), []);
    });

    await run();
}
