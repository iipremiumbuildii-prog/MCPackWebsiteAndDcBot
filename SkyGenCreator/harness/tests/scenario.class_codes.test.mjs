// scenario.class_codes - Discord /generate codes for the paid classes and the donation packages (CONTRACT
// v3, discord/donor_presets_data.js). The bot sends a class or a Donator tier as its store package
// ({ kind: "package", package: "class_galeborn" | "donator_2" }); the game also takes a bare paid-class
// unlock ({ kind: "classunlock", class }), paid classes only. Both redeem through the real /claimcode:
// the class is unlocked so its shrine allows the oath, a Donator package gives exactly what /give
// package gives, a second unlock is harmless, a code made while its player is away is theirs once they
// join; a multi-use class code counts each player once and stops at its uses, a for-player one refuses
// anyone else and an expired one gives nothing. Package codes still take any package made in game. Each paid class's price is seeded to the
// store price once and shows on the class page, never over an admin's price. Run from ROOT:
//   node harness/runall.mjs scenario.class_codes
// NOT covered: the bot's /generate parser and preview (discord-bot npm test); what a real client shows.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, out, take, resultOf, join, leave, rejoin, said } = L;
const S = "../../BP/scripts/";
const { getMoney } = await import(`${S}core/money.js`);
const packages = await import(`${S}discord/packages.js`);
const codes = await import(`${S}discord/codes.js`);
const deliver = await import(`${S}discord/deliver.js`);
const presets = await import(`${S}discord/donor_presets.js`);
const D = await import(`${S}discord/donor_presets_data.js`);
const kits = await import(`${S}world/kits.js`);
const { perkSummary, setPerkClock } = await import(`${S}perkshop/perks.js`);
const { unlockedCount } = await import(`${S}echest/config.js`);
const shrines = await import(`${S}classes/shrines.js`);
const prices = await import(`${S}classes/prices.js`);
const { getClassId } = await import(`${S}classes/state.js`);
const { CLASSES, classById } = await import(`${S}classes/data.js`);
const { PAID_CLASSES } = await import(`${S}classes/data_paid.js`);

join("Boss", { op: true });
hello();
const beforeInstall = PAID_CLASSES.map((c) => prices.priceOf(c.id));
H.runTicks(presets.AUTO_DELAY_TICKS + 2); // the store packages install themselves and the prices are seeded
take();
let clock = 1_900_000_000_000;
setPerkClock(() => clock);
const FREE = CLASSES.find((c) => !c.paid);

let n = 0;
/** code.create from the bot (one money reward unless `rewards` says otherwise); returns { id, code }. */
function create(fields = {}) {
    n++;
    const code = fields.code ?? `SG-CLAS-${String(n).padStart(4, "A")}`;
    const id = command("code.create", { code, rewards: [{ kind: "money", amount: 100 }], uses: 1, expiresAt: L.clockNow() + 86400000, ...fields });
    return { id, code };
}
// What /claimcode runs, without the command-spam check (tests here type codes in bursts).
const claim = (p, text) => codes.reportRedeem(p, codes.redeemCode(p, text));
const rankTags = (p) => p.getTags().filter((t) => t.startsWith("rank:"));
const kitAccess = (p) => D.DONOR_KITS.filter((k) => kits.canClaim(p, kits.getKit(k.name)).ok).map((k) => k.name);
/** Everything a store package leaves on a player, comparable between two players given it at once. */
const holdings = (p) => ({ perks: perkSummary(p), ranks: rankTags(p), slots: unlockedCount(p), kits: kitAccess(p), money: getMoney(p) });
async function newPlayer(name) {
    const p = join(name);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 5);
    return p;
}

// -------------------------------------------------------------------------------------------
test("class prices: the store price is seeded once, shows on the class page, never over an admin's price", () => {
    assert.deepEqual(beforeInstall, PAID_CLASSES.map(() => ""), "nothing before the presets install");
    assert.equal(D.CLASS_PRICE, "$4.99");
    for (const c of PAID_CLASSES) {
        assert.equal(prices.priceOf(c.id), "$4.99", c.id);
        assert.ok(prices.priceLine(c).startsWith("§6Price: §f$4.99§6 (real money) - "), `${c.id}: the class page shows it`);
    }
    const [p, q, r] = PAID_CLASSES;
    prices.setPrice(p.id, "9.99 USD"); // the admin's own price
    prices.setPrice(q.id, ""); // the admin hides one
    assert.equal(presets.autoInstallDonorPresets(), false, "the world is at v3: nothing runs again");
    assert.deepEqual([prices.priceOf(p.id), prices.priceOf(q.id), prices.priceOf(r.id)], ["9.99 USD", "", "$4.99"], "a hidden price stays hidden");
    assert.deepEqual(prices.seedPrices("$1.00"), [q.id], "seeding only ever fills a class with no price");
    assert.equal(prices.priceOf(p.id), "9.99 USD", "never over an admin-set price");
    assert.deepEqual(prices.seedPrices("a price far too long to fit"), [], "a price setPrice would refuse seeds nothing");
    assert.equal(prices.priceOf(FREE.id), "", "a free class has no price");
    assert.deepEqual(prices.seedPrices("$1.00"), [], "nothing left to fill");
    for (const c of PAID_CLASSES) prices.setPrice(c.id, "$4.99");
});

test("the protocol and the game take a classunlock reward only for a paid class", () => {
    for (const c of PAID_CLASSES) {
        const { id, code } = create({ rewards: [{ kind: "classunlock", class: c.id.toUpperCase() }] });
        assert.deepEqual([resultOf(id).status, resultOf(id).detail], ["done", `code active: the ${c.name} class unlock (1 use)`], c.id);
        assert.deepEqual(codes.findCode(code).rec.rewards, [{ kind: "classunlock", class: c.id }]);
    }
    const bad = [
        [[{ kind: "classunlock", class: FREE.id }], new RegExp(`no paid class called "${FREE.id}"`)],
        [[{ kind: "classunlock", class: "nobody" }], /no paid class called "nobody"/],
        [[{ kind: "classunlock", class: "Bad Id!" }], /rewards\[0\]\.class is not a class id/],
        [[{ kind: "classunlock" }], /rewards\[0\]\.class is missing/],
        [[{ kind: "pet" }], /kind must be money, rank, item, key, package or classunlock/],
    ];
    for (const [rewards, re] of bad) {
        const before = codes.codeCount();
        const { id } = create({ rewards });
        assert.deepEqual([resultOf(id).ok, resultOf(id).status], [false, "failed"], JSON.stringify(rewards));
        assert.match(resultOf(id).detail, re);
        assert.equal(codes.codeCount(), before, "not stored");
    }
});

test("a classunlock code: /claimcode unlocks the class, the shrine then allows the oath; a second one is harmless", async () => {
    const p = await newPlayer("Seeker");
    const c = classById("hollowborn");
    const shrine = shrines.placeShrine("minecraft:overworld", { x: 60, y: 64, z: 60 }, c.id, "minecraft:lodestone");
    assert.equal(shrines.swearOath(p, c.id).ok, false, "locked before");
    const { code } = create({ rewards: [{ kind: "classunlock", class: c.id }], forPlayer: { name: p.name } });
    take();
    L.cmd(p, `claimcode "${code}"`); // the real /claimcode
    assert.ok(p.hasTag(shrines.PAID_TAG(c.id)), "unlocked");
    assert.ok(!PAID_CLASSES.some((x) => x.id !== c.id && p.hasTag(shrines.PAID_TAG(x.id))), "that class only");
    assert.ok(said(p, `Code §f${code}§7 redeemed! You got §fthe Hollowborn class unlock§7.`), L.last(p));
    assert.ok(said(p, "You unlocked the"), "the unlock's own line");
    assert.deepEqual(out("code.redeemed").map((e) => [e.code, e.name, e.usesLeft]), [[code, p.name, 0]]);
    ui.pick(p, "§l§aSwear the Oath"); // the shrine page now offers the oath (a classless player: no confirm)
    await shrines.openShrine(p, shrine);
    await L.settle();
    L.answered();
    assert.equal(getClassId(p), c.id, "sworn at the shrine");

    const again = create({ rewards: [{ kind: "classunlock", class: c.id }] });
    claim(p, again.code);
    assert.ok(said(p, "You already have the"), L.last(p));
    assert.ok(said(p, `Code §f${again.code}§7 redeemed! You got §fthe Hollowborn class unlock§7.`), "already unlocked counts as given");
    assert.doesNotMatch(p.messages.slice(-3).join(" | "), /Not given/);
    leave(p);
});

test("a class package code (what /generate sends: { kind: 'package', package: 'class_galeborn' }) unlocks the class", async () => {
    const p = await newPlayer("Breeze");
    const { id, code } = create({ rewards: [{ kind: "package", package: "class_galeborn" }] });
    assert.equal(resultOf(id).detail, "code active: the Galeborn Class package (1 use)");
    claim(p, code);
    assert.ok(p.hasTag("classes:galeborn") && !p.hasTag("classes:hollowborn"), "that class only");
    assert.ok(said(p, `Code §f${code}§7 redeemed! You got §fthe Galeborn Class package§7.`), L.last(p));
    assert.doesNotMatch(p.messages.join(" | "), /Not given/);
    leave(p);
});

test("a Donator package code gives exactly what /give package gives: passes, rank, ender chest slots, kits", async () => {
    for (const t of D.DONOR_TIERS) {
        const a = await newPlayer(`Code${t.id.slice(-1)}`);
        const b = await newPlayer(`Give${t.id.slice(-1)}`);
        const { id: cid, code } = create({ rewards: [{ kind: "package", package: t.id }] });
        assert.equal(resultOf(cid).detail, `code active: the ${t.name} package (1 use)`);
        claim(a, code);
        const g = command("give.package", { target: { playerId: b.id, name: b.name }, package: t.id });
        assert.equal(resultOf(g).status, "done", resultOf(g).detail);
        const got = holdings(a);
        assert.deepEqual(got, holdings(b), `${t.id}: the code gave exactly what /give package gives`);
        const perks = t.rewards.filter((r) => r.type === "perk").length;
        assert.deepEqual([Object.keys(got.perks.p).length, got.ranks], [perks, [`rank:${t.ranks[0]}`]], `${t.id}: passes and the rank arrived`);
        assert.ok(said(a, `You got §fthe ${t.name} package§7.`), L.last(a));
        assert.doesNotMatch(a.messages.join(" | "), /Not given/);
        leave(a);
        leave(b);
    }
});

test("package codes still take any package made in game (by id or name); a missing one is refused", async () => {
    const starter = packages.createPackage("Starter", "money").pkg;
    packages.updatePackage(starter.id, { rewards: [{ type: "money", amount: 250 }] });
    const p = await newPlayer("Newbie");
    const money = getMoney(p);
    const byName = create({ rewards: [{ kind: "package", package: "Starter" }] });
    assert.equal(resultOf(byName.id).detail, "code active: the Starter package (1 use)");
    claim(p, byName.code);
    assert.equal(getMoney(p), money + 250);
    packages.deletePackage("class_starwright");
    const gone = create({ rewards: [{ kind: "package", package: "class_starwright" }] });
    assert.equal(resultOf(gone.id).status, "failed");
    assert.match(resultOf(gone.id).detail, /there is no package called "class_starwright"/);
    assert.deepEqual(presets.installDonorPresets().packages, ["class_starwright"], "back for the tests below");
    packages.deletePackage(starter.id);
    leave(p);
});

test("a code made while its player is away is theirs once they join (classunlock and a Donator package)", async () => {
    const p = await newPlayer("Later");
    leave(p);
    const { id, code } = create({ rewards: [{ kind: "classunlock", class: "starwright" }, { kind: "package", package: "donator_1" }], forPlayer: { name: "later" } });
    assert.equal(resultOf(id).status, "done", "made while they are away");
    rejoin(p);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    claim(p, code);
    assert.ok(p.hasTag("classes:starwright"));
    assert.deepEqual(rankTags(p), ["rank:donator1"]);
    assert.ok(said(p, "You got §fthe Starwright class unlock§7, §fthe Donator I package§7."), L.last(p));
    leave(p);
});

test("a 3-use class code (what 'class galeborn x3' sends): three players unlock it, nobody twice, the fourth is refused", async () => {
    const { id, code } = create({ rewards: [{ kind: "package", package: "class_galeborn" }], uses: 3 });
    assert.equal(resultOf(id).detail, "code active: the Galeborn Class package (3 uses)");
    const ps = [];
    for (const name of ["GustA", "GustB", "GustC", "GustD"]) ps.push(await newPlayer(name));
    take();
    L.cmd(ps[0], `claimcode "${code}"`); // the real /claimcode
    assert.deepEqual(codes.redeemCode(ps[0], code), { ok: false, error: "You have already used that code." });
    for (const p of ps.slice(1, 3)) claim(p, code);
    for (const p of ps.slice(0, 3)) assert.ok(p.hasTag("classes:galeborn") && said(p, "You got §fthe Galeborn Class package§7."), p.name);
    assert.deepEqual(out("code.redeemed").map((e) => [e.name, e.usesLeft]), [["GustA", 2], ["GustB", 1], ["GustC", 0]]);
    assert.deepEqual(codes.redeemCode(ps[3], code), { ok: false, error: "That code has been used up." });
    assert.ok(!ps[3].hasTag("classes:galeborn"), "the fourth got nothing");
    assert.equal(codes.codeStatus(codes.findCode(code).rec), "used up");
    for (const p of ps) leave(p);
});

test("a 2-use classunlock code: a player who already has the class uses one up (told so), the next unlocks it", async () => {
    const a = await newPlayer("Owner1");
    const b = await newPlayer("Owner2");
    a.addTag(shrines.PAID_TAG("starwright"));
    const { code } = create({ rewards: [{ kind: "classunlock", class: "starwright" }], uses: 2 });
    take();
    claim(a, code);
    assert.ok(said(a, "You already have the") && said(a, "You got §fthe Starwright class unlock§7."), L.last(a));
    claim(b, code);
    assert.ok(b.hasTag("classes:starwright"));
    assert.deepEqual(out("code.redeemed").map((e) => [e.name, e.usesLeft]), [["Owner1", 1], ["Owner2", 0]]);
    leave(a);
    leave(b);
});

test("a class code for a player id, made while they are offline: only they redeem it, until it expires", async () => {
    const p = await newPlayer("Drifter");
    const thief = await newPlayer("Thief");
    leave(p);
    const mine = create({ rewards: [{ kind: "classunlock", class: "galeborn" }], forPlayer: { playerId: p.id }, expiresAt: L.clockNow() + 60000 });
    const late = create({ rewards: [{ kind: "package", package: "class_hollowborn" }], forPlayer: { playerId: p.id }, expiresAt: L.clockNow() + 60000 });
    assert.equal(resultOf(mine.id).status, "done", "made while they are away");
    assert.deepEqual(codes.redeemCode(thief, mine.code), { ok: false, error: "That code was made for another player." });
    assert.ok(!thief.hasTag("classes:galeborn"));
    rejoin(p);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    claim(p, mine.code);
    assert.ok(p.hasTag("classes:galeborn"));
    L.tick(61000);
    assert.deepEqual(codes.redeemCode(p, late.code), { ok: false, error: "That code has expired." });
    assert.ok(!p.hasTag("classes:hollowborn"), "an expired code gives nothing");
    leave(p);
    leave(thief);
});

test("no scheduled callback threw", () => {
    setPerkClock(undefined);
    L.noExceptions();
});

await run();
