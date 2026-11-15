// /reset, part A (core/reset.js + staff/reset.js): the parts registered by eco/ server/ social/ quests/
// crates/ perkshop/ koth/ market/ pvp/ cinema/ and world/ (kits). A player is given real progress in
// every one of them through the normal APIs, reset, and checked against a new player's state:
// online (everything at once) and offline (world data at once, what lives on the player at the next
// spawn). Team cases: a leader with a team-mate, the last member (online and offline). Then the real
// /reset command through the form mock: refused without the Owner/Admin rank, chat ranks kept unless
// ticked. (Part B - gens, plots, WorldEdit, inventory, spawn - is scenario.reset_b.)
// Run from ROOT:
//   node harness/runall.mjs scenario.reset_a
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const { resetParts, resetPlayer, pendingReset } = await import(`${S}core/reset.js`);
const { flushAll, getPlayerData, loadJSON, setPlayerData } = await import(`${S}core/db.js`);
const { getMoney, setMoney } = await import(`${S}core/money.js`);
const { setSetting, settings } = await import(`${S}core/settings.js`);
const { getRank, listRanks, setPlayerRank } = await import(`${S}eco/ranks.js`);
const { getBoosterSeconds, setBooster } = await import(`${S}eco/boosters.js`);
const { prestigeLevel, setPrestigeLevel } = await import(`${S}server/prestige.js`);
const { getNick, setNick } = await import(`${S}server/nick.js`);
const teams = await import(`${S}social/teams.js`);
const tb = await import(`${S}social/teambank.js`);
const { getBank, setBank } = await import(`${S}social/bank.js`);
const { claimDaily, currentStreak } = await import(`${S}social/daily.js`);
const { acceptRules, hasAcceptedRules, rulesData } = await import(`${S}social/rules.js`);
const refs = await import(`${S}social/referrals.js`);
const { pendingFor, playerChatRanks, queueChatRank } = await import(`${S}social/chatranks.js`);
const { flushState, questState } = await import(`${S}quests/state.js`);
const { addPending, addVirtualKeys, takeAllPending, virtualKeys } = await import(`${S}crates/store.js`);
const { addPass, perkSummary, setOwnedLevel } = await import(`${S}perkshop/perks.js`);
const ah = await import(`${S}market/ah.js`);
const { peekBox } = await import(`${S}market/box.js`);
const cf = await import(`${S}market/coinflip.js`);
const { bountyRefunds, getBounty, listBounties, placeBounty } = await import(`${S}pvp/bounties.js`);
const { firstJoinOwed } = await import(`${S}cinema/data.js`);
const { challenge, inDuel } = await import(`${S}pvp/duels.js`);
const { createArena, setArenaKit, setArenaPoint } = await import(`${S}pvp/arenas.js`);
const { setPvp } = await import(`${S}pvp/config.js`);
const { captureFromPlayer, saveKit } = await import(`${S}world/kits.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
refs.setReferralSettings({ minMinutes: 0 });

// The parts this test owns, plus core's stats and money. Part B's are never ticked here.
const MINE = ["stats", "money", "rank", "prestige", "nick", "joingreet", "team", "bank", "social", "chatranks"];
MINE.push("quests", "crates", "perks", "koth", "market", "marketbox", "bounties", "duels", "cutscene", "kits");
const START = () => settings().startingBalance;

let n = 0;
function join(name, tags = []) {
    const p = H.addPlayer({ name: `${name}${++n}`, op: false, location: { x: 0, y: 65, z: 0 } });
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    return p;
}
function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    H.removePlayer(p);
}
function rejoin(p) {
    H.rejoinPlayer(p);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
}
const micro = async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
};
function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
function list(p, type, extra = {}) {
    inv(p).setItem(p.selectedSlotIndex, new ItemStack("minecraft:diamond", 4));
    const prep = ah.prepareSale(p);
    assert.ok(prep.ok, prep.error);
    const draft = { slot: prep.slot, snap: prep.snap, cat: prep.cat, type, amount: 4, hours: 24, ...extra };
    const r = ah.createListing(p, type === "auction" ? { start: 100, ...draft } : { price: 300, ...draft });
    assert.ok(r.ok, r.error);
    return r.listing;
}
async function makeTeam(owner, mates = []) {
    const r = teams.createTeam(owner, `T${owner.name}`);
    assert.ok(r.ok, r.error);
    for (const m of mates) {
        ui.respond(m, { selection: 1 }); // yes to the invite form
        assert.ok(teams.inviteToTeam(owner, m.name).ok);
        await micro();
        assert.ok(teams.sameTeam(owner, m));
    }
    return teams.getTeam(owner).id;
}

const admin = join("Admin", [settings().adminTag]);
const seller = join("Seller");
const hunter = join("Hunter");
const other = join("Other");
for (const p of [seller, hunter, other]) setMoney(p, 100000);

/** Progress in every module of part A. Returns what the checks need. */
function giveProgress(p) {
    setMoney(p, 100000);
    assert.ok(setPlayerRank(p, listRanks()[2].id));
    setBooster(p, 2, 60);
    setPrestigeLevel(p, 2);
    assert.ok(setNick(p, `Nick${p.name}`, admin).ok);
    setPlayerData(p, "srvseen", true);
    setBank(p, 20000);
    assert.ok(claimDaily(p).ok);
    acceptRules(p);
    const s = questState(p);
    s.a.push(1);
    s.o.q1 = { i: "q1", c: 1 };
    flushState(p);
    addVirtualKeys(p, "basic", 3);
    addPending(p.id, "basic", { type: "money", amount: 5 });
    assert.ok(setOwnedLevel(p, "haste", 2));
    assert.ok(addPass(p, "speed", 1, 5).ok);
    setPlayerData(p, "afkday", { d: "today", n: 2 });
    setPlayerData(p, "cine.first", { done: true });
    setPlayerData(p, "kitused_vip", true);
    setPlayerData(p, "kitcd_daily", Date.now() + 1e7);
    setPlayerData(p, "gotStarterKit", true);
    setPlayerData(p, "seenSpawn", true);
    // market: a fixed listing, an auction someone bid on, a bid on someone else's auction, a coinflip
    const fixed = list(p, "fixed");
    const auction = list(p, "auction");
    assert.ok(ah.placeBid(hunter, auction.id, 500).ok);
    const theirs = list(seller, "auction");
    assert.ok(ah.placeBid(p, theirs.id, 800).ok);
    assert.ok(cf.createFlip(p, 1000).ok);
    // bounties: one on their head (by hunter), one they placed (on other)
    placeBounty(hunter, p, "1000");
    placeBounty(p, other, "700");
    assert.equal(getBounty(p.id), 1000);
    return { fixed, auction, theirs };
}

/** What lives ON the player is back to a new player's. */
function checkPlayerSide(p, { joined = false } = {}) {
    assert.equal(getMoney(p), START(), "money");
    assert.equal(getRank(p).id, listRanks()[0].id, "rank back to the first");
    assert.equal(prestigeLevel(p), 0, "prestige");
    if (!joined) assert.equal(getPlayerData(p, "srvseen", undefined), undefined, "to be greeted as new");
    else assert.ok(H.worldMessages().some((m) => m.includes(p.name) && m.includes("for the first time")), "greeted as new at the join");
    assert.equal(getBank(p), 0, "bank");
    assert.equal(getPlayerData(p, "bank_int", undefined), undefined, "bank interest interval");
    assert.equal(currentStreak(p), 0, "daily streak");
    assert.equal(hasAcceptedRules(p), false, "rules asked again");
    assert.equal(getPlayerData(p, "quests", undefined), undefined, "quest data");
    assert.equal(questState(p).a.length, 0, "achievements");
    assert.equal(virtualKeys(p, "basic"), 0, "crate keys");
    assert.deepEqual(perkSummary(p), { l: {}, p: {}, off: {} }, "perks and passes");
    assert.equal(getPlayerData(p, "afkday", undefined), undefined, "afk count");
    assert.equal(firstJoinOwed(p), true, "join cutscene owed again");
    for (const k of ["kitused_vip", "kitcd_daily"]) assert.equal(getPlayerData(p, k, undefined), undefined, k);
    // The pending reset runs before every other spawn handler, so a reset applied at a join has its
    // starter kit and first trip to spawn handed out on that same join; online, they wait for the next.
    for (const k of ["gotStarterKit", "seenSpawn"]) assert.equal(getPlayerData(p, k, undefined), joined ? true : undefined, k);
    assert.ok(!p.nameTag.includes("Nick"), `name tag back to the real name: ${p.nameTag}`);
}

/** What the world keeps for them is gone - checked at once, online or not. */
function checkWorldSide(p, made) {
    assert.equal(getBoosterSeconds(p), 0, "booster");
    assert.equal(getNick(p.id), undefined, "nickname");
    assert.equal(takeAllPending(p.id).length, 0, "undelivered crate wins");
    assert.equal(ah.listingsOf(p.id).length, 0, "their listings came down");
    assert.equal(ah.getListing(made.theirs.id).bid, 0, "their bid on someone else's auction was withdrawn");
    assert.equal(ah.getListing(made.theirs.id).bidder, undefined);
    assert.equal(cf.openFlips().filter((f) => f.pid === p.id).length, 0, "coinflips cancelled");
    assert.equal(peekBox(p.id), undefined, "collection box emptied");
    assert.equal(getBounty(p.id), 0, "bounty on their head");
    assert.ok(!listBounties().some((r) => r.id === other.id), "their bounty on Other was taken back");
}

test("the parts are registered: labels, the team first, chat ranks unticked by default", () => {
    const parts = resetParts();
    for (const id of MINE) assert.ok(parts.some((p) => p.id === id), `part ${id}`);
    assert.equal(parts[0].id, "team", "the team is left before anything else (plots come after)");
    assert.equal(parts.find((p) => p.id === "chatranks").on, false);
    assert.equal(parts.find((p) => p.id === "chatranks").label, "Chat ranks (staff tags)");
    for (const p of parts.filter((x) => MINE.includes(x.id))) assert.ok(p.on || p.id === "chatranks", `${p.id} on by default`);
    clean();
});

test("online: every part wipes at once, refunds go to the right people, nothing is left pending", () => {
    const p = join("Online", ["rank:VIP"]);
    const made = giveProgress(p);
    const hunterBefore = getMoney(hunter);
    const out = resetPlayer({ id: p.id, name: p.name, player: p }, MINE);
    assert.deepEqual(out.failed, []);
    assert.deepEqual(out.pendingParts, []);
    assert.equal(pendingReset(p.id), undefined);
    H.runTicks(2);
    checkPlayerSide(p);
    checkWorldSide(p, made);
    // hunter: $500 bid on the taken-down auction and the $1,000 bounty both refunded
    assert.equal(getMoney(hunter), hunterBefore + 1500, "the bidder and the bounty placer got their money back");
    assert.deepEqual(playerChatRanks(p), [], "chat ranks go when ticked");
    // the items of the two listings went to their box, and the box was emptied: nowhere to be found twice
    assert.equal(ah.allListings().filter((l) => l.item.typeId === "minecraft:diamond" && l.seller === p.id).length, 0);
    clean();
});

test("offline: world parts at once, player parts at the next spawn (then never again)", () => {
    const p = join("Offline", ["rank:VIP"]);
    const made = giveProgress(p);
    const member = join("Newbie");
    leave(p);
    assert.ok(refs.manualReferral(admin, p.id, member.name).ok, "a referral approved while they were away");
    assert.equal(refs.countFor(p.id), 1);
    assert.ok(queueChatRank(p.id, p.name, "Media", true, admin).ok);
    const out = resetPlayer({ id: p.id, name: p.name }, MINE);
    assert.deepEqual(out.failed, []);
    assert.ok(out.pendingParts.length > 5, "the player half waits");
    checkWorldSide(p, made);
    assert.equal(refs.countFor(p.id), 0, "their referral count");
    flushAll();
    assert.equal(loadJSON("social_referrals", {}).owed?.[p.id], undefined, "undelivered referral rewards");
    assert.equal(refs.memberStatus(member.id).state, "approved", "the member's own record is kept");
    assert.equal(pendingFor(p.id), undefined, "queued chat-rank changes");
    assert.equal(prestigeLevel(p), 2, "nothing on the player changes while they are away");
    assert.equal(bountyRefunds()[p.id], undefined, "their own share on Other came down with no refund");
    H.clearWorldMessages();
    rejoin(p);
    checkPlayerSide(p, { joined: true }); // exactly the starting balance: no bounty refund on top
    assert.equal(bountyRefunds()[p.id], undefined);
    assert.deepEqual(playerChatRanks(p), []);
    assert.equal(pendingReset(p.id), undefined);
    assert.ok(p.messages.some((m) => m.includes("An admin reset your progress")));
    // a later join does not run it again
    setPrestigeLevel(p, 1);
    leave(p);
    rejoin(p);
    assert.equal(prestigeLevel(p), 1);
    clean();
});

test("team: a leader with a team-mate leaves; the mate leads and the deposits stay", async () => {
    const lead = join("Lead");
    const mate = join("Mate");
    setMoney(lead, 50000);
    const teamId = await makeTeam(lead, [mate]);
    assert.ok(tb.deposit(lead, 20000).ok);
    resetPlayer({ id: lead.id, name: lead.name }, ["team"]);
    const t = teams.getTeamById(teamId);
    assert.ok(t, "the team goes on");
    assert.equal(t.ownerId, mate.id, "leadership passed as when a leader leaves");
    assert.deepEqual(t.members.map((m) => m.id), [mate.id]);
    assert.equal(teams.getTeam(lead), undefined);
    assert.equal(tb.teamBankBalance(teamId), 20000, "deposits stay in the team bank");
    clean();
});

test("team: the last member online - disbanded like /team disband, the bank paid to them (then Money resets)", async () => {
    const solo = join("Solo");
    setMoney(solo, 50000);
    const teamId = await makeTeam(solo);
    assert.ok(tb.deposit(solo, 20000).ok);
    resetPlayer({ id: solo.id, name: solo.name, player: solo }, ["team"]);
    assert.equal(teams.getTeamById(teamId), undefined, "disbanded");
    assert.equal(getMoney(solo), 50000, "the disband rule paid the team bank to its owner");
    resetPlayer({ id: solo.id, name: solo.name, player: solo }, ["team", "money"]);
    assert.equal(getMoney(solo), START());
    clean();
});

test("team: the last member offline - disbanded, the owed payout dropped by the Bank part", async () => {
    const away = join("Away");
    setMoney(away, 50000);
    const teamId = await makeTeam(away);
    assert.ok(tb.deposit(away, 20000).ok);
    leave(away);
    resetPlayer({ id: away.id, name: away.name }, ["team"]);
    assert.equal(teams.getTeamById(teamId), undefined, "disbanded");
    assert.equal(tb.owedPayouts()[away.id]?.m, 20000, "owed to the offline owner, as /team disband does");
    resetPlayer({ id: away.id, name: away.name }, ["bank"]);
    assert.equal(tb.owedPayouts()[away.id], undefined, "the Bank part drops it");
    rejoin(away);
    assert.equal(getMoney(away), 30000, "nothing paid out at the join");
    clean();
});

// --- the real /reset command -------------------------------------------------------------------

function cmd(p, text) {
    const res = H.runCommand(p, text);
    H.runTicks(1);
    return res;
}
/** Answer the toggle screen (only this test's parts, chat ranks as asked) and the confirm. */
function answerReset(actor, { chatranks }) {
    const values = resetParts().map((p) => (p.id === "chatranks" ? chatranks : MINE.includes(p.id) && p.on));
    ui.respond(actor, { formValues: values });
    ui.respond(actor, { selection: 1 });
}

test("/reset: refused without the Owner / Admin rank, nothing changes", async () => {
    const plain = join("Plain");
    const mod = join("Moddy", ["rank:Mod"]);
    const target = join("Target");
    setPrestigeLevel(target, 3);
    for (const p of [plain, mod]) {
        cmd(p, `/reset ${target.name}`);
        await micro();
        assert.match(p.messages.at(-1) ?? "", /Only players with the Owner or Admin rank can use \/reset/);
    }
    assert.equal(prestigeLevel(target), 3);
    clean();
});

test("/reset through the screens: toggles -> confirm -> done; chat ranks survive unless ticked", async () => {
    const owner = join("TheOwner", ["rank:Owner"]);
    const target = join("Target", ["rank:VIP"]);
    giveProgress(target);
    answerReset(owner, { chatranks: false });
    cmd(owner, `/reset ${target.name}`);
    await micro();
    H.runTicks(2);
    assert.match(owner.messages.find((m) => m.includes("parts done")) ?? "", new RegExp(`Reset .*${target.name}`));
    assert.ok(!owner.messages.some((m) => m.includes("Could not reset")), owner.messages.join("\n"));
    checkPlayerSide(target);
    assert.deepEqual(playerChatRanks(target).map((r) => r.id), ["VIP"], "the chat rank was not ticked, so it stays");

    answerReset(owner, { chatranks: true });
    cmd(owner, `/reset ${target.name}`);
    await micro();
    assert.deepEqual(playerChatRanks(target), [], "ticked: the chat rank goes");
    assert.ok(playerChatRanks(owner).length, "the admin's own rank is untouched");
    clean();
});

test("/reset takes the player selector: one online player only; offline names need /resetoffline", async () => {
    const owner = join("SelOwner", ["rank:Owner"]);
    const away = join("Away");
    setPrestigeLevel(away, 3);
    // @a picks several players: refused, like /money.
    cmd(owner, "/reset @a");
    await micro();
    assert.match(owner.messages.at(-1) ?? "", /Pick one player/);
    // An offline player is not a valid selector target: the command never reaches the screens.
    leave(away);
    const res = cmd(owner, `/reset ${away.name}`);
    await micro();
    assert.match(res.message ?? "", /No player named/, "the selector cannot pick an offline player");
    assert.equal(ui.hasUnansweredForm(), false);
    // /resetoffline by name: the offline flow (the player half waits for their next join).
    answerReset(owner, { chatranks: false });
    cmd(owner, `/resetoffline ${away.name}`);
    await micro();
    H.runTicks(2);
    assert.match(owner.messages.find((m) => m.includes("parts done")) ?? "", /more when they next join/);
    assert.ok(pendingReset(away.id), "the player half waits");
    rejoin(away);
    assert.equal(prestigeLevel(away), 0, "applied at the join");
    // /resetoffline keeps the rank check; an unknown name is refused.
    const plain = join("PlainOff");
    cmd(plain, `/resetoffline ${away.name}`);
    await micro();
    assert.match(plain.messages.at(-1) ?? "", /Only players with the Owner or Admin rank can use \/resetoffline/);
    cmd(owner, "/resetoffline NoSuchPlayer");
    await micro();
    assert.match(owner.messages.at(-1) ?? "", /Nobody called "NoSuchPlayer" has played on this server/);
    clean();
});

// --- a duel in progress (B) and referral claims naming the reset player (C) ----------------------

createArena("ring", "minecraft:overworld");
const post = join("Post");
post.location = { x: 100, y: 65, z: 100 };
assert.ok(setArenaPoint("ring", "a", post).ok);
post.location = { x: 110, y: 65, z: 100 };
assert.ok(setArenaPoint("ring", "b", post).ok);
inv(post).setItem(0, new ItemStack("minecraft:stone_sword", 1));
saveKit("arena", captureFromPlayer(post), {});
inv(post).clearAll();
assert.ok(setArenaKit("ring", "arena").ok);
setPvp("duelCountdownSeconds", 1);

/** A kit duel for $1,000 each: fighter holds 3 golden apples, foe 7 emeralds. */
async function startDuel(fighter, foe) {
    for (const p of [fighter, foe]) setMoney(p, 10000);
    inv(fighter).setItem(0, new ItemStack("minecraft:golden_apple", 3));
    inv(foe).setItem(0, new ItemStack("minecraft:emerald", 7));
    ui.pick(foe, "§aAccept");
    challenge(fighter, foe, "1000");
    await micro();
    H.runTicks(40);
    assert.ok(inDuel(fighter) && inDuel(foe), "the duel is running");
    assert.equal(getMoney(fighter), 9000, "wager escrowed");
    assert.equal(inv(fighter).getItem(0)?.typeId, "minecraft:stone_sword", "kit handed out, own gear stashed");
}
const holds = (p, id) => {
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === id) return true;
    return false;
};

test("duel, online: it ends as a forfeit - the foe wins the pot and their own gear; the reset player gets nothing back", async () => {
    const fighter = join("Fighter");
    const foe = join("Foe");
    await startDuel(fighter, foe);
    const out = resetPlayer({ id: fighter.id, name: fighter.name, player: fighter }, ["duels", "money"]);
    assert.deepEqual(out.failed, []);
    H.runTicks(2);
    assert.ok(!inDuel(fighter) && !inDuel(foe), "the duel is over");
    assert.equal(getMoney(foe), 11000, "the foe won both wagers (the quit rule)");
    assert.equal(inv(foe).getItem(0)?.typeId, "minecraft:emerald", "the foe's own stash came back");
    assert.equal(getMoney(fighter), START(), "no wager for the reset player");
    assert.ok(!holds(fighter, "minecraft:golden_apple"), "their pre-duel stash is gone");
    assert.equal(getPlayerData(fighter, "duelstash", undefined), undefined, "and so is its crash snapshot");
    H.fireAfter("playerSpawn", { player: fighter, initialSpawn: false });
    H.runTicks(2);
    assert.ok(!holds(fighter, "minecraft:golden_apple"), "nothing is handed back later either");
    clean();
});

test("duel, offline: left mid-duel, reset while away - nothing waits for them at the join", async () => {
    const fighter = join("Runner");
    const foe = join("Stayer");
    await startDuel(fighter, foe);
    leave(fighter);
    H.runTicks(2); // the leave handler ends the duel: the foe wins, the runner is owed a return
    assert.equal(getMoney(foe), 11000);
    const out = resetPlayer({ id: fighter.id, name: fighter.name }, ["duels", "money"]);
    assert.deepEqual(out.failed, []);
    assert.ok(out.pendingParts.length, "the player half waits for the join");
    rejoin(fighter);
    H.runTicks(2);
    assert.ok(!inDuel(fighter));
    assert.equal(getMoney(fighter), START(), "no wager or refund on top of the starting balance");
    assert.ok(!holds(fighter, "minecraft:golden_apple"), "the stash is not handed back");
    assert.equal(getPlayerData(fighter, "duelstash", undefined), undefined);
    clean();
});

test("referrals: a pending claim naming the reset player is closed, so nobody can approve it later", () => {
    const inviter = join("Inviter");
    const member = join("Member");
    assert.ok(refs.claimInviter(member, inviter.name).ok);
    const e = refs.pendingList().find((x) => x.i === inviter.id);
    assert.ok(e, "claim pending");
    resetPlayer({ id: inviter.id, name: inviter.name, player: inviter }, ["social"]);
    assert.equal(refs.pendingList().filter((x) => x.i === inviter.id).length, 0, "closed");
    assert.equal(refs.approveReferral(admin, e.id).ok, false, "a later approval finds nothing to pay");
    assert.equal(refs.countFor(inviter.id), 0);
    assert.ok(member.messages.some((m) => m.includes("was closed")), "the member is told");
    assert.equal(refs.claimStatus(member).can, false, "the member's one claim stays used, as after a denial");
    clean();
});

await run();
