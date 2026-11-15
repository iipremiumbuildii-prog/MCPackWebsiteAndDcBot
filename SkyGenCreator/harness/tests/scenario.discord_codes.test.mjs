// scenario.discord_codes - redeem codes made on Discord with /generate (GENERATE_CODES_SPEC.md):
// code.create checks (protocol and game: unknown rank / package / crate / item, an expired or
// duplicate code), /claimcode with every check branch in the spec's order (lockout, unknown, revoked,
// expired, used up, for another player, already used), every reward kind, a full inventory, double
// redeems, code.revoke, the "code.redeemed" event, working with no link pack, the player menu's
// Redeem Store Code box and the admin Codes screen. Run from ROOT:
//   node harness/runall.mjs scenario.discord_codes
// NOT covered: the bot's /generate parser and preview (discord-bot npm test); what a real client shows.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, out, take, resultOf, join, said, cmd } = L;
const S = "../../BP/scripts/";
const { getMoney } = await import(`${S}core/money.js`);
const { openPlayerMenu, openAdminPanel, playerMenuEntries } = await import(`${S}menus.js`);
const { createCrate, deleteCrate } = await import(`${S}crates/store.js`);
const { keyCrateOf } = await import(`${S}crates/keys.js`);
const { KEEP_TAG } = await import(`${S}world/vanish_items.js`);
const { findChatRank } = await import(`${S}social/chatranks.js`);
const packages = await import(`${S}discord/packages.js`);
const codes = await import(`${S}discord/codes.js`);
const { CODE_BUTTONS } = await import(`${S}discord/menu_codes.js`);

const admin = join("Boss", { op: true });
const amy = join("Amy");
const ben = join("Ben");
H.runTicks(80);
hello();
take();

const crate = createCrate("Vote");
const pkg = packages.createPackage("Starter", "money and a rank").pkg;
packages.updatePackage(pkg.id, { rewards: [{ type: "money", amount: 250 }], ranks: [] });

let n = 0;
/** A fresh code text in the bot's format ("SG-XXXX-XXXX"). */
function freshCode() {
    n++;
    return `SG-TEST-${String(n).padStart(4, "A")}`;
}

/** code.create from the bot; returns { id, code }. */
function create(fields = {}) {
    const code = fields.code ?? freshCode();
    const id = command("code.create", { code, rewards: [{ kind: "money", amount: 100 }], uses: 1, expiresAt: L.clockNow() + 30 * 86400000, ...fields });
    return { id, code };
}

// The real /claimcode (the anti-cheat's command-spam check counts these, so bursts use claim below).
const slash = (p, text) => cmd(p, `claimcode "${text}"`);
// What the /claimcode handler runs, without the command-spam check (tests here type codes in bursts).
const claim = (p, text) => codes.reportRedeem(p, codes.redeemCode(p, text));
const tripwires = (p) => {
    const c = p.getComponent("minecraft:inventory").container;
    let total = 0;
    for (let i = 0; i < c.size; i++) {
        const s = c.getItem(i);
        if (s && keyCrateOf(s) === crate.id) total += s.amount;
    }
    return total;
};

// -------------------------------------------------------------------------------------------
test("the protocol refuses a malformed code.create / code.revoke with a reason (failed, not applied)", () => {
    const bad = [
        [{ rewards: [] }, /rewards must be a list/],
        [{ rewards: [{ kind: "pet", amount: 1 }] }, /kind must be money, rank, item, key, package or classunlock/],
        [{ rewards: [{ kind: "money", amount: 2e9 }] }, /amount must be from 1 to 1000000000/],
        [{ rewards: [{ kind: "item", item: "diamond", amount: 6401 }] }, /amount must be a whole number from 1 to 6400/],
        [{ uses: 0 }, /uses must be a whole number from 1 to 100/],
        [{ code: "S!" }, /code must be 6-24 letters/],
        [{ forPlayer: { name: 'bad"name' } }, /characters a Minecraft name cannot have/],
    ];
    for (const [fields, re] of bad) {
        const before = codes.codeCount();
        const { id } = create(fields);
        assert.equal(resultOf(id).ok, false, JSON.stringify(fields));
        assert.match(resultOf(id).detail, re);
        assert.equal(codes.codeCount(), before);
    }
    const r = command("code.revoke", {});
    assert.match(resultOf(r).detail, /code is missing/);
});

test("code.create: unknown rank / package / crate / item, an expired code and a duplicate are rejected with a reason", () => {
    const cases = [
        [[{ kind: "rank", rank: "Emperor" }], /no chat rank called "Emperor"/],
        [[{ kind: "package", package: "Nope" }], /no package called "Nope"/],
        [[{ kind: "key", crate: "ghost", amount: 1 }], /no crate called "ghost"/],
        [[{ kind: "item", item: "minecraft:not_a_thing", amount: 1 }], /not an item in this game/],
        [[{ kind: "money", amount: 5 }, { kind: "rank", rank: "nobody" }], /no chat rank called "nobody"/],
    ];
    for (const [rewards, re] of cases) {
        const { id, code } = create({ rewards });
        assert.deepEqual([resultOf(id).ok, resultOf(id).status], [false, "failed"]);
        assert.match(resultOf(id).detail, re);
        assert.equal(codes.findCode(code), undefined, "not stored");
    }
    const old = create({ expiresAt: L.clockNow() - 1 });
    assert.match(resultOf(old.id).detail, /already expired/);
    const first = create();
    assert.equal(resultOf(first.id).status, "done");
    const dup = create({ code: first.code });
    assert.deepEqual([resultOf(dup.id).ok, resultOf(dup.id).detail], [false, `the code ${first.code} already exists in game`]);
});

test("every reward kind in one code: money, rank, item, crate keys and a package - given once, with a chat line and code.redeemed", () => {
    const rewards = [
        { kind: "money", amount: 50000 },
        { kind: "rank", rank: "VIP" },
        { kind: "item", item: "minecraft:diamond", amount: 3 },
        { kind: "key", crate: "Vote", amount: 2 },
        { kind: "package", package: "starter" },
    ];
    const { id, code } = create({ rewards, note: "order #42" });
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "done"], resultOf(id).detail);
    assert.match(resultOf(id).detail, /code active: \$50,000, the VIP rank, 3x Diamond, 2x Vote Key, the Starter package \(1 use\)/);
    H.runTicks(2);
    assert.equal(typeof L.world.getDynamicProperty("sg:discord_codes"), "number", "kept in the world");

    const money = getMoney(amy);
    take();
    slash(amy, code.toLowerCase().replace(/-/g, "")); // any case, dashes optional
    assert.equal(getMoney(amy), money + 50000 + 250, "the money and the package's money");
    assert.ok(amy.getTags().includes(`rank:${findChatRank("VIP").id}`), "the VIP chat rank");
    assert.equal(L.countItem(amy, "minecraft:diamond"), 3);
    assert.equal(tripwires(amy), 2, "two real Vote keys");
    assert.ok(said(amy, `Code §f${code}§7 redeemed! You got §f$50,000§7, §fthe [VIP] rank§7, §f3x Diamond§7, §f2x Vote Key§7, §fthe Starter package`), L.last(amy));
    assert.deepEqual(
        out("code.redeemed").map((e) => [e.code, e.playerId, e.name, e.usesLeft]),
        [[code, amy.id, "Amy", 0]],
    );

    claim(amy, code);
    assert.ok(said(amy, "That code has already been used."), L.last(amy));
    claim(ben, code);
    assert.ok(said(ben, "That code has already been used."));
    assert.equal(getMoney(amy), money + 50250, "never paid twice");
    assert.equal(L.countItem(amy, "minecraft:diamond"), 3);
    assert.equal(out("code.redeemed").length, 1);
    // the bot re-sending the same code.create is answered, not made twice
    L.sendIn({ id, type: "code.create", by: "Mod#1", code, rewards, uses: 1 });
    assert.match(resultOf(id).detail, /already done/);
    L.noExceptions();
});

test("a code for 2 uses: each player once, then used up; the same player twice is refused", () => {
    const { code } = create({ uses: 2, rewards: [{ kind: "money", amount: 10 }] });
    const carl = join("Carl");
    H.runTicks(70);
    const [a, b] = [getMoney(amy), getMoney(ben)];
    take();
    claim(amy, code);
    claim(amy, code);
    assert.ok(said(amy, "You have already used that code."), L.last(amy));
    claim(ben, code);
    claim(carl, code);
    assert.ok(said(carl, "That code has been used up."), L.last(carl));
    assert.deepEqual([getMoney(amy) - a, getMoney(ben) - b], [10, 10]);
    assert.deepEqual(out("code.redeemed").map((e) => [e.name, e.usesLeft]), [["Amy", 1], ["Ben", 0]]);
});

test("forPlayer: by name (any case) or by player id; anyone else is told it is not for them", () => {
    const byName = create({ forPlayer: { name: "BEN" } });
    claim(amy, byName.code);
    assert.ok(said(amy, "That code was made for another player."), L.last(amy));
    const b = getMoney(ben);
    claim(ben, byName.code);
    assert.equal(getMoney(ben), b + 100);

    const byId = create({ forPlayer: { playerId: amy.id, name: "Someone Else" } });
    claim(ben, byId.code);
    assert.ok(said(ben, "That code was made for another player."));
    const a = getMoney(amy);
    claim(amy, byId.code);
    assert.equal(getMoney(amy), a + 100, "the id wins over the name");
});

test("expiry: a code works until expiresAt, then says it has expired", () => {
    const { code } = create({ expiresAt: L.clockNow() + 60000 });
    const later = create({ expiresAt: L.clockNow() + 60000 });
    claim(amy, code);
    assert.ok(said(amy, "redeemed!"));
    L.tick(61000);
    claim(ben, later.code);
    assert.ok(said(ben, "That code has expired."), L.last(ben));
    const never = create({ expiresAt: 0 });
    L.tick(400 * 86400000);
    hello();
    claim(ben, never.code);
    assert.ok(L.last(ben).includes("redeemed!"), "expiresAt 0 = never expires");
});

test("code.revoke: the code stops working; revoking again or an unknown code says so", () => {
    const { code } = create();
    const r = command("code.revoke", { code });
    assert.deepEqual([resultOf(r).status, resultOf(r).detail], ["done", `revoked ${code} (used 0 of 1)`]);
    claim(amy, code);
    assert.ok(said(amy, "That code was cancelled by the staff."), L.last(amy));
    const again = command("code.revoke", { code: code.toLowerCase() });
    assert.match(resultOf(again).detail, /was already revoked/);
    const none = command("code.revoke", { code: "SG-ZZZZ-ZZZZ" });
    assert.deepEqual([resultOf(none).ok, resultOf(none).detail], [false, "there is no code SG-ZZZZ-ZZZZ in game"]);
});

test("lockout: 5 codes that do not exist lock code entry for 10 minutes; a real used code is not a guess", () => {
    const dana = join("Dana");
    H.runTicks(70);
    const used = create();
    claim(amy, used.code);
    for (let i = 0; i < 3; i++) claim(dana, used.code);
    assert.ok(said(dana, "That code has already been used."));
    for (let i = 0; i < 4; i++) claim(dana, `SG-NOPE-${i}${i}${i}${i}`);
    assert.ok(said(dana, "That code does not exist (1 try left)."), L.last(dana));
    claim(dana, "SG-NOPE-XXXX");
    assert.match(L.last(dana), /Too many wrong codes\. Try again in/);
    const good = create();
    claim(dana, good.code);
    assert.match(L.last(dana), /Too many wrong codes/, "even a good code waits out the lockout");
    assert.equal(codes.findCode(good.code).rec.usedBy.length, 0, "and it was not spent");
    L.tick(10 * 60000);
    hello();
    const m = getMoney(dana);
    claim(dana, good.code);
    assert.equal(getMoney(dana), m + 100, `the lockout wore off: ${dana.messages.slice(-3).join(" | ")}`);
    claim(dana, "   ");
    assert.ok(said(dana, "Type a code first."));
});

test("a full inventory: items and crate keys that do not fit drop at the player's feet, kept", async () => {
    const p = join("Packed");
    H.runTicks(70);
    await L.fillInventory(p);
    const { code } = create({ rewards: [{ kind: "item", item: "minecraft:gold_ingot", amount: 10 }, { kind: "key", crate: "vote", amount: 3 }] });
    claim(p, code);
    const drops = H.dimension().getEntities({ type: "minecraft:item" });
    const gold = drops.filter((e) => e.getComponent("minecraft:item")?.itemStack?.typeId === "minecraft:gold_ingot");
    const keys = drops.filter((e) => keyCrateOf(e.getComponent("minecraft:item")?.itemStack) === crate.id);
    assert.deepEqual([gold.length, keys.length], [1, 1]);
    assert.ok(gold[0].hasTag(KEEP_TAG) && keys[0].hasTag(KEEP_TAG), "kept: they never vanish");
    assert.equal(keys[0].getComponent("minecraft:item").itemStack.amount, 3);
    assert.ok(said(p, "13 items didn't fit and dropped at your feet"), p.messages.join("\n"));
});

test("a crate deleted after the code was made: the rest is given and the player is told what was not", () => {
    const temp = createCrate("Temp");
    const { code } = create({ rewards: [{ kind: "money", amount: 7 }, { kind: "key", crate: "temp", amount: 1 }] });
    deleteCrate(temp.id);
    const m = getMoney(ben);
    claim(ben, code);
    assert.equal(getMoney(ben), m + 7);
    assert.ok(said(ben, "Not given: 1x key of a deleted crate - tell the staff."), L.last(ben));
});

test("no link pack: synced codes keep working and code.redeemed waits in the outbox for it", () => {
    const { code } = create({ code: "SG-OFFL-INE2" });
    L.tick(60000); // no hello for a minute: the link pack is gone
    take();
    const m = getMoney(amy);
    slash(amy, "offline2"); // the "SG" left off works too
    assert.equal(getMoney(amy), m + 100, amy.messages.slice(-3).join(" | "));
    assert.deepEqual(out("code.redeemed"), [], "nothing sent while it is away");
    hello();
    assert.deepEqual(out("code.redeemed").map((e) => [e.code, e.name]), [[code, "Amy"]], "sent when it is back");
});

test("player menu: Money & Ranks > Redeem Store Code opens the code box; /claimcode with no code does too", async () => {
    const entry = playerMenuEntries(amy).find((e) => e.key === "discord:Redeem Store Code");
    assert.ok(entry, "listed in the player menu");
    assert.equal(entry.group, "economy", "next to Link Discord");
    const { code } = create();
    const m = getMoney(amy);
    ui.pick(amy, "§lMoney & Ranks§r\n§8rank up, bank, casino");
    ui.pick(amy, CODE_BUTTONS.player);
    ui.respond(amy, { formValues: [code] });
    await openPlayerMenu(amy);
    await L.settle();
    L.answered();
    assert.equal(getMoney(amy), m + 100);

    const two = create();
    ui.respond(ben, { formValues: [two.code] });
    cmd(ben, "claimcode");
    await L.settle();
    L.answered();
    assert.equal(codes.findCode(two.code).rec.usedBy[0], ben.id);
});

test("admin: Discord Link > Codes lists them newest first; details and Revoke (the bot hears code.revoked)", async () => {
    hello();
    const { code } = create({ note: "for the shop" });
    take();
    const rec = codes.listCodes()[0];
    assert.equal(rec.code, code, "newest first");
    ui.pick(admin, "§lServer & Setup§r\n§8settings, tools, wizard");
    ui.pick(admin, "Discord Link\n§8bot, packages, links");
    ui.pick(admin, CODE_BUTTONS.admin(codes.codeCount()));
    ui.pick(admin, `${code}\n§aactive, 0/1 used`);
    ui.pick(admin, CODE_BUTTONS.revoke);
    ui.respond(admin, { selection: 1 });
    ui.respond(admin, { canceled: true }); // the list again
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.equal(codes.findCode(code).rec.revoked, true);
    assert.equal(codes.findCode(code).rec.revokedBy, "Boss");
    const ev = out("code.revoked");
    assert.deepEqual(ev.map((e) => [e.code, e.by]), [[code, "Boss"]], "the bot is told");
    assert.ok(ev[0].id && typeof ev[0].at === "number", "a normal event: id, type, at");
    claim(amy, code);
    assert.ok(said(amy, "That code was cancelled by the staff."));
    // the code being revoked again changes nothing and tells the bot nothing new
    assert.equal(codes.revokeInGame(code, "Boss").already, true);
    assert.equal(out("code.revoked").length, 1);
    L.noExceptions();
});

test("code.revoked: kept for the link pack while it is away; a revoke FROM the bot is not echoed back", () => {
    const viaBot = create();
    take();
    command("code.revoke", { code: viaBot.code });
    assert.deepEqual(out("code.revoked"), [], "the bot made that revoke itself");
    const away = create();
    L.tick(60000); // no hello: the link pack is gone
    take();
    codes.revokeInGame(away.code, "Boss");
    assert.deepEqual(out("code.revoked"), []);
    hello();
    assert.deepEqual(out("code.revoked").map((e) => e.code), [away.code], "sent when it is back");
});

await run();
